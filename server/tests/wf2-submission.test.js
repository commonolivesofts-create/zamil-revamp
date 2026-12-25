/*
 * Workflow Manager V2 — E1 submission engine: the pure rules (record key, binding choice, cycle
 * rules, stage plan) and submit() end to end over a published form, mapping and workflow with a
 * fake form handler: one cycle with pinned versions, stages, first tasks, FYI and history, the
 * form status set through the handler, idempotent double submission, refusals recorded as
 * exceptions, resubmission after rejection and the record timeline.
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { POOLS } from '../src/database/oracle.js';
import { createResolverEngine } from '../src/modules/workflow-manager-v2/resolvers/resolverEngine.js';
import { createSubmissionService } from '../src/modules/workflow-manager-v2/runtime/submission.service.js';
import {
  canonicalKey,
  effectiveBindings,
  noWorkflowMessage,
  nextCycle,
  stagePlan,
} from '../src/modules/workflow-manager-v2/runtime/submissionModel.js';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { setupWf2 } from './helpers/wf2Setup.js';

describe('V2 submission rules', () => {
  it('canonicalises the record key and refuses wrong columns', () => {
    const a = canonicalKey(['ID'], { ID: 105637 });
    const b = canonicalKey(['ID'], { ID: ' 105637 ' });
    assert.equal(a.json, '{"ID":"105637"}');
    assert.equal(a.hash, b.hash);
    assert.equal(a.hash.length, 64);
    assert.ok(canonicalKey(['ID'], { ID: 1, X: 2 }).error);
    assert.ok(canonicalKey(['ID'], { ID: '' }).error);
    assert.ok(canonicalKey(['ID'], null).error);
  });

  it('chooses the binding for event, scope and moment', () => {
    const at = new Date('2026-12-01T00:00:00Z');
    const bindings = [
      { bindingId: '1', eventCode: 'SUBMIT', scopeKey: '*' },
      { bindingId: '2', eventCode: 'RESUBMIT', scopeKey: '*' },
      {
        bindingId: '3',
        eventCode: 'SUBMIT',
        scopeKey: 'AAP BU',
        effectiveTo: '2026-11-01T00:00:00Z',
      },
      { bindingId: '4', eventCode: 'SUBMIT', scopeKey: 'HO' },
    ];
    const ids = (list) => list.map((b) => b.bindingId);
    assert.deepEqual(
      ids(effectiveBindings(bindings, { eventCode: 'SUBMIT', scopeValue: 'AAP BU', at })),
      ['1'],
    );
    assert.deepEqual(
      ids(effectiveBindings(bindings, { eventCode: 'SUBMIT', scopeValue: 'HO', at })),
      ['1', '4'],
    );
    assert.deepEqual(
      ids(effectiveBindings(bindings, { eventCode: 'RESUBMIT', scopeValue: null, at })),
      ['2'],
    );
    assert.deepEqual(
      ids(
        effectiveBindings([{ bindingId: 'legacy-aap', eventCode: 'SUBMIT', scopeKey: 'IPP BU' }], {
          eventCode: 'SUBMIT',
          scopeValue: 'AAP BU',
          at,
        }),
      ),
      ['legacy-aap'],
    );
    assert.deepEqual(
      ids(
        effectiveBindings([{ bindingId: 'legacy-pkg', eventCode: 'SUBMIT', scopeKey: 'FPP BU' }], {
          eventCode: 'SUBMIT',
          scopeValue: 'PKG',
          at,
        }),
      ),
      ['legacy-pkg'],
    );
  });

  it('says which workflow is out of its dates when none serves a submission', () => {
    const at = new Date('2026-11-30T00:00:00Z');
    const ended = {
      eventCode: 'SUBMIT',
      scopeKey: '*',
      workflowName: 'HR approval',
      effectiveTo: '2026-11-28T00:00:00Z',
    };
    assert.match(
      noWorkflowMessage([ended], { eventCode: 'SUBMIT', scopeValue: null, at }),
      /"HR approval" stopped applying on 2026-11-28/,
    );
    assert.match(
      noWorkflowMessage([{ ...ended, effectiveTo: null, effectiveFrom: '2026-12-05T00:00:00Z' }], {
        eventCode: 'SUBMIT',
        scopeValue: null,
        at,
      }),
      /applies only from 2026-12-05/,
    );
    assert.equal(
      noWorkflowMessage([ended], { eventCode: 'RESUBMIT', scopeValue: null, at }),
      'No published workflow serves this form, event and organization now.',
    );
  });

  it('applies the cycle rules', () => {
    assert.deepEqual(nextCycle([], 'SUBMIT'), { cycleNo: 1, previousInstanceId: null });
    assert.equal(nextCycle([], 'RESUBMIT').refusal.code, 'NOTHING_TO_RESUBMIT');
    const running = { instanceId: '9', cycleNo: 1, status: 'IN_PROCESS', eventCode: 'SUBMIT' };
    assert.equal(nextCycle([running], 'SUBMIT').existing, running);
    // Returned for correction: submitting again supersedes that round and starts a new one.
    const returned = { ...running, status: 'RETURNED' };
    assert.deepEqual(nextCycle([returned], 'SUBMIT'), {
      supersede: returned,
      cycleNo: 2,
      previousInstanceId: '9',
    });
    const rejected = { ...running, status: 'REJECTED' };
    assert.deepEqual(nextCycle([rejected], 'RESUBMIT'), { cycleNo: 2, previousInstanceId: '9' });
    assert.equal(nextCycle([rejected], 'SUBMIT').refusal.code, 'USE_RESUBMIT');
    assert.equal(
      nextCycle([{ ...running, status: 'APPROVED' }], 'RESUBMIT').refusal.code,
      'ALREADY_APPROVED',
    );
    assert.equal(nextCycle([{ ...running, status: 'CANCELLED' }], 'SUBMIT').cycleNo, 2);
  });

  it('plans stages, the first tasks with their timing, and FYI', () => {
    const at = new Date('2026-12-01T08:00:00Z');
    const design = [
      {
        ...defaultLevel('l1', 'One'),
        sla: { dueHours: 48, reminderEveryHours: 24, escalateAfterHours: null },
      },
      defaultLevel('l2', 'Two'),
      defaultLevel('l3', 'Three'),
    ];
    const person = (n, u) => ({ employeeNumber: n, fullName: n, userId: u });
    const resolved = [
      {
        levelId: 'l1',
        levelName: 'One',
        mode: 'ANY',
        skipped: false,
        approvers: [person('1', '11')],
        fyi: [person('9', null), person('9', null)],
        issues: [],
      },
      {
        levelId: 'l2',
        levelName: 'Two',
        mode: 'ANY',
        skipped: false,
        approvers: [person('2', '12')],
        fyi: [],
        issues: [],
      },
      {
        levelId: 'l3',
        levelName: 'Three',
        mode: 'ANY',
        skipped: true,
        approvers: [person('2', '12')],
        fyi: [],
        issues: [],
      },
    ];
    const plan = stagePlan(design, resolved, at);
    assert.deepEqual(
      plan.stages.map((s) => s.status),
      ['ACTIVE', 'PENDING', 'SKIPPED'],
    );
    assert.equal(plan.firstActive, 1);
    assert.equal(plan.tasks.length, 1);
    assert.equal(plan.tasks[0].dueAt, '2026-12-03T08:00:00.000Z');
    assert.equal(plan.tasks[0].nextReminderAt, '2026-12-02T08:00:00.000Z');
    assert.equal(plan.tasks[0].escalateAt, null);
    assert.deepEqual(
      plan.fyi,
      [{ userId: null, employeeNumber: '9' }],
      'FYI recipients deduplicated',
    );
  });
});

const PEOPLE = [
  { employeeNumber: '2172', fullName: 'TEST, EMPLOYEE', personId: 501, supervisorPersonId: 502 },
  { employeeNumber: '1653', fullName: 'TEST, MANAGER', personId: 502, supervisorPersonId: 503 },
  { employeeNumber: '2280', fullName: 'Test, Supervisor', personId: 503, supervisorPersonId: null },
];

describe('V2 submit (E1)', () => {
  let f;
  let accounts;
  let applied;
  let recorded;
  let service;
  let form;
  const handler = {
    formCode: 'PR',
    canView: async () => true,
    applyStatus: async (_c, change) => {
      if (handler.fail) throw new Error('form table locked');
      applied.push(change);
    },
  };
  const ok = (res, status = 200) => {
    assert.equal(res.status, status, JSON.stringify(res.body));
    return res.body.data;
  };
  const submit = (input) =>
    f.store.db.withTransaction(POOLS.LOW, (c) =>
      service.submit(c, { formCode: 'PR', actorUserId: accounts['2172'], ...input }),
    );
  const rejects = async (input, code) => {
    await assert.rejects(submit(input), (error) => {
      assert.equal(error.code, code, error.message);
      return true;
    });
  };

  async function publish(path, version, idKey) {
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
  }

  beforeEach(async () => {
    handler.fail = false;
    applied = [];
    recorded = [];
    f = await setupWf2({
      roles: {
        reviewer: ['MAPPINGS:VIEW', 'WORKFLOWS:VIEW', 'PUBLICATION:APPROVE', 'PUBLICATION:RELEASE'],
        recovery: ['RECOVERY:MANAGE'],
      },
      handlers: [handler],
    });
    accounts = {};
    for (const p of PEOPLE) {
      f.store.addEmployee({ employeeNumber: p.employeeNumber, fullName: p.fullName });
      accounts[p.employeeNumber] = f.store.addUser(p.employeeNumber).userId;
      f.wf2.addPerson({ ...p, userId: accounts[p.employeeNumber] });
    }
    f.wf2.addObject('XXZP_REQ', {
      columns: [
        { name: 'ID', dataType: 'NUMBER' },
        { name: 'REQ_NO', dataType: 'VARCHAR2' },
        { name: 'REQUESTED_BY', dataType: 'NUMBER' },
        { name: 'STATUS', dataType: 'VARCHAR2' },
      ],
      uniqueKeys: [{ name: 'PK', kind: 'PRIMARY', columns: ['ID'] }],
      rows: [
        { ID: 105637, REQ_NO: 'REQ-105637', REQUESTED_BY: 2172, STATUS: 'Draft' },
        { ID: 105638, REQ_NO: 'REQ-105638', REQUESTED_BY: 2280, STATUS: 'Draft' },
        { ID: 105639, REQ_NO: 'REQ-105639', REQUESTED_BY: 2172, STATUS: 'Draft' },
      ],
    });
    form = ok(
      await f.send('post', '/forms', {
        formCode: 'PR',
        formName: 'Personnel Requisition',
        moduleCode: 'HR_FORMS',
        triggerEvents: ['SUBMIT', 'RESUBMIT'],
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
            {
              key: 'reference',
              label: 'Requisition number',
              source: 'main',
              column: 'REQ_NO',
              type: 'STRING',
              role: 'RECORD_REFERENCE',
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
          routes: [
            {
              id: 'main',
              name: 'Main',
              condition: null,
              levels: [
                {
                  ...defaultLevel('l1', 'Direct supervisor'),
                  fyi: [{ type: 'REQUESTER' }],
                  sla: {
                    dueHours: 48,
                    reminderEveryHours: 24,
                    escalateAfterHours: null,
                    escalateTo: null,
                  },
                },
                {
                  ...defaultLevel('l2', "Supervisor's supervisor"),
                  approvers: [{ type: 'SUPERVISOR', depth: 2, field: 'requester' }],
                },
                {
                  ...defaultLevel('l3', 'HR'),
                  approvers: [{ type: 'EMPLOYEE', employeeNumber: '2280' }],
                },
              ],
            },
          ],
        },
        bindings: ['SUBMIT', 'RESUBMIT'].map((eventCode) => ({
          formId: form.formId,
          eventCode,
          fieldMap: { requester: 'requesterNumber' },
        })),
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
    service = createSubmissionService({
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
      recordException: async (e) => recorded.push(e),
    });
  });

  it('starts a cycle: pinned versions, stages, first task, FYI, history and form status', async () => {
    const result = await submit({ recordKey: { ID: 105637 } });
    assert.equal(result.status, 'IN_PROCESS');
    assert.equal(result.cycleNo, 1);
    assert.equal(result.alreadySubmitted, false);
    const s = f.wf2.state();
    const [instance] = s.instances;
    assert.equal(instance.reference, 'REQ-105637');
    assert.equal(instance.requesterUserId, accounts['2172']);
    assert.equal(instance.snapshot.values.requester, '2172');
    assert.deepEqual(
      instance.snapshot.levels.map((l) => l.approvers[0].employeeNumber),
      ['1653', '2280', '2280'],
    );
    assert.deepEqual(
      s.stages.map((x) => x.status),
      ['ACTIVE', 'PENDING', 'SKIPPED'],
    );
    assert.equal(s.tasks.length, 1);
    assert.equal(s.tasks[0].holderUserId, accounts['1653']);
    assert.ok(s.tasks[0].dueAt);
    assert.deepEqual(
      s.fyis.map((x) => x.employeeNumber),
      ['2172'],
    );
    assert.deepEqual(
      s.actions.map((a) => a.actionCode),
      [
        'SUBMITTED',
        'STAGE_ACTIVATED',
        'TASK_ASSIGNED',
        'FYI_ADDED',
        'STAGE_SKIPPED',
        'STATUS_APPLIED',
      ],
    );
    assert.deepEqual(applied, [
      {
        recordKey: { ID: '105637' },
        status: 'IN_PROCESS',
        actorUserId: accounts['2172'],
        cycleNo: 1,
        instanceId: applied[0].instanceId,
        comment: null,
      },
    ]);
    assert.ok(applied[0].instanceId);
  });

  it('returns the running cycle on a double submission and refuses a concurrent duplicate', async () => {
    const first = await submit({ recordKey: { ID: 105637 } });
    const again = await submit({ recordKey: { ID: '105637' } });
    assert.equal(again.instanceId, first.instanceId);
    assert.equal(again.alreadySubmitted, true);
    assert.equal(f.wf2.state().instances.length, 1);
    assert.equal(applied.length, 1, 'the form status is applied once');
    // A concurrent submission that loses the race hits ZWF2_UX_INS_ACTIVE.
    f.wf2.failNext('insertInstance', Object.assign(new Error('ORA-00001'), { errorNum: 1 }));
    await rejects({ recordKey: { ID: 105639 } }, 'ALREADY_IN_APPROVAL');
  });

  it('refuses what it cannot route, records it, and leaves nothing behind', async () => {
    await rejects({ recordKey: { ID: 1 } }, 'WORKFLOW_CANNOT_START');
    // Requester 2280 has no supervisor: level 1 cannot be resolved.
    await rejects({ recordKey: { ID: 105638 } }, 'WORKFLOW_CANNOT_START');
    assert.deepEqual(
      recorded.map((e) => e.errorCode),
      ['RECORD_NOT_FOUND', 'APPROVERS_UNAVAILABLE'],
    );
    assert.ok(recorded[1].detail.issues[0].message.startsWith('Direct supervisor:'));
    assert.equal(recorded[1].keyJson, '{"ID":"105638"}');
    await rejects({ recordKey: { ID: 105637 }, eventCode: 'RESUBMIT' }, 'NOTHING_TO_RESUBMIT');
    await rejects({ recordKey: { REQ: 1 } }, 'VALIDATION_ERROR');
    handler.fail = true;
    await rejects({ recordKey: { ID: 105637 } }, 'WORKFLOW_CANNOT_START');
    assert.equal(recorded.at(-1).errorCode, 'STATUS_NOT_APPLIED');
    const s = f.wf2.state();
    assert.equal(
      s.instances.length + s.stages.length + s.tasks.length + s.actions.length,
      0,
      'rolled back',
    );
  });

  it('refuses forms that are not live', async () => {
    const current = ok(await f.get(`/forms/${form.formId}`));
    ok(
      await f.send('post', `/forms/${form.formId}/runtime/disable`, {
        rowVersion: current.rowVersion,
      }),
    );
    await rejects({ recordKey: { ID: 105637 } }, 'WORKFLOW_NOT_LIVE');
    assert.equal(await f.store.db.withConnection(POOLS.LOW, (c) => service.isLive(c, 'PR')), false);
    await assert.rejects(
      f.store.db.withTransaction(POOLS.LOW, (c) =>
        service.submit(c, { formCode: 'NOPE', recordKey: { ID: 1 }, actorUserId: '1' }),
      ),
      (error) => error.code === 'WORKFLOW_NOT_LIVE',
    );
  });

  it('resubmits a rejected record as a new linked cycle and shows the timeline', async () => {
    const first = await submit({ recordKey: { ID: 105637 } });
    f.wf2.state().instances[0].status = 'REJECTED';
    await rejects({ recordKey: { ID: 105637 } }, 'USE_RESUBMIT');
    const second = await submit({ recordKey: { ID: 105637 }, eventCode: 'RESUBMIT' });
    assert.equal(second.cycleNo, 2);
    const timeline = await f.store.db.withConnection(POOLS.LOW, (c) =>
      service.timeline(c, { formCode: 'PR', recordKey: { ID: 105637 } }),
    );
    assert.deepEqual(
      timeline.map((c) => [c.cycleNo, c.status, c.eventCode]),
      [
        [1, 'REJECTED', 'SUBMIT'],
        [2, 'IN_PROCESS', 'RESUBMIT'],
      ],
    );
    assert.equal(timeline[1].previousInstanceId, first.instanceId);
    assert.equal(timeline[1].actions[0].actionCode, 'RESUBMITTED');
    assert.equal(timeline[1].tasks[0].holderUserId, accounts['1653']);
  });

  it('records refusals in a separate transaction by default', async () => {
    const calls = [];
    const r = f.wf2.repositories;
    const separate = createSubmissionService({
      repository: r.runtime,
      forms: r.forms,
      mappings: r.mappings,
      dictionary: r.dictionary,
      workflows: r.workflows,
      templates: r.templates,
      delegations: r.delegations,
      resolver: createResolverEngine({ repository: r.resolver }),
      handlers: f.formHandlers,
      withTransaction: async (pool, work) => {
        calls.push(pool);
        return work({});
      },
    });
    await assert.rejects(
      f.store.db.withConnection(POOLS.LOW, (c) =>
        separate.submit(c, { formCode: 'PR', recordKey: { ID: 1 }, actorUserId: '1' }),
      ),
      (error) => error.code === 'WORKFLOW_CANNOT_START',
    );
    assert.deepEqual(calls, [POOLS.LOW]);
    assert.equal(f.wf2.state().exceptions[0].errorCode, 'RECORD_NOT_FOUND');

    const list = ok(await f.get('/exceptions?status=OPEN', 'recovery'));
    assert.equal(list[0].formCode, 'PR');
    assert.deepEqual(list[0].recordKey, { ID: '1' });
    assert.equal((await f.get('/exceptions', 'viewer')).status, 403);
  });
});
