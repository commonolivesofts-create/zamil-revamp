/*
 * Workflow Manager V2 — level options and the form contract added for ExpenseHub:
 *   - `excludeRequester`: nobody approves their own request, by any path a task can take;
 *   - an optional supervisor: the chain of managers ends without blocking the request;
 *   - role members limited to business units count only for requests of those units;
 *   - applyStatus receives the comment, and onLevelStarted tells the form which level started;
 *   - workflowRuntime.latest / latestMany / openTasks / isParticipant.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createFormHandlerRegistry } from '../src/modules/workflow-manager-v2/integration/formHandlers.js';
import * as resolverRepository from '../src/modules/workflow-manager-v2/resolvers/resolver.repository.js';
import { createResolverEngine } from '../src/modules/workflow-manager-v2/resolvers/resolverEngine.js';
import {
  decisionRefusal,
  transferRefusal,
} from '../src/modules/workflow-manager-v2/runtime/decisionModel.js';
import * as runtimeRepository from '../src/modules/workflow-manager-v2/runtime/runtime.repository.js';
import {
  defaultDesign,
  defaultLevel,
  validateDesign,
} from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { designSchema } from '../src/modules/workflow-manager-v2/workflows/workflows.validation.js';
import { createAuthStore } from './helpers/authFakes.js';
import { installWf2 } from './helpers/wf2Fakes.js';
import { setupLiveForm } from './helpers/wf2Live.js';

const FIELDS = [{ key: 'requester', label: 'Requester', type: 'STRING', role: 'REQUESTER' }];
const supervisor = (depth, extra = {}) => ({
  type: 'SUPERVISOR',
  depth,
  field: 'requester',
  ...extra,
});
const role = (roleCode) => ({ type: 'ROLE', roleCode });
const level = (id, approvers, extra = {}) => ({ ...defaultLevel(id, id), approvers, ...extra });
const chain = (extra = {}) => [
  level('m1', [supervisor(1)], extra),
  level('m2', [supervisor(2, { optional: true })], extra),
  level('m3', [supervisor(3, { optional: true })], extra),
];
const errors = (levels) =>
  [levels].flat().flatMap((l) => l.issues.filter((i) => i.severity === 'ERROR').map((i) => i.code));
const people = (l) => l.approvers.map((p) => p.employeeNumber);

/** Requester R → manager M → director D → CEO C, who is recorded as their own supervisor. */
function organisation(extra = []) {
  const wf2 = installWf2(createAuthStore());
  const person = (employeeNumber, personId, supervisorPersonId, more = {}) => ({
    employeeNumber,
    fullName: `Person ${employeeNumber}`,
    personId,
    supervisorPersonId,
    userId: `u${employeeNumber}`,
    ...more,
  });
  [
    person('R', 1, 2, { roles: ['FINANCE'] }),
    person('M', 2, 3),
    person('D', 3, 4),
    person('C', 4, 4),
    ...extra.map((e) => person(...e)),
  ].forEach((p) => wf2.addPerson(p));
  const engine = createResolverEngine({ repository: wf2.repositories.resolver });
  return (levels, requester, scopeValue = null) =>
    engine.resolveRoute({}, { levels }, { values: { requester }, fields: FIELDS, scopeValue });
}

describe('V2 optional supervisor', () => {
  it('ends the chain at the top, also when the top manager supervises themselves', async () => {
    const resolve = organisation([['T', 9, null]]);
    const director = await resolve(chain(), 'D');
    assert.deepEqual(
      director.map((l) => [people(l), l.skipped, l.skipReason]),
      [
        [['C'], false, null],
        [[], true, 'NO_SUPERVISOR'],
        [[], true, 'NO_SUPERVISOR'],
      ],
    );
    assert.deepEqual(errors(director), []);
    const [, second] = await resolve([level('a', [role('FINANCE')]), chain()[1]], 'T');
    assert.equal(second.skipReason, 'NO_SUPERVISOR', 'no supervisor recorded');
  });

  it('never returns to the requester or an earlier manager when the chain loops', async () => {
    const resolve = organisation([
      ['X', 10, 11],
      ['Y', 11, 10],
    ]);
    const levels = await resolve(chain(), 'X');
    assert.deepEqual(levels.map(people), [['Y'], [], []]);
    // Without the option the chain is followed as before.
    const before = await resolve([level('m2', [supervisor(2)])], 'X');
    assert.deepEqual(people(before[0]), ['X']);
  });

  it('keeps every other problem of the chain an error', async () => {
    const resolve = organisation([
      ['L', 20, 99], // the supervisor left the company
      ['A', 21, 22], // two records of the supervisor
      ['B1', 22, null],
      ['B2', 22, null],
      ['N', 23, 24], // the supervisor has no account
      ['S', 24, null, { userId: null }],
    ]);
    const optional = [level('m1', [supervisor(1, { optional: true })])];
    for (const [requester, code] of [
      ['L', 'SUPERVISOR_NOT_CURRENT'],
      ['A', 'SUPERVISOR_AMBIGUOUS'],
      ['N', 'APPROVER_NO_ACCOUNT'],
    ]) {
      const levels = await resolve(optional, requester);
      assert.deepEqual(errors(levels), [code]);
      assert.equal(levels[0].skipped, false);
    }
  });

  it('still lets the other approvers of the level decide', async () => {
    const levels = await organisation()(
      [level('m1', [supervisor(1, { optional: true }), role('FINANCE')])],
      'C',
    );
    assert.deepEqual(people(levels[0]), ['R']);
    assert.equal(levels[0].skipped, false);
  });

  it('compares with the last level that had approvers when one in between is skipped', async () => {
    const levels = await organisation()(
      [...chain().slice(0, 2), level('ceo', [{ type: 'EMPLOYEE', employeeNumber: 'C' }])],
      'D',
    );
    assert.deepEqual(
      levels.map((l) => l.skipReason),
      [null, 'NO_SUPERVISOR', 'SAME_AS_PREVIOUS'],
    );
  });

  it('never approves by skipping: a route with every level skipped is an error', async () => {
    const levels = await organisation()(chain().slice(1), 'C');
    assert.deepEqual(errors(levels), ['NO_APPROVER']);
    assert.equal(levels.at(-1).skipped, false);
    const findings = validateDesign(
      { ...defaultDesign(), routes: [{ ...defaultDesign().routes[0], levels: chain().slice(1) }] },
      'STANDARD',
    );
    assert.ok(findings.some((f) => f.code === 'EVERY_LEVEL_OPTIONAL' && f.severity === 'WARNING'));
  });
});

describe('V2 exclude the requester', () => {
  const own = { excludeRequester: true };

  it('takes the requester out of the approvers', async () => {
    const resolve = organisation([['F', 30, 3, { roles: ['FINANCE'] }]]);
    const finance = (extra) => [level('fin', [role('FINANCE')], extra)];
    assert.deepEqual(people((await resolve(finance(), 'R'))[0]).sort(), ['F', 'R']);
    assert.deepEqual(people((await resolve(finance(own), 'R'))[0]), ['F']);
    assert.deepEqual(people((await resolve(finance(own), 'M'))[0]).sort(), ['F', 'R']);
  });

  it('asks their direct supervisor when nobody is left', async () => {
    const resolve = organisation();
    const [first] = await resolve([level('fin', [role('FINANCE')], own)], 'R');
    assert.deepEqual(people(first), ['M']);
    assert.deepEqual(errors(first), []);
  });

  it('reports an error when there is no supervisor to ask', async () => {
    const [first] = await organisation()(
      [level('ceo', [{ type: 'EMPLOYEE', employeeNumber: 'C' }], own)],
      'C',
    );
    assert.deepEqual(people(first), []);
    assert.deepEqual(errors(first), ['SUPERVISOR_MISSING']);
    assert.match(first.issues[0].message, /cannot approve their own request/);
  });

  it('refuses every decision of the requester and every transfer to them', () => {
    const task = {
      status: 'OPEN',
      holderUserId: '7',
      rowVersion: 1,
      allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'FORWARD', 'REASSIGN'],
    };
    const design = { actions: task.allowedActions, commentRequired: [], excludeRequester: true };
    const instance = { status: 'IN_PROCESS', requesterUserId: '7', requesterNumber: '2172' };
    const base = { task, instance, design, actorUserId: '7', comment: 'x' };
    for (const action of ['APPROVE', 'REJECT', 'RETURN']) {
      assert.equal(decisionRefusal({ ...base, action }).code, 'OWN_REQUEST');
    }
    // The requester had no account when the request was submitted: the number still tells.
    const later = { ...instance, requesterUserId: null };
    assert.equal(
      decisionRefusal({ ...base, instance: later, action: 'APPROVE', actorNumber: '2172' }).code,
      'OWN_REQUEST',
    );
    assert.equal(
      decisionRefusal({ ...base, instance: later, action: 'APPROVE', actorNumber: '3' }),
      null,
    );
    const other = { ...base, design: { ...design, excludeRequester: false } };
    assert.equal(decisionRefusal({ ...other, action: 'APPROVE' }), null);

    const held = { ...base, task: { ...task, holderUserId: '9' }, toUserId: '7' };
    for (const [kind, asAdmin, actorUserId] of [
      ['FORWARD', false, '9'],
      ['REASSIGN', false, '9'],
      ['REASSIGN', true, '1'],
    ]) {
      assert.equal(
        transferRefusal({ ...held, kind, asAdmin, actorUserId }).code,
        'OWN_REQUEST',
        `${kind} ${asAdmin}`,
      );
    }
    assert.equal(
      transferRefusal({ ...held, kind: 'FORWARD', actorUserId: '9', toUserId: '8' }),
      null,
    );
  });

  it('refuses the requester end to end: delegation, forward and a task they hold anyway', async () => {
    const { f, ok, submit } = await setupLiveForm({
      levels: () => [level('l1', [supervisor(1)], own), level('l2', [supervisor(2)], own)],
    });
    const requester = f.users.zaid.userId;
    f.wf2.state().delegations.push({
      delegationId: f.wf2.newId(),
      delegatorUserId: f.users.mahmood.userId,
      delegateUserId: requester,
      scopeType: 'ALL',
      formId: null,
      workflowId: null,
      allowedActions: ['APPROVE', 'REJECT'],
      startAt: new Date(Date.now() - 3600000).toISOString(),
      endAt: new Date(Date.now() + 3600000).toISOString(),
      status: 'ACTIVE',
      rowVersion: 1,
    });
    const { instanceId } = await submit(1);
    const [task] = f.wf2.state().tasks;
    assert.equal(task.holderUserId, f.users.mahmood.userId, 'the delegation is ignored');

    const forward = await f.send(
      'post',
      `/tasks/${task.taskId}/transfer`,
      { kind: 'FORWARD', toUserId: requester, comment: 'You do it', rowVersion: 1 },
      'mahmood',
    );
    assert.equal(forward.status, 403, JSON.stringify(forward.body));
    assert.equal(forward.body.error.code, 'OWN_REQUEST');

    f.wf2.state().tasks[0].holderUserId = requester;
    const decided = await f.send(
      'post',
      `/tasks/${task.taskId}/decision`,
      { action: 'APPROVE', rowVersion: 1 },
      'zaid',
    );
    assert.equal(decided.status, 403);
    assert.equal(decided.body.error.code, 'OWN_REQUEST');
    assert.deepEqual(ok(await f.get(`/requests/${instanceId}`, 'zaid')).myTask.decisions, []);
    assert.equal(f.wf2.state().tasks[0].status, 'OPEN');
  });

  it('warns when the requester is also named as the approver', () => {
    const design = defaultDesign();
    design.routes[0].levels = [level('l1', [{ type: 'REQUESTER' }], own)];
    const codes = validateDesign(design, 'STANDARD').map((f) => f.code);
    assert.ok(codes.includes('REQUESTER_EXCLUDED'));
    assert.ok(!codes.includes('REQUESTER_APPROVES'));
  });
});

describe('V2 level options in a saved design', () => {
  const save = (levels) =>
    designSchema.validate({
      ...defaultDesign(),
      routes: [{ ...defaultDesign().routes[0], levels }],
    });

  it('are off unless chosen, and belong to levels and supervisors only', () => {
    const plain = defaultLevel('l1', 'L1');
    delete plain.excludeRequester;
    const { value, error } = save([plain]);
    assert.equal(error, undefined);
    assert.equal(value.routes[0].levels[0].excludeRequester, false);
    assert.equal(value.routes[0].levels[0].approvers[0].optional, false);
    assert.equal(save(chain({ excludeRequester: true })).error, undefined);
    assert.ok(save([level('l1', [{ ...role('X'), optional: true }])]).error);
  });
});

describe('V2 role members limited to business units', () => {
  const members = [
    ['AAPONLY', 40, null, { roles: ['ACCOUNTANT'], roleUnits: { ACCOUNTANT: ['AAP'] } }],
    ['BOTH', 41, null, { roles: ['ACCOUNTANT'], roleUnits: { ACCOUNTANT: ['PKG', 'AAP'] } }],
  ];
  const everyUnit = ['EVERY', 42, null, { roles: ['ACCOUNTANT'] }];
  const accountant = [level('acc', [role('ACCOUNTANT')])];

  it('count only for requests of their units, whichever way the unit is written', async () => {
    const resolve = organisation([...members, everyUnit]);
    const who = async (scope) => people((await resolve(accountant, 'R', scope))[0]).sort();
    assert.deepEqual(await who('AAP'), ['AAPONLY', 'BOTH', 'EVERY']);
    assert.deepEqual(await who('IPP BU'), ['AAPONLY', 'BOTH', 'EVERY']);
    assert.deepEqual(await who('PKG'), ['BOTH', 'EVERY']);
    assert.deepEqual(await who('APP'), ['EVERY']);
    assert.deepEqual(await who(null), ['EVERY'], 'no business unit: only unlimited members');
  });

  it('explain why nobody was found', async () => {
    const resolve = organisation(members);
    const [app] = await resolve(accountant, 'R', 'APP');
    assert.deepEqual(errors(app), ['ROLE_EMPTY']);
    assert.match(app.issues[0].message, /for APP BU/);
    const [none] = await resolve(accountant, 'R');
    assert.match(none.issues[0].message, /has no business unit/);
  });

  it('use the organization of the record at submission, in the preview and in the simulation', async () => {
    const { f, ok, submit, form } = await setupLiveForm({
      businessUnit: 'PKG',
      roles: ['ACCOUNTANT'],
      levels: () => accountant,
    });
    const limit = (name, units) =>
      f.wf2.addPerson({
        employeeNumber: f.users[name].employeeNumber,
        userId: f.users[name].userId,
        roles: ['ACCOUNTANT'],
        roleUnits: { ACCOUNTANT: units },
      });
    limit('mahmood', ['AAP']);
    limit('bader', ['PKG']);
    const version = f.wf2.state().workflowVersions[0];
    const base = `/workflows/${version.workflowId}/versions/${version.workflowVersionId}`;
    for (const action of ['resolve', 'simulate']) {
      const result = ok(
        await f.send('post', `${base}/${action}`, { formId: form.formId, key: { ID: 1 } }),
      );
      assert.deepEqual(people(result.levels[0]), [f.users.bader.employeeNumber], action);
    }
    // Typed values have no data mapping: the workflow's organization field names the unit.
    const { config } = f.wf2.state().workflowVersions[0];
    const unit = { key: 'unit', label: 'Business unit', type: 'STRING', role: 'ORGANIZATION' };
    config.fields.push(unit);
    for (const action of ['resolve', 'simulate']) {
      const values = { requester: f.users.zaid.employeeNumber, unit: 'AAP' };
      const result = ok(await f.send('post', `${base}/${action}`, { values }));
      assert.deepEqual(people(result.levels[0]), [f.users.mahmood.employeeNumber], action);
    }
    config.fields.splice(config.fields.indexOf(unit), 1);
    await submit(1);
    assert.deepEqual(
      f.wf2.state().tasks.map((t) => t.holderUserId),
      [f.users.bader.userId],
    );
    assert.equal(f.wf2.state().instances[0].snapshot.scopeValue, 'PKG');
  });

  it('are all unlimited while the database has no business-unit column', async () => {
    const statements = [];
    const connection = {
      async execute(sql) {
        statements.push(sql);
        if (/ur\.business_units/.test(sql)) {
          throw Object.assign(new Error('ORA-00904: "UR"."BUSINESS_UNITS": invalid identifier'), {
            errorNum: 904,
          });
        }
        return { rows: [{ EMPLOYEE_NUMBER: '1', USER_ID: '7', BUSINESS_UNITS: '*' }] };
      },
    };
    const [person] = await resolverRepository.roleMembers(connection, 'ACCOUNTANT');
    assert.equal(person.businessUnits, null);
    await resolverRepository.roleMembers(connection, 'ACCOUNTANT');
    assert.equal(statements.length, 3, 'the failing statement is not repeated');
  });
});

describe('V2 form contract', () => {
  const twoLevels = () => [
    level('first', [supervisor(1)]),
    level('second', [supervisor(2)]),
    level('third', [supervisor(3, { optional: true })]),
  ];
  const decide = async ({ f, ok }, as, body) => {
    const [item] = ok(await f.get('/worklist', as));
    return f.send('post', `/tasks/${item.taskId}/decision`, { rowVersion: 1, ...body }, as);
  };

  it('tells the form when each level starts and which one is last', async () => {
    const live = await setupLiveForm({ levels: twoLevels });
    const { f, ok, submit, started, applied } = live;
    const { instanceId } = await submit(1);
    ok(await decide(live, 'mahmood', { action: 'APPROVE' }));
    const common = { recordKey: { ID: '1' }, instanceId, cycleNo: 1 };
    assert.deepEqual(started, [
      {
        ...common,
        levelId: 'first',
        levelName: 'first',
        isLast: false,
        approverUserIds: [f.users.mahmood.userId],
        actorUserId: f.users.zaid.userId,
        actorEmployeeNumber: null,
      },
      {
        ...common,
        levelId: 'second',
        levelName: 'second',
        isLast: true, // the third level is skipped: the chain of managers ended
        approverUserIds: [f.users.bader.userId],
        actorUserId: f.users.mahmood.userId,
        actorEmployeeNumber: f.users.mahmood.employeeNumber,
      },
    ]);
    const skipped = f.wf2.state().actions.find((a) => a.actionCode === 'STAGE_SKIPPED');
    assert.deepEqual(skipped.detail, { level: 'third', reason: 'NO_SUPERVISOR' });

    ok(await decide(live, 'bader', { action: 'REJECT', comment: '  Not needed ' }));
    assert.deepEqual(
      applied.map((a) => [a.status, a.comment]),
      [
        ['IN_PROCESS', null],
        ['REJECTED', 'Not needed'],
      ],
    );
  });

  it('passes the reason of a withdrawal', async () => {
    const { f, ok, submit, applied } = await setupLiveForm({ levels: twoLevels });
    const { instanceId } = await submit(1);
    const { rowVersion } = ok(await f.get(`/requests/${instanceId}`, 'zaid'));
    ok(
      await f.send(
        'post',
        `/requests/${instanceId}/cancel`,
        { comment: 'Wrong amount', rowVersion },
        'zaid',
      ),
    );
    assert.deepEqual(applied.at(-1).comment, 'Wrong amount');
    assert.equal(applied.at(-1).status, 'WITHDRAWN');
  });

  it('undoes the whole step when the form cannot start the level', async () => {
    const live = await setupLiveForm({ levels: twoLevels });
    const { f, submit, handler } = live;
    handler.failLevel = 'first';
    await assert.rejects(submit(1), (error) => {
      assert.equal(error.details[0].field, 'STATUS_NOT_APPLIED');
      return true;
    });
    assert.equal(f.wf2.state().instances.length, 0);

    handler.failLevel = 'second';
    await submit(1);
    const res = await decide(live, 'mahmood', { action: 'APPROVE' });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'STATUS_NOT_APPLIED');
    const s = f.wf2.state();
    assert.deepEqual(
      s.tasks.map((t) => t.status),
      ['OPEN'],
    );
    assert.equal(s.stages[1].status, 'PENDING');
  });

  it('accepts a handler without the hook, and only a function as the hook', () => {
    const handler = { formCode: 'X', canView: async () => true, applyStatus: async () => {} };
    assert.doesNotThrow(() => createFormHandlerRegistry([handler]));
    assert.throws(
      () => createFormHandlerRegistry([{ ...handler, onLevelStarted: true }]),
      /onLevelStarted/,
    );
  });

  it('answers latest, latestMany, openTasks and isParticipant', async () => {
    const live = await setupLiveForm({ levels: twoLevels });
    const { f, ok, submit, submission } = live;
    const first = await submit(1);
    await submit(2);
    const latest = (id) => submission.latest({}, { formCode: 'PR', recordKey: { ID: id } });
    const running = await latest(1);
    assert.equal(running.instanceId, first.instanceId);
    assert.deepEqual(
      [running.status, running.levelName, running.waitingOn, running.cycleNo],
      ['IN_PROCESS', 'first', ['Manager User'], 1],
    );
    assert.ok(running.waitingSince);
    assert.equal(running.recordKey, undefined);
    assert.equal(await latest(3), null);

    const many = await submission.latestMany(
      {},
      { formCode: 'PR', recordKeys: [{ ID: 1 }, { ID: '2' }, { ID: 3 }] },
    );
    assert.deepEqual([...many.keys()], ['{"ID":"1"}', '{"ID":"2"}']);
    assert.deepEqual(
      await submission.latestMany({}, { formCode: 'PR', recordKeys: [] }),
      new Map(),
    );

    const tasksOf = (name) =>
      submission.openTasks({}, { formCode: 'PR', userId: f.users[name].userId });
    const [task, ...others] = await tasksOf('mahmood');
    assert.equal(others.length, 1);
    assert.deepEqual([task.recordKey, task.levelName, task.isLast], [{ ID: '1' }, 'first', false]);
    ok(await decide(live, 'mahmood', { action: 'APPROVE' }));
    assert.equal((await tasksOf('mahmood')).length, 1);
    assert.equal((await tasksOf('bader'))[0].isLast, true);

    const involved = (name, id = 1) =>
      submission.isParticipant(
        {},
        { formCode: 'PR', recordKey: { ID: id }, userId: f.users[name].userId },
      );
    assert.equal(await involved('bader'), true);
    assert.equal(await involved('bader', 2), false, 'their level has not started');
    assert.equal(await involved('carol'), false);

    ok(await decide(live, 'bader', { action: 'APPROVE' }));
    const done = await latest(1);
    assert.deepEqual(
      [done.status, done.levelName, done.waitingOn, done.waitingSince],
      ['APPROVED', null, [], null],
    );
  });

  it('reads many records in one round trip, joining the people of one level', async () => {
    const row = (INSTANCE_ID, ID, HOLDER_NAME) => ({
      INSTANCE_ID,
      RECORD_KEY_JSON: JSON.stringify({ ID }),
      CYCLE_NO: 2,
      STATUS: 'IN_PROCESS',
      ROW_VERSION: 4,
      LEVEL_NAME: 'Finance',
      HOLDER_NAME,
    });
    const calls = [];
    const connection = {
      async execute(sql, binds) {
        calls.push({ sql, binds });
        return { rows: [row('9', '1', 'One'), row('9', '1', 'Two'), row('10', '2', 'One')] };
      },
    };
    const keyHashes = Array.from({ length: 1001 }, (_, i) => `hash${i}`);
    const cycles = await runtimeRepository.latestCycles(connection, { formCode: 'PR', keyHashes });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].sql.match(/record_key_hash IN \(/g).length, 2, 'at most 1,000 per list');
    assert.equal(Object.keys(calls[0].binds).length, 1002);
    assert.deepEqual(
      cycles.map((c) => [c.instanceId, c.recordKey, c.waitingOn]),
      [
        ['9', { ID: '1' }, ['One', 'Two']],
        ['10', { ID: '2' }, ['One']],
      ],
    );
  });
});
