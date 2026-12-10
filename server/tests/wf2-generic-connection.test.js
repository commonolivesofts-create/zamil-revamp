/*
 * Workflow Manager V2 — generic form connection: a form with no code of its own runs live from
 * its published data mapping. V2 writes only the mapped status column of the record (Returned
 * and Cancelled fall back to the Draft value), approvers may open what they decide on, Go live
 * checks that the status can be written, and forms that are not live are never touched.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  genericBlockers,
  genericTarget,
  storedStatusFor,
} from '../src/modules/workflow-manager-v2/integration/genericHandler.js';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { setupLiveForm } from './helpers/wf2Live.js';

const STATUS = {
  column: 'STATUS',
  values: { DRAFT: 'Draft', IN_PROCESS: 'Inprocess', APPROVED: 'Approved', REJECTED: 'Rejected' },
};
const mappingWith = (status) => ({ config: { main: { object: 'XXZP_REQ', key: ['ID'] }, status } });
const twoLevels = (n) => [
  { ...defaultLevel('l1', 'Direct supervisor') },
  { ...defaultLevel('l2', 'HR'), approvers: [{ type: 'EMPLOYEE', employeeNumber: n.bader }] },
];

describe('V2 generic form connection rules', () => {
  it('maps every outcome to a stored value, Returned and Cancelled falling back to Draft', () => {
    assert.equal(storedStatusFor(STATUS, 'APPROVED'), 'Approved');
    assert.equal(storedStatusFor(STATUS, 'RETURNED'), 'Draft');
    assert.equal(storedStatusFor(STATUS, 'CANCELLED'), 'Draft');
    // A withdrawal always makes the record editable again: never the form's own Cancelled value.
    const withCancelled = { ...STATUS, values: { ...STATUS.values, CANCELLED: 'Cancelled' } };
    assert.equal(storedStatusFor(withCancelled, 'CANCELLED'), 'Cancelled');
    assert.equal(storedStatusFor(withCancelled, 'WITHDRAWN'), 'Draft');
    const noDraft = {
      ...STATUS,
      values: { IN_PROCESS: 'I', RETURNED: 'Returned', CANCELLED: 'X' },
    };
    assert.equal(storedStatusFor(noDraft, 'WITHDRAWN'), 'Returned');
    assert.equal(storedStatusFor({ values: { CANCELLED: 'X' } }, 'WITHDRAWN'), null);
    assert.equal(
      storedStatusFor(
        { ...STATUS, values: { ...STATUS.values, RETURNED: 'Returned' } },
        'RETURNED',
      ),
      'Returned',
    );
    assert.equal(storedStatusFor({ column: 'S', values: { APPROVED: 'A' } }, 'RETURNED'), null);
    assert.deepEqual(genericTarget(mappingWith(STATUS)), {
      object: 'XXZP_REQ',
      column: 'STATUS',
      values: {
        IN_PROCESS: 'Inprocess',
        APPROVED: 'Approved',
        REJECTED: 'Rejected',
        RETURNED: 'Draft',
        CANCELLED: 'Draft',
      },
    });
  });

  it('says what stops the generic connection', () => {
    const table = { objectType: 'TABLE' };
    assert.deepEqual(genericBlockers(null, table), ['MAPPING_NOT_PUBLISHED']);
    assert.deepEqual(genericBlockers(mappingWith(STATUS), table), []);
    assert.deepEqual(genericBlockers(mappingWith(STATUS), { objectType: 'VIEW' }), [
      'STATUS_TARGET_NOT_TABLE',
    ]);
    const noDraft = { ...STATUS, values: { ...STATUS.values, DRAFT: undefined } };
    assert.deepEqual(genericBlockers(mappingWith(noDraft), table), ['STATUS_VALUE_MISSING']);
  });

  it('refuses Go live when the form page could not offer "Submit for approval"', () => {
    const table = { objectType: 'TABLE' };
    const mapping = mappingWith(STATUS);
    const page = { detailRoute: '/hr/req/:requisitionId' };
    const allowed = ['CREATE', 'VIEW', 'UPDATE'];
    const check = (form, actions = allowed, m = mapping) =>
      genericBlockers(m, table, { form, permissionActions: actions });

    assert.deepEqual(check(page), []);
    assert.deepEqual(check({ detailRoute: null }), ['NO_DETAIL_ROUTE']);
    assert.deepEqual(check({ detailRoute: '/hr/req' }), ['NO_DETAIL_ROUTE']);
    // A one-parameter page cannot supply a two-column key (Orientation had HEADER_ID + STATUS).
    const twoColumns = {
      ...mapping,
      config: { ...mapping.config, main: { object: 'XXZP_REQ', key: ['ID', 'STATUS'] } },
    };
    assert.deepEqual(check(page, allowed, twoColumns), [
      'KEY_INCLUDES_STATUS',
      'ROUTE_KEY_MISMATCH',
    ]);
    // The form code must be the form's RBAC resource with View and Update.
    assert.deepEqual(check(page, []), ['NO_FORM_PERMISSION']);
    assert.deepEqual(check(page, ['VIEW']), ['NO_FORM_PERMISSION']);
  });
});

describe('V2 generic form connection (live, no form code)', () => {
  it('runs a form with no code: writes its status column and lets approvers open it', async () => {
    const { f, ok, submit, form } = await setupLiveForm({ levels: twoLevels, generic: true });
    const rowOf = (id) =>
      f.wf2.repositories.dictionary.fetchRows(null, {
        object: 'XXZP_REQ',
        columns: ['ID', 'STATUS'],
        where: [{ column: 'ID', value: id }],
        limit: 1,
      });

    const view = ok(await f.get(`/forms/${form.formId}`));
    assert.equal(view.connection, 'GENERIC');
    assert.equal(view.runtimeEnabled, true, 'Go live accepted the generic connection');
    assert.deepEqual(view.genericConnection.blockers, []);
    assert.equal(view.genericConnection.target.column, 'STATUS');

    const result = await submit(1);
    assert.equal(result.status, 'IN_PROCESS');
    assert.equal((await rowOf(1))[0].STATUS, 'Inprocess', 'the status column is written');
    assert.equal((await rowOf(2))[0].STATUS, 'Draft', 'other records are untouched');

    const request = ok(await f.get(`/requests/${result.instanceId}`, 'mahmood'));
    assert.equal(request.recordLink, '/hr/requisitions/1', 'the approver may open the record');
    assert.equal(
      ok(await f.get(`/requests/${result.instanceId}`, 'zaid')).recordLink,
      '/hr/requisitions/1',
      'so may the requester',
    );

    const decide = async (instanceId, as, action, comment = null) => {
      const { myTask } = ok(await f.get(`/requests/${instanceId}`, as));
      return ok(
        await f.send(
          'post',
          `/tasks/${myTask.taskId}/decision`,
          { action, comment, rowVersion: myTask.rowVersion },
          as,
        ),
      );
    };
    await decide(result.instanceId, 'mahmood', 'APPROVE');
    assert.equal((await rowOf(1))[0].STATUS, 'Inprocess');
    const done = await decide(result.instanceId, 'bader', 'APPROVE');
    assert.equal(done.status, 'APPROVED');
    assert.equal((await rowOf(1))[0].STATUS, 'Approved');

    // Rejection writes Rejected.
    const second = await submit(2);
    assert.equal(
      (await decide(second.instanceId, 'mahmood', 'REJECT', 'No budget')).status,
      'REJECTED',
    );
    assert.equal((await rowOf(2))[0].STATUS, 'Rejected');
  });

  it('refuses a record that does not exist and starts nothing', async () => {
    const { f, submit } = await setupLiveForm({ levels: twoLevels, generic: true });
    await assert.rejects(submit(99));
    assert.equal(f.wf2.state().instances.length, 0);
  });

  it('never touches a form that is not live (no workflow, or switched off)', async () => {
    const { f, ok, submit, form } = await setupLiveForm({ levels: twoLevels, generic: true });
    const current = ok(await f.get(`/forms/${form.formId}`));
    ok(
      await f.send('post', `/forms/${form.formId}/runtime/disable`, {
        rowVersion: current.rowVersion,
      }),
    );
    await assert.rejects(submit(3), (error) => error.code === 'WORKFLOW_NOT_LIVE');
    const [row] = await f.wf2.repositories.dictionary.fetchRows(null, {
      object: 'XXZP_REQ',
      columns: ['STATUS'],
      where: [{ column: 'ID', value: 3 }],
      limit: 1,
    });
    assert.equal(row.STATUS, 'Draft');
  });
});
