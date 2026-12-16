/*
 * Workflow Manager V2 — E3 delegation at task activation, Forward and Reassign: substitutes act on
 * behalf of the original approver with narrowed actions; existing tasks never move; a forwarded
 * or reassigned task leaves its former holder at once; administrators reassign with a reason; no
 * transfer while information is requested.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { transferRefusal } from '../src/modules/workflow-manager-v2/runtime/decisionModel.js';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { setupLiveForm } from './helpers/wf2Live.js';

const HOUR = 3600000;
const iso = (hours) => new Date(Date.now() + hours * HOUR).toISOString();
const delegate = (f, from, to, overrides = {}) =>
  f.wf2.state().delegations.push({
    delegationId: f.wf2.newId(),
    delegatorUserId: f.users[from].userId,
    delegateUserId: f.users[to].userId,
    scopeType: 'ALL',
    formId: null,
    workflowId: null,
    allowedActions: ['APPROVE', 'REJECT'],
    startAt: iso(-1),
    endAt: iso(48),
    status: 'ACTIVE',
    rowVersion: 1,
    ...overrides,
  });
// Levels that allow Forward and Reassign (Reassign only on the second level).
const transferLevels = (n) => [
  { ...defaultLevel('l1', 'Direct supervisor'), actions: ['APPROVE', 'REJECT', 'FORWARD'] },
  {
    ...defaultLevel('l2', 'HR'),
    approvers: [{ type: 'EMPLOYEE', employeeNumber: n.bader }],
    actions: ['APPROVE', 'REJECT', 'REASSIGN'],
  },
];

describe('V2 transfer rules', () => {
  const task = {
    status: 'OPEN',
    holderUserId: '7',
    rowVersion: 1,
    allowedActions: ['APPROVE', 'FORWARD'],
  };
  const base = {
    task,
    instance: { status: 'IN_PROCESS' },
    actorUserId: '7',
    kind: 'FORWARD',
    toUserId: '8',
    comment: 'Please',
    design: { actions: ['APPROVE', 'FORWARD'], commentRequired: ['FORWARD'] },
    rowVersion: 1,
  };
  it('lets the holder forward and an administrator reassign', () => {
    assert.equal(transferRefusal(base), null);
    assert.equal(transferRefusal({ ...base, comment: '' }).code, 'COMMENT_REQUIRED');
    assert.equal(transferRefusal({ ...base, toUserId: '7' }).code, 'SAME_HOLDER');
    assert.equal(transferRefusal({ ...base, kind: 'REASSIGN' }).code, 'ACTION_NOT_ALLOWED');
    assert.equal(transferRefusal({ ...base, actorUserId: '9' }).code, 'NOT_YOUR_TASK');
    assert.equal(
      transferRefusal({ ...base, actorUserId: '9', kind: 'REASSIGN', asAdmin: true }),
      null,
    );
    assert.equal(
      transferRefusal({ ...base, actorUserId: '9', kind: 'REASSIGN', asAdmin: true, comment: '' })
        .code,
      'COMMENT_REQUIRED',
    );
    assert.equal(
      transferRefusal({ ...base, actorUserId: '9', kind: 'FORWARD', asAdmin: true }).code,
      'NOT_YOUR_TASK',
      'administrators reassign, never forward',
    );
    assert.equal(transferRefusal({ ...base, openRfi: true }).code, 'WAITING_FOR_INFORMATION');
  });
});

describe('V2 delegation at task activation (E3)', () => {
  it('gives new tasks to the substitute, on behalf of the approver, with narrowed actions', async () => {
    const { f, ok, submit } = await setupLiveForm();
    delegate(f, 'mahmood', 'carol');
    const { instanceId } = await submit(1);
    const task = f.wf2.state().tasks[0];
    assert.equal(task.holderUserId, f.users.carol.userId);
    assert.equal(task.originalUserId, f.users.mahmood.userId);
    assert.equal(task.onBehalfOfUserId, f.users.mahmood.userId);
    assert.deepEqual(
      task.allowedActions,
      ['APPROVE', 'REJECT'],
      'RFI and FORWARD were not delegated',
    );
    assert.ok(f.wf2.state().actions.some((a) => a.actionCode === 'TASK_DELEGATED'));
    assert.equal(ok(await f.get('/worklist', 'mahmood')).length, 0);
    assert.equal(ok(await f.get('/worklist', 'carol')).length, 1);
    const detail = ok(await f.get(`/requests/${instanceId}`, 'carol'));
    assert.deepEqual(detail.myTask.transfers, [], 'the substitute may not forward');
    // The approver still sees the request, as its original approver.
    assert.equal(ok(await f.get(`/requests/${instanceId}`, 'mahmood')).myTask, null);
    const done = ok(
      await f.send(
        'post',
        `/tasks/${detail.myTask.taskId}/decision`,
        { action: 'APPROVE', rowVersion: 1 },
        'carol',
      ),
    );
    const approved = f.wf2.state().actions.find((a) => a.actionCode === 'APPROVED');
    assert.equal(approved.actorUserId, f.users.carol.userId);
    assert.equal(approved.onBehalfOfUserId, f.users.mahmood.userId);
    assert.equal(done.stages[1].status, 'ACTIVE');
  });

  it('applies when a later level starts, and never moves tasks that already exist', async () => {
    const { f, ok, submit } = await setupLiveForm();
    const { instanceId } = await submit(2);
    delegate(f, 'mahmood', 'carol'); // after the task was created: it stays with Manager
    delegate(f, 'bader', 'carol');
    assert.equal(f.wf2.state().tasks[0].holderUserId, f.users.mahmood.userId);
    const { myTask } = ok(await f.get(`/requests/${instanceId}`, 'mahmood'));
    ok(
      await f.send(
        'post',
        `/tasks/${myTask.taskId}/decision`,
        { action: 'APPROVE', rowVersion: 1 },
        'mahmood',
      ),
    );
    const level2 = f.wf2.state().tasks[1];
    assert.equal(
      level2.holderUserId,
      f.users.carol.userId,
      'Supervisor is away when level 2 starts',
    );
    assert.equal(level2.originalUserId, f.users.bader.userId);
  });

  it('ignores a substitute who can no longer sign in', async () => {
    const { f, submit } = await setupLiveForm();
    delegate(f, 'mahmood', 'carol');
    f.store.user(f.users.carol.userId).accountStatus = 'DISABLED';
    await submit(3);
    assert.equal(f.wf2.state().tasks[0].holderUserId, f.users.mahmood.userId);
  });
});

describe('V2 Forward and Reassign (E3)', () => {
  it('forwards a task: the former holder loses it, the original approver is kept', async () => {
    const { f, ok, submit } = await setupLiveForm({ levels: transferLevels });
    const { instanceId } = await submit(1);
    const { myTask } = ok(await f.get(`/requests/${instanceId}`, 'mahmood'));
    assert.deepEqual(myTask.transfers, ['FORWARD']);
    const people = ok(await f.get('/worklist/people?search=user', 'mahmood'));
    assert.ok(people.some((p) => p.userId === f.users.carol.userId));
    assert.ok(!people.some((p) => p.userId === f.users.mahmood.userId), 'yourself is left out');
    const forward = (body, as = 'mahmood') =>
      f.send(
        'post',
        `/tasks/${myTask.taskId}/transfer`,
        { kind: 'FORWARD', rowVersion: 1, ...body },
        as,
      );
    assert.equal(
      (await forward({ toUserId: f.users.carol.userId })).body.error.code,
      'COMMENT_REQUIRED',
    );
    assert.equal(
      (await forward({ toUserId: f.users.mahmood.userId, comment: 'x' })).body.error.code,
      'SAME_HOLDER',
    );
    f.store.user(f.users.bader.userId).accountStatus = 'DISABLED';
    assert.equal((await forward({ toUserId: f.users.bader.userId, comment: 'x' })).status, 400);
    f.store.user(f.users.bader.userId).accountStatus = 'ACTIVE';
    const after = ok(
      await forward({ toUserId: f.users.carol.userId, comment: 'Carol knows this case' }),
    );
    assert.equal(after.myTask, null);
    const [old, current] = f.wf2.state().tasks;
    assert.equal(old.outcome, 'FORWARDED');
    assert.equal(current.holderUserId, f.users.carol.userId);
    assert.equal(current.originalUserId, f.users.mahmood.userId);
    assert.equal(current.onBehalfOfUserId, f.users.mahmood.userId);
    assert.equal(
      (
        await f.send(
          'post',
          `/tasks/${myTask.taskId}/decision`,
          { action: 'APPROVE', rowVersion: 2 },
          'mahmood',
        )
      ).body.error.code,
      'TASK_CLOSED',
      'the former holder can no longer act',
    );
    const carol = ok(await f.get(`/requests/${instanceId}`, 'carol'));
    const done = ok(
      await f.send(
        'post',
        `/tasks/${carol.myTask.taskId}/decision`,
        { action: 'APPROVE', rowVersion: carol.myTask.rowVersion },
        'carol',
      ),
    );
    assert.deepEqual(
      done.stages.map((s) => s.status),
      ['APPROVED', 'ACTIVE'],
      'the forwarded vote decides the level',
    );
    const forwarded = done.actions.find((a) => a.actionCode === 'TASK_FORWARDED');
    assert.equal(forwarded.comment, 'Carol knows this case');
  });

  it('lets an administrator reassign any open task with a reason, and blocks transfers during an RFI', async () => {
    const { f, ok, submit } = await setupLiveForm({ levels: transferLevels });
    const { instanceId } = await submit(2);
    const { myTask } = ok(await f.get(`/requests/${instanceId}`, 'mahmood'));
    const reassign = (body, as) =>
      f.send(
        'post',
        `/tasks/${myTask.taskId}/transfer`,
        { kind: 'REASSIGN', rowVersion: 1, toUserId: f.users.carol.userId, ...body },
        as,
      );
    assert.equal(
      (await reassign({ comment: 'x' }, 'mahmood')).body.error.code,
      'ACTION_NOT_ALLOWED',
      'level 1 does not allow Reassign',
    );
    assert.equal((await reassign({ comment: 'x' }, 'bader')).status, 403);
    assert.equal(ok(await f.get(`/requests/${instanceId}`, 'recovery')).canReassignAny, true);
    assert.equal(ok(await f.get(`/requests/${instanceId}`, 'zaid')).canReassignAny, false);
    assert.equal((await reassign({}, 'recovery')).body.error.code, 'COMMENT_REQUIRED');
    f.wf2.state().rfis = [{ instanceId, status: 'OPEN' }];
    assert.equal(
      (await reassign({ comment: 'Manager left' }, 'recovery')).body.error.code,
      'WAITING_FOR_INFORMATION',
    );
    f.wf2.state().rfis = [];
    ok(await reassign({ comment: 'Manager left the company' }, 'recovery'));
    const action = f.wf2.state().actions.find((a) => a.actionCode === 'TASK_REASSIGNED');
    assert.equal(action.actorUserId, f.users.recovery.userId);
    assert.deepEqual(action.detail, { byAdministrator: true });
    assert.equal(f.wf2.state().tasks[1].holderUserId, f.users.carol.userId);
  });
});
