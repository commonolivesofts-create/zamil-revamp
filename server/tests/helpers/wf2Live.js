/*
 * A live Workflow Manager V2 form for runtime tests: published mapping and workflow, runtime
 * switched on, a fake form handler, and signed-in people who are also employees in the directory
 * (requester Zaid → supervisor Mahmood → Bader; Carol also reports to Bader).
 */
import assert from 'node:assert/strict';
import { POOLS } from '../../src/database/oracle.js';
import { createResolverEngine } from '../../src/modules/workflow-manager-v2/resolvers/resolverEngine.js';
import { createSubmissionService } from '../../src/modules/workflow-manager-v2/runtime/submission.service.js';
import { defaultLevel } from '../../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { setupWf2 } from './wf2Setup.js';

const WORKLIST = ['WORKLIST:VIEW'];

/** The legacy requisition route: direct supervisor, supervisor's supervisor, then Bader (skipped). */
export const legacyLevels = (numbers) => [
  { ...defaultLevel('l1', 'Direct supervisor'), fyi: [{ type: 'REQUESTER' }] },
  {
    ...defaultLevel('l2', "Supervisor's supervisor"),
    approvers: [{ type: 'SUPERVISOR', depth: 2, field: 'requester' }],
  },
  { ...defaultLevel('l3', 'HR'), approvers: [{ type: 'EMPLOYEE', employeeNumber: numbers.bader }] },
];

export async function setupLiveForm({
  levels = legacyLevels,
  detailRoute = '/hr/requisitions/:requisitionId',
} = {}) {
  const applied = [];
  const handler = {
    formCode: 'PR',
    fail: false,
    canView: async () => true,
    applyStatus: async (_c, change) => {
      if (handler.fail) throw new Error('form table locked');
      applied.push(change);
    },
  };
  const f = await setupWf2({
    roles: {
      reviewer: ['MAPPINGS:VIEW', 'WORKFLOWS:VIEW', 'PUBLICATION:APPROVE', 'PUBLICATION:RELEASE'],
      zaid: WORKLIST,
      mahmood: WORKLIST,
      bader: WORKLIST,
      carol: WORKLIST,
      monitor: ['WORKLIST:VIEW', 'MONITOR:VIEW'],
      recovery: ['WORKLIST:VIEW', 'RECOVERY:MANAGE'],
    },
    handlers: [handler],
  });
  const numbers = Object.fromEntries(
    Object.entries(f.users).map(([name, u]) => [name, u.employeeNumber]),
  );
  const person = (name, personId, supervisorPersonId) => ({
    employeeNumber: numbers[name],
    fullName: `${name[0].toUpperCase()}${name.slice(1)} User`,
    personId,
    supervisorPersonId,
    userId: f.users[name].userId,
  });
  [
    person('zaid', 501, 502),
    person('mahmood', 502, 503),
    person('bader', 503, null),
    person('carol', 504, 503),
  ].forEach((p) => f.wf2.addPerson(p));
  f.wf2.addObject('XXZP_REQ', {
    columns: [
      { name: 'ID', dataType: 'NUMBER' },
      { name: 'REQUESTED_BY', dataType: 'NUMBER' },
      { name: 'STATUS', dataType: 'VARCHAR2' },
    ],
    uniqueKeys: [{ name: 'PK', kind: 'PRIMARY', columns: ['ID'] }],
    rows: [1, 2, 3, 4, 5].map((n) => ({
      ID: n,
      REQUESTED_BY: Number(numbers.zaid),
      STATUS: 'Draft',
    })),
  });

  const ok = (res, status = 200) => {
    assert.equal(res.status, status, JSON.stringify(res.body));
    return res.body.data;
  };
  const publish = async (path, version, idKey) => {
    let current = version;
    for (const [action, as] of [
      ['submit', 'admin'],
      ['approve', 'reviewer'],
      ['publish', 'reviewer'],
    ]) {
      current = ok(
        await f.send(
          'post',
          `${path}/${current[idKey]}/${action}`,
          { rowVersion: current.rowVersion },
          as,
        ),
      );
    }
    return current;
  };

  const form = ok(
    await f.send('post', '/forms', {
      formCode: 'PR',
      formName: 'Personnel Requisition',
      moduleCode: 'HR_FORMS',
      triggerEvents: ['SUBMIT', 'RESUBMIT'],
      detailRoute,
    }),
    201,
  );
  const mapping = ok(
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
  await publish(`/forms/${form.formId}/mappings`, mapping, 'mappingId');
  const workflow = ok(
    await f.send('post', '/workflows', { workflowCode: 'HR_STD', workflowName: 'HR standard' }),
    201,
  );
  const draft = workflow.versions[0];
  const base = `/workflows/${workflow.workflowId}/versions`;
  const saved = ok(
    await f.send('put', `${base}/${draft.workflowVersionId}`, {
      designMode: 'STANDARD',
      config: {
        fields: [{ key: 'requester', label: 'Requester', type: 'STRING', role: 'REQUESTER' }],
        routes: [{ id: 'main', name: 'Main', condition: null, levels: levels(numbers) }],
      },
      bindings: [
        { formId: form.formId, eventCode: 'SUBMIT', fieldMap: { requester: 'requesterNumber' } },
      ],
      rowVersion: draft.rowVersion,
    }),
  );
  await publish(base, saved, 'workflowVersionId');
  const current = ok(await f.get(`/forms/${form.formId}`));
  ok(
    await f.send('post', `/forms/${form.formId}/runtime/enable`, {
      rowVersion: current.rowVersion,
      confirmation: true,
    }),
  );

  const r = f.wf2.repositories;
  const submission = createSubmissionService({
    repository: r.runtime,
    forms: r.forms,
    mappings: r.mappings,
    dictionary: r.dictionary,
    workflows: r.workflows,
    templates: r.templates,
    delegations: r.delegations,
    resolver: createResolverEngine({ repository: r.resolver }),
    handlers: f.formHandlers,
    withConnection: f.store.db.withConnection,
    withTransaction: f.store.db.withTransaction,
    recordException: async () => {},
  });
  const submit = (id, as = 'zaid') =>
    f.store.db.withTransaction(POOLS.LOW, (c) =>
      submission.submit(c, {
        formCode: 'PR',
        recordKey: { ID: id },
        actorUserId: f.users[as].userId,
      }),
    );

  return { f, form, numbers, handler, applied, ok, submit };
}
