/*
 * Workflow Manager V2 — E2 approvals portal: decision rules (who may act, level outcome for
 * ANY / ALL / QUORUM and both rejection policies, record links), and the API end to end: own
 * worklists, request details for participants and monitors only, approve through every level to
 * the final status, rejection, comments, stale and foreign decisions, an open request for
 * information, parallel approvers, and a form that cannot apply the final status.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  decisionRefusal,
  nextStage,
  recordLink,
  stageOutcome,
} from '../src/modules/workflow-manager-v2/runtime/decisionModel.js';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { createFormHandlerRegistry } from '../src/modules/workflow-manager-v2/integration/formHandlers.js';
import { AppError } from '../src/shared/errors/AppError.js';
import { setupLiveForm } from './helpers/wf2Live.js';

const vote = (outcome) => ({ status: outcome ? 'COMPLETED' : 'OPEN', outcome: outcome ?? null });

describe('V2 decision rules', () => {
  it('decides a level for any-one, everyone and quorum', () => {
    assert.equal(stageOutcome({ mode: 'ANY' }, [vote('APPROVED'), vote()]), 'APPROVED');
    assert.equal(stageOutcome({ mode: 'ANY' }, [vote('REJECTED'), vote()]), 'REJECTED');
    assert.equal(
      stageOutcome({ mode: 'ANY', rejectionPolicy: 'WHEN_APPROVAL_IMPOSSIBLE' }, [
        vote('REJECTED'),
        vote(),
      ]),
      null,
    );
    assert.equal(
      stageOutcome({ mode: 'ANY', rejectionPolicy: 'WHEN_APPROVAL_IMPOSSIBLE' }, [
        vote('REJECTED'),
        vote('REJECTED'),
      ]),
      'REJECTED',
    );
    assert.equal(stageOutcome({ mode: 'ALL' }, [vote('APPROVED'), vote()]), null);
    assert.equal(stageOutcome({ mode: 'ALL' }, [vote('APPROVED'), vote('APPROVED')]), 'APPROVED');
    assert.equal(
      stageOutcome({ mode: 'ALL', rejectionPolicy: 'WHEN_APPROVAL_IMPOSSIBLE' }, [
        vote('REJECTED'),
        vote(),
      ]),
      'REJECTED',
    );
    const quorum = { mode: 'QUORUM', quorum: 2, rejectionPolicy: 'WHEN_APPROVAL_IMPOSSIBLE' };
    assert.equal(stageOutcome(quorum, [vote('REJECTED'), vote(), vote()]), null);
    assert.equal(stageOutcome(quorum, [vote('REJECTED'), vote('REJECTED'), vote()]), 'REJECTED');
    assert.equal(
      stageOutcome(quorum, [vote('APPROVED'), vote('REJECTED'), vote('APPROVED')]),
      'APPROVED',
    );
    // Tasks closed without a vote do not count.
    assert.equal(
      stageOutcome({ mode: 'ALL' }, [vote('APPROVED'), { status: 'CANCELLED', outcome: 'CLOSED' }]),
      'APPROVED',
    );
  });

  it('refuses decisions that are not the holder’s to make', () => {
    const task = {
      status: 'OPEN',
      holderUserId: '7',
      rowVersion: 1,
      allowedActions: ['APPROVE', 'REJECT'],
    };
    const base = {
      task,
      instance: { status: 'IN_PROCESS' },
      actorUserId: '7',
      action: 'APPROVE',
      design: { actions: ['APPROVE', 'REJECT'], commentRequired: ['REJECT'] },
      rowVersion: 1,
    };
    assert.equal(decisionRefusal(base), null);
    assert.equal(decisionRefusal({ ...base, actorUserId: '8' }).code, 'NOT_YOUR_TASK');
    assert.equal(decisionRefusal({ ...base, rowVersion: 2 }).code, 'STALE_RECORD');
    assert.equal(decisionRefusal({ ...base, action: 'RETURN' }).code, 'ACTION_NOT_ALLOWED');
    assert.equal(
      decisionRefusal({ ...base, action: 'REJECT', comment: '  ' }).code,
      'COMMENT_REQUIRED',
    );
    assert.equal(decisionRefusal({ ...base, openRfi: true }).code, 'WAITING_FOR_INFORMATION');
    assert.equal(
      decisionRefusal({ ...base, task: { ...task, status: 'COMPLETED' } }).code,
      'TASK_CLOSED',
    );
    assert.equal(
      decisionRefusal({ ...base, instance: { status: 'REJECTED' } }).code,
      'REQUEST_CLOSED',
    );
  });

  it('finds the next level and links to the record', () => {
    const stages = [
      { stageNo: 1, status: 'APPROVED' },
      { stageNo: 2, status: 'SKIPPED' },
      { stageNo: 3, status: 'PENDING' },
    ];
    assert.equal(nextStage(stages, 1).stageNo, 3);
    assert.equal(nextStage(stages, 3), null);
    assert.equal(
      recordLink('/hr/requisitions/:requisitionId', { ID: '105 637' }),
      '/hr/requisitions/105%20637',
    );
    assert.equal(recordLink('/hr/requisitions', { ID: '1' }), '/hr/requisitions');
    assert.equal(recordLink('/a/:x/b/:y', { X: '1' }), null);
    assert.equal(recordLink(null, { ID: '1' }), null);
  });
});

describe('V2 approvals portal (E2)', () => {
  it('runs a request through every level to approval, with worklists and details', async () => {
    const { f, ok, submit, applied } = await setupLiveForm();
    const { instanceId } = await submit(1);
    const mine = ok(await f.get('/worklist?tab=APPROVALS', 'mahmood'));
    assert.equal(mine.length, 1);
    assert.equal(mine[0].instanceId, instanceId);
    assert.equal(mine[0].currentLevel, 'Direct supervisor');
    assert.equal(ok(await f.get('/worklist?tab=APPROVALS', 'bader')).length, 0);
    assert.equal(ok(await f.get('/worklist?tab=REQUESTS', 'zaid')).length, 1);
    assert.equal(ok(await f.get('/worklist?tab=FYI', 'zaid'))[0].fyiLevel, 'Direct supervisor');

    const detail = ok(await f.get(`/requests/${instanceId}`, 'mahmood'));
    assert.equal(detail.recordLink, '/hr/requisitions/1');
    assert.deepEqual(detail.myTask.decisions, ['APPROVE', 'REJECT']);
    assert.deepEqual(detail.myTask.commentRequired, ['REJECT', 'FORWARD']);
    assert.deepEqual(detail.myTask.transfers, ['FORWARD']);
    assert.equal(detail.fields[0].value, f.users.zaid.employeeNumber);
    assert.deepEqual(
      detail.originalHierarchy.map((l) => l.skipped),
      [false, false, true],
    );
    assert.equal(
      ok(await f.get(`/requests/${instanceId}`, 'zaid')).myTask,
      null,
      'the requester sees, but cannot act',
    );
    assert.equal(
      (await f.get(`/requests/${instanceId}`, 'carol')).status,
      404,
      'not a participant',
    );
    assert.equal(ok(await f.get(`/requests/${instanceId}`, 'monitor')).instanceId, instanceId);
    assert.equal((await f.get('/worklist', 'viewer')).status, 403);

    const taskId = detail.myTask.taskId;
    const decide = (body, as) => f.send('post', `/tasks/${taskId}/decision`, body, as);
    assert.equal((await decide({ action: 'APPROVE', rowVersion: 1 }, 'bader')).status, 403);
    assert.equal(
      (await decide({ action: 'RETURN', rowVersion: 1 }, 'mahmood')).body.error.code,
      'ACTION_NOT_ALLOWED',
    );
    assert.equal(
      (await decide({ action: 'APPROVE', rowVersion: 9 }, 'mahmood')).body.error.code,
      'STALE_RECORD',
    );
    const afterFirst = ok(
      await decide({ action: 'APPROVE', comment: 'Fine by me', rowVersion: 1 }, 'mahmood'),
    );
    assert.equal(afterFirst.myTask, null);
    assert.deepEqual(
      afterFirst.stages.map((s) => s.status),
      ['APPROVED', 'ACTIVE', 'SKIPPED'],
    );
    assert.equal(
      (await decide({ action: 'APPROVE', rowVersion: 2 }, 'mahmood')).body.error.code,
      'TASK_CLOSED',
    );
    assert.equal(applied.length, 1, 'only IN_PROCESS so far');

    const second = ok(await f.get(`/requests/${instanceId}`, 'bader'));
    const done = ok(
      await f.send(
        'post',
        `/tasks/${second.myTask.taskId}/decision`,
        { action: 'APPROVE', rowVersion: 1 },
        'bader',
      ),
    );
    assert.equal(done.status, 'APPROVED');
    assert.deepEqual(
      done.stages.map((s) => s.status),
      ['APPROVED', 'APPROVED', 'SKIPPED'],
    );
    assert.deepEqual(
      applied.map((a) => a.status),
      ['IN_PROCESS', 'APPROVED'],
    );
    assert.ok(done.actions.some((a) => a.actionCode === 'APPROVED' && a.comment === 'Fine by me'));
    assert.deepEqual(
      done.actions.slice(-2).map((a) => a.actionCode),
      ['REQUEST_APPROVED', 'STATUS_APPLIED'],
    );
    assert.equal(ok(await f.get('/worklist?tab=HISTORY', 'mahmood'))[0].outcome, 'APPROVED');
    assert.equal(ok(await f.get('/worklist?tab=APPROVALS', 'bader')).length, 0);
  });

  it('rejects with a required comment and ends the request', async () => {
    const { f, ok, submit, applied } = await setupLiveForm();
    const { instanceId } = await submit(2);
    const { myTask } = ok(await f.get(`/requests/${instanceId}`, 'mahmood'));
    const decide = (body) => f.send('post', `/tasks/${myTask.taskId}/decision`, body, 'mahmood');
    assert.equal(
      (await decide({ action: 'REJECT', rowVersion: 1 })).body.error.code,
      'COMMENT_REQUIRED',
    );
    const rejected = ok(await decide({ action: 'REJECT', comment: 'No budget', rowVersion: 1 }));
    assert.equal(rejected.status, 'REJECTED');
    assert.deepEqual(
      rejected.stages.map((s) => s.status),
      ['REJECTED', 'CANCELLED', 'SKIPPED'],
    );
    assert.equal(applied.at(-1).status, 'REJECTED');
    // The record may now be resubmitted as a new cycle (E1 rules).
    assert.equal(f.wf2.state().instances[0].status, 'REJECTED');
  });

  it('waits for every approver of an "everyone must approve" level', async () => {
    const levels = (n) => [
      {
        ...defaultLevel('both', 'Both managers'),
        mode: 'ALL',
        approvers: [
          { type: 'EMPLOYEE', employeeNumber: n.mahmood },
          { type: 'EMPLOYEE', employeeNumber: n.carol },
        ],
      },
      { ...defaultLevel('hr', 'HR'), approvers: [{ type: 'EMPLOYEE', employeeNumber: n.bader }] },
    ];
    const { f, ok, submit } = await setupLiveForm({ levels });
    const { instanceId } = await submit(3);
    const approve = async (as) => {
      const { myTask } = ok(await f.get(`/requests/${instanceId}`, as));
      return ok(
        await f.send(
          'post',
          `/tasks/${myTask.taskId}/decision`,
          { action: 'APPROVE', rowVersion: myTask.rowVersion },
          as,
        ),
      );
    };
    assert.deepEqual(
      (await approve('mahmood')).stages.map((s) => s.status),
      ['ACTIVE', 'PENDING'],
    );
    assert.deepEqual(
      (await approve('carol')).stages.map((s) => s.status),
      ['APPROVED', 'ACTIVE'],
    );
  });

  it('blocks decisions while information is requested, and when the form cannot apply the status', async () => {
    const { f, ok, submit, handler } = await setupLiveForm({
      levels: (n) => [
        {
          ...defaultLevel('only', 'Only level'),
          approvers: [{ type: 'EMPLOYEE', employeeNumber: n.mahmood }],
        },
      ],
    });
    const { instanceId } = await submit(4);
    const { myTask } = ok(await f.get(`/requests/${instanceId}`, 'mahmood'));
    f.wf2.state().rfis = [{ instanceId, status: 'OPEN' }];
    const decide = () =>
      f.send(
        'post',
        `/tasks/${myTask.taskId}/decision`,
        { action: 'APPROVE', rowVersion: 1 },
        'mahmood',
      );
    assert.equal((await decide()).body.error.code, 'WAITING_FOR_INFORMATION');
    f.wf2.state().rfis = [];
    handler.fail = true;
    const failed = await decide();
    assert.equal(failed.status, 409);
    assert.equal(failed.body.error.code, 'STATUS_NOT_APPLIED');
    const s = f.wf2.state();
    assert.equal(s.instances[0].status, 'IN_PROCESS', 'nothing saved');
    assert.equal(s.tasks[0].status, 'OPEN');
    assert.equal(s.exceptions.at(-1).errorCode, 'STATUS_NOT_APPLIED');
    handler.fail = false;
    assert.equal(
      ok(await decide()).status,
      'APPROVED',
      'the same decision succeeds once the form can apply it',
    );
  });

  it('lets the form refuse a decision before anything is saved', async () => {
    const calls = [];
    let refuse = true;
    const { f, ok, submit, applied } = await setupLiveForm({
      beforeDecision: async (connection, input) => {
        assert.ok(connection, 'runs on the decision transaction');
        calls.push(input);
        if (refuse) throw new AppError(409, 'CONSUMPTION_MISSING', 'Enter the actual quantities.');
      },
    });
    const { instanceId } = await submit(1);
    const { myTask } = ok(await f.get(`/requests/${instanceId}`, 'mahmood'));
    const decide = (body, taskId = myTask.taskId, as = 'mahmood') =>
      f.send('post', `/tasks/${taskId}/decision`, { rowVersion: 1, ...body }, as);

    // V2's own refusals come first; the form is not asked.
    assert.equal((await decide({ action: 'APPROVE', rowVersion: 9 })).status, 409);
    assert.equal((await decide({ action: 'REJECT' })).body.error.code, 'COMMENT_REQUIRED');
    assert.equal(calls.length, 0);

    const before = structuredClone(f.wf2.state());
    const refused = await decide({ action: 'APPROVE' });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error.code, 'CONSUMPTION_MISSING');
    assert.equal(refused.body.error.message, 'Enter the actual quantities.');
    assert.deepEqual(structuredClone(f.wf2.state()), before, 'nothing saved');
    assert.equal(applied.length, 1, 'only IN_PROCESS from the submission');

    refuse = false;
    ok(await decide({ action: 'APPROVE' }));
    const second = ok(await f.get(`/requests/${instanceId}`, 'bader')).myTask;
    ok(await decide({ action: 'REJECT', comment: 'No' }, second.taskId, 'bader'));
    const call = (stageNo, action, as) => ({
      recordKey: { ID: '1' },
      stageNo,
      action,
      actorUserId: f.users[as].userId,
    });
    assert.deepEqual(calls, [
      call(1, 'APPROVE', 'mahmood'),
      call(1, 'APPROVE', 'mahmood'),
      call(2, 'REJECT', 'bader'),
    ]);
  });

  it('accepts only a function as beforeDecision and addresses as approvedCopyTo', () => {
    const handler = { formCode: 'PR', canView: async () => true, applyStatus: async () => {} };
    assert.throws(
      () => createFormHandlerRegistry([{ ...handler, beforeDecision: true }]),
      /beforeDecision must be a function/,
    );
    for (const approvedCopyTo of ['ops@example.com', [null]])
      assert.throws(
        () => createFormHandlerRegistry([{ ...handler, approvedCopyTo }]),
        /approvedCopyTo must list addresses/,
      );
    assert.ok(createFormHandlerRegistry([handler]).has('PR'));
  });
});
