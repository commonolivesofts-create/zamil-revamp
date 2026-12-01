/*
 * Workflow Manager V2 — M4a approver resolution: the resolver engine over an organisation that
 * mirrors Oracle TEST (requester 2172 → supervisor 1653 → 2280; 1190 without an account), and the
 * designer's "who would approve" endpoint for a real record of a bound form.
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createResolverEngine } from '../src/modules/workflow-manager-v2/resolvers/resolverEngine.js';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { createAuthStore } from './helpers/authFakes.js';
import { installWf2 } from './helpers/wf2Fakes.js';
import { setupWf2 } from './helpers/wf2Setup.js';

const PEOPLE = [
  {
    employeeNumber: '2172',
    fullName: 'SAYYED, ZAID',
    personId: 501,
    supervisorPersonId: 502,
    userId: '11',
  },
  {
    employeeNumber: '1653',
    fullName: 'MAHMOOD, MOHAMMAD',
    personId: 502,
    supervisorPersonId: 503,
    userId: '12',
    email: 'bilal.tariq@example.com',
    roles: ['FIN_MGR'],
  },
  {
    employeeNumber: '2280',
    fullName: 'AlSulaim, Bader',
    personId: 503,
    supervisorPersonId: null,
    userId: '13',
  },
  {
    employeeNumber: '1190',
    fullName: 'AL ESSA, SAAD',
    personId: 504,
    supervisorPersonId: 503,
    userId: null,
  },
  { employeeNumber: '3001', fullName: 'DUPLICATE ONE', personId: 505, userId: '15' },
  { employeeNumber: '3001', fullName: 'DUPLICATE TWO', personId: 506, userId: '16' },
  { employeeNumber: '4000', fullName: 'LEFT COMPANY', personId: 507, userId: '17', current: false },
];
const FIELDS = [{ key: 'requester', label: 'Requester', type: 'STRING', role: 'REQUESTER' }];
const LEGACY = [
  {
    ...defaultLevel('l1', 'Direct supervisor'),
    approvers: [{ type: 'SUPERVISOR', depth: 1, field: 'requester' }],
  },
  {
    ...defaultLevel('l2', "Supervisor's supervisor"),
    approvers: [{ type: 'SUPERVISOR', depth: 2, field: 'requester' }],
  },
  { ...defaultLevel('l3', 'HR'), approvers: [{ type: 'EMPLOYEE', employeeNumber: '2280' }] },
  {
    ...defaultLevel('l4', 'HR manager'),
    approvers: [{ type: 'EMPLOYEE', employeeNumber: '1190' }],
    fyi: [{ type: 'REQUESTER' }],
  },
];

function engineWithPeople() {
  const wf2 = installWf2(createAuthStore());
  PEOPLE.forEach((p) => wf2.addPerson(p));
  wf2.addLookupList('XX_MDF_WF', [
    { code: '1', meaning: 'DIRECT MGR', description: null },
    { code: '2', meaning: 'MOHAMMAD BILAL', description: 'BILAL.TARIQ@example.com' },
    { code: '3', meaning: '2280', description: null },
    { code: '4', meaning: '2280', description: null },
  ]);
  return createResolverEngine({ repository: wf2.repositories.resolver });
}
const ctx = (requester) => ({ values: { requester }, fields: FIELDS });
const codes = (issues, severity) =>
  issues.filter((i) => !severity || i.severity === severity).map((i) => i.code);

describe('V2 approver resolution engine', () => {
  it('reproduces the legacy requisition route, including the duplicate skip', async () => {
    const levels = await engineWithPeople().resolveRoute({}, { levels: LEGACY }, ctx('2172'));
    assert.deepEqual(
      levels.map((l) => [l.levelName, l.approvers.map((p) => p.employeeNumber), l.skipped]),
      [
        ['Direct supervisor', ['1653'], false],
        ["Supervisor's supervisor", ['2280'], false],
        ['HR', ['2280'], true],
        ['HR manager', ['1190'], false],
      ],
    );
    assert.deepEqual(
      codes(levels[3].issues, 'ERROR'),
      ['APPROVER_NO_ACCOUNT'],
      'never approved or skipped silently',
    );
    assert.deepEqual(
      levels[3].fyi.map((p) => p.employeeNumber),
      ['2172'],
    );
    assert.equal(levels[3].approvers[0].canAct, false);
  });

  it('reports missing, ambiguous and former employees instead of guessing', async () => {
    const engine = engineWithPeople();
    const supervisorOfTop = await engine.resolveRule(
      {},
      { type: 'SUPERVISOR', depth: 1, field: 'requester' },
      ctx('2280'),
    );
    assert.deepEqual(codes(supervisorOfTop.issues), ['SUPERVISOR_MISSING']);
    assert.deepEqual(
      codes(
        (await engine.resolveRule({}, { type: 'EMPLOYEE', employeeNumber: '3001' }, ctx(null)))
          .issues,
      ),
      ['EMPLOYEE_AMBIGUOUS'],
    );
    assert.deepEqual(
      codes(
        (await engine.resolveRule({}, { type: 'EMPLOYEE', employeeNumber: '4000' }, ctx(null)))
          .issues,
      ),
      ['EMPLOYEE_NOT_FOUND'],
    );
    assert.deepEqual(codes((await engine.resolveRule({}, { type: 'REQUESTER' }, ctx(''))).issues), [
      'EMPLOYEE_VALUE_EMPTY',
    ]);
    const level = await engine.resolveLevel(
      {},
      { ...defaultLevel('x', 'X'), approvers: [{ type: 'ROLE', roleCode: 'NOBODY' }] },
      ctx('2172'),
    );
    assert.deepEqual(codes(level.issues, 'ERROR'), ['ROLE_EMPTY']);
  });

  it('matches approver lists by number or e-mail only, reporting placeholders', async () => {
    const result = await engineWithPeople().resolveRule(
      {},
      { type: 'LOOKUP_LIST', lookupType: 'XX_MDF_WF' },
      ctx(null),
    );
    assert.deepEqual(
      result.people.map((p) => p.employeeNumber),
      ['1653', '2280'],
      'e-mail match (case-insensitive), deduplicated',
    );
    assert.deepEqual(codes(result.issues), ['LIST_ENTRY_UNMATCHED']);
  });

  it('checks quorum against resolved people and keeps FYI problems as warnings', async () => {
    const level = {
      ...defaultLevel('q', 'Committee'),
      mode: 'QUORUM',
      quorum: 3,
      approvers: [
        { type: 'ROLE', roleCode: 'FIN_MGR' },
        { type: 'EMPLOYEE', employeeNumber: '2280' },
      ],
      fyi: [{ type: 'EMPLOYEE', employeeNumber: '9999' }],
    };
    const resolved = await engineWithPeople().resolveLevel({}, level, ctx('2172'));
    assert.deepEqual(codes(resolved.issues, 'ERROR'), ['QUORUM_UNREACHABLE']);
    assert.deepEqual(codes(resolved.issues, 'WARNING'), ['FYI_EMPLOYEE_NOT_FOUND']);
  });
});

describe('V2 "who would approve" preview (M4a)', () => {
  let f;
  beforeEach(async () => {
    f = await setupWf2({
      roles: {
        reviewer: ['MAPPINGS:VIEW', 'PUBLICATION:APPROVE', 'PUBLICATION:RELEASE'],
        designerOnly: ['WORKFLOWS:VIEW'],
      },
    });
    PEOPLE.forEach((p) => f.wf2.addPerson(p));
    f.wf2.addObject('XXZP_REQ', {
      columns: [
        { name: 'ID', dataType: 'NUMBER' },
        { name: 'REQUESTED_BY', dataType: 'NUMBER' },
        { name: 'STATUS', dataType: 'VARCHAR2' },
      ],
      uniqueKeys: [{ name: 'PK', kind: 'PRIMARY', columns: ['ID'] }],
      rows: [{ ID: 105637, REQUESTED_BY: 2172, STATUS: 'Draft' }],
    });
  });

  const ok = (res, status = 200) => {
    assert.equal(res.status, status, JSON.stringify(res.body));
    return res.body.data;
  };

  it('resolves a real record of a bound form and typed values', async () => {
    const form = ok(
      await f.send('post', '/forms', {
        formCode: 'PR',
        formName: 'Personnel Requisition',
        moduleCode: 'HR_FORMS',
        triggerEvents: ['SUBMIT'],
      }),
      201,
    );
    let mapping = ok(
      await f.send('post', `/forms/${form.formId}/mappings`, {
        config: {
          main: { object: 'XXZP_REQ', key: ['ID'] },
          fields: [
            {
              key: 'requesterNumber',
              label: 'Requested by',
              source: 'main',
              column: 'REQUESTED_BY',
              type: 'NUMBER',
              role: 'REQUESTER',
            },
          ],
          status: {
            column: 'STATUS',
            values: { IN_PROCESS: 'Inprocess', APPROVED: 'Approved', REJECTED: 'Rejected' },
          },
        },
      }),
      201,
    );
    for (const [action, as] of [
      ['submit', 'admin'],
      ['approve', 'reviewer'],
      ['publish', 'reviewer'],
    ]) {
      mapping = ok(
        await f.send(
          'post',
          `/forms/${form.formId}/mappings/${mapping.mappingId}/${action}`,
          { rowVersion: mapping.rowVersion },
          as,
        ),
      );
    }
    const workflow = ok(
      await f.send('post', '/workflows', {
        workflowCode: 'HR_STANDARD',
        workflowName: 'HR standard',
      }),
      201,
    );
    const draft = workflow.versions[0];
    const base = `/workflows/${workflow.workflowId}/versions/${draft.workflowVersionId}`;
    ok(
      await f.send('put', base, {
        designMode: 'STANDARD',
        config: {
          fields: FIELDS,
          routes: [{ id: 'main', name: 'Main', condition: null, levels: LEGACY }],
        },
        bindings: [
          { formId: form.formId, eventCode: 'SUBMIT', fieldMap: { requester: 'requesterNumber' } },
        ],
        rowVersion: draft.rowVersion,
      }),
    );

    const fromRecord = ok(
      await f.send('post', `${base}/resolve`, { formId: form.formId, key: { ID: '105637' } }),
    );
    assert.equal(
      fromRecord.values.requester,
      '2172',
      'number form field fed to a text workflow field',
    );
    assert.equal(fromRecord.route.id, 'main');
    assert.deepEqual(
      fromRecord.levels.map((l) => l.approvers[0]?.fullName),
      ['MAHMOOD, MOHAMMAD', 'AlSulaim, Bader', 'AlSulaim, Bader', 'AL ESSA, SAAD'],
    );
    assert.equal(fromRecord.levels[2].skipped, true);

    const missing = ok(
      await f.send('post', `${base}/resolve`, { formId: form.formId, key: { ID: '1' } }),
    );
    assert.equal(missing.record.found, false);

    const typed = ok(await f.send('post', `${base}/resolve`, { values: { requester: '2280' } }));
    assert.equal(typed.source, 'VALUES');
    assert.ok(typed.levels[0].issues.some((i) => i.code === 'SUPERVISOR_MISSING'));

    assert.equal(
      (await f.send('post', `${base}/resolve`, { formId: form.formId })).status,
      400,
      'a record needs its key',
    );
    assert.equal(
      (await f.send('post', `${base}/resolve`, { values: {} }, 'designerOnly')).status,
      403,
      'business data needs the mapping permission',
    );
  });
});
