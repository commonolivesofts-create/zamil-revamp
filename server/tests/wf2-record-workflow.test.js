/*
 * Workflow Manager V2 — record workflow: every form page offers Submit for approval without form
 * code. The page path finds the live form by its detail route; the published mapping gives the
 * key and status; the form's own resource (VIEW / UPDATE) decides access. Forms that are not
 * live are never matched.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  matchRoute,
  recordKeyFromParams,
  submissionPhase,
} from '../src/modules/workflow-manager-v2/runtime/recordWorkflow.service.js';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { setupLiveForm } from './helpers/wf2Live.js';

const STATUS = {
  column: 'STATUS',
  values: { DRAFT: 'Draft', IN_PROCESS: 'Inprocess', APPROVED: 'Approved', REJECTED: 'Rejected' },
};
const twoLevels = (n) => [
  { ...defaultLevel('l1', 'Direct supervisor') },
  { ...defaultLevel('l2', 'HR'), approvers: [{ type: 'EMPLOYEE', employeeNumber: n.bader }] },
];

describe('V2 record workflow rules', () => {
  it('matches a page path to a detail route and builds the record key', () => {
    assert.deepEqual(matchRoute('/hr/req/:requisitionId', '/hr/req/42'), { requisitionId: '42' });
    assert.deepEqual(matchRoute('/HR/Req/:id', '/hr/req/A%20B'), { id: 'A B' });
    assert.equal(matchRoute('/hr/req/:id', '/hr/req'), null);
    assert.equal(matchRoute('/hr/req/:id', '/hr/other/1'), null);
    assert.equal(matchRoute('/hr/req/:id', '/hr/req/1/extra'), null);
    assert.deepEqual(recordKeyFromParams(['HEADER_ID'], { assessmentId: '7' }), { HEADER_ID: '7' });
    assert.deepEqual(recordKeyFromParams(['ORG_ID', 'REQ_ID'], { reqId: '2', orgId: '1' }), {
      ORG_ID: '1',
      REQ_ID: '2',
    });
    assert.equal(recordKeyFromParams(['A', 'B'], { a: '1', c: '2' }), null);
  });

  it('says whether a stored status may be submitted', () => {
    assert.equal(submissionPhase(STATUS, 'Draft'), 'SUBMIT');
    assert.equal(submissionPhase(STATUS, null), 'SUBMIT');
    assert.equal(submissionPhase(STATUS, 'Rejected'), 'RESUBMIT');
    assert.equal(submissionPhase(STATUS, 'Inprocess'), 'IN_PROCESS');
    assert.equal(submissionPhase(STATUS, 'Approved'), 'APPROVED');
    assert.equal(submissionPhase(STATUS, 'Closed'), 'OTHER');
  });
});

describe('V2 record workflow (any live form, no form code)', () => {
  async function setup() {
    const live = await setupLiveForm({
      levels: twoLevels,
      generic: true,
      detailRoute: '/hr/req/:requisitionId',
    });
    const { f, formPermissions } = live;
    const editor = f.rbac.addRole('PR_EDITOR');
    f.rbac.grant(editor, formPermissions.VIEW);
    f.rbac.grant(editor, formPermissions.UPDATE);
    f.rbac.assign(f.users.zaid, editor);
    return live;
  }
  const state = async (f, path, as = 'zaid') => {
    const res = await f.get(`/record-workflow?path=${encodeURIComponent(path)}`, as);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.data;
  };

  it('finds the record from the page path and submits it', async () => {
    const { f, ok } = await setup();
    const before = await state(f, '/hr/req/1');
    assert.equal(before.formCode, 'PR');
    assert.deepEqual(before.recordKey, { ID: '1' });
    assert.equal(before.phase, 'SUBMIT');
    assert.equal(before.canSubmit, true);
    assert.equal(before.latest, null);

    const done = ok(
      await f.send(
        'post',
        '/record-workflow/submit',
        { formCode: 'PR', recordKey: { ID: '1' } },
        'zaid',
      ),
    );
    assert.equal(done.eventCode, 'SUBMIT');
    assert.equal(done.state.phase, 'IN_PROCESS');
    assert.equal(done.state.canSubmit, false);
    assert.equal(done.state.latest.status, 'IN_PROCESS');
    assert.deepEqual(done.state.latest.waitingOn, ['Mahmood User']);

    const again = await f.send(
      'post',
      '/record-workflow/submit',
      { formCode: 'PR', recordKey: { ID: '1' } },
      'zaid',
    );
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'CANNOT_SUBMIT_STATUS');
  });

  it('tells the new-record page that the form runs on an approval workflow', async () => {
    const { f } = await setup();
    const fresh = await state(f, '/hr/req');
    assert.equal(fresh.phase, 'NEW');
    assert.equal(fresh.canSubmit, false);
    assert.equal(fresh.formCode, 'PR');
    assert.equal(await state(f, '/hr/req', 'carol'), null);
  });

  it('shows nothing for other pages, unknown records or users without the form permission', async () => {
    const { f } = await setup();
    assert.equal(await state(f, '/hr/other/1'), null);
    assert.equal(await state(f, '/hr/req/99'), null);
    assert.equal(await state(f, '/hr/req/1', 'carol'), null);
    const refused = await f.send(
      'post',
      '/record-workflow/submit',
      { formCode: 'PR', recordKey: { ID: '1' } },
      'carol',
    );
    assert.equal(refused.status, 403);
    assert.equal(f.wf2.state().instances.length, 0);
  });

  it('never serves a form that is not live', async () => {
    const { f, ok, form } = await setup();
    const current = ok(await f.get(`/forms/${form.formId}`));
    ok(
      await f.send('post', `/forms/${form.formId}/runtime/disable`, {
        rowVersion: current.rowVersion,
      }),
    );
    assert.equal(await state(f, '/hr/req/1'), null);
    const res = await f.send(
      'post',
      '/record-workflow/submit',
      { formCode: 'PR', recordKey: { ID: '1' } },
      'zaid',
    );
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'APPROVAL_NOT_LIVE');
  });
});
