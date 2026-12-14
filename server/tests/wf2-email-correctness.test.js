/*
 * Workflow Manager V2 — e-mail correctness: a message that cannot be prepared never undoes the
 * step (it is recorded as a problem), failed e-mails come back on their own with backoff (never
 * for failures another attempt cannot fix), the reminder sweep always progresses past tasks that
 * stay due, and every return-for-correction round sends its own "returned" e-mail.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRecoveryService } from '../src/modules/workflow-manager-v2/runtime/recovery.service.js';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { setupLiveForm } from './helpers/wf2Live.js';

const MINUTE = 60000;
const EMAILS = {
  TASK_ASSIGNED: { to: ['TASK_ASSIGNEES'], subject: '{{request.reference}} waits for you' },
  RETURNED: { to: ['REQUESTER'], subject: '{{request.reference}} returned' },
};
const twoLevels = (n) => [
  { ...defaultLevel('l1', 'Direct supervisor'), actions: ['APPROVE', 'REJECT', 'RETURN'] },
  {
    ...defaultLevel('l2', 'HR'),
    approvers: [{ type: 'EMPLOYEE', employeeNumber: n.bader }],
    actions: ['APPROVE', 'REJECT', 'RETURN'],
  },
];

async function decide(f, ok, instanceId, as, action) {
  const { myTask } = ok(await f.get(`/requests/${instanceId}`, as));
  return ok(
    await f.send(
      'post',
      `/tasks/${myTask.taskId}/decision`,
      { action, rowVersion: myTask.rowVersion, comment: 'Please correct' },
      as,
    ),
  );
}

describe('V2 e-mail that cannot be prepared', () => {
  it('keeps the decision and records the problem for administrators', async () => {
    const { f, ok, submit } = await setupLiveForm({ levels: twoLevels, emails: EMAILS });
    const { instanceId } = await submit(1);
    const queuedBefore = f.wf2.state().outbox.length;

    // The next level's "task assigned" message fails while its recipient is looked up.
    f.wf2.failNext('userEmail', new TypeError('template data broken'));
    const decided = await decide(f, ok, instanceId, 'mahmood', 'APPROVE');

    assert.equal(decided.stages[0].status, 'APPROVED', 'the decision committed');
    assert.equal(decided.stages[1].status, 'ACTIVE', 'the next level started');
    assert.equal(f.wf2.state().outbox.length, queuedBefore, 'no message was queued');
    const [problem] = f.wf2.state().exceptions;
    assert.equal(problem.errorCode, 'EMAIL_NOT_PREPARED');
    assert.equal(problem.instanceId, instanceId);
    assert.equal(problem.eventCode, 'TASK_ASSIGNED');
    assert.doesNotMatch(problem.message, /template data broken/, 'no internal detail leaks');
  });
});

describe('V2 automatic e-mail retries', () => {
  it('retries a failed e-mail after its backoff, up to the attempt limit', async () => {
    const { f, ok, submit, submission, delivery } = await setupLiveForm({
      levels: twoLevels,
      emails: EMAILS,
    });
    const result = await submit(2);
    delivery.fail = true;
    await submission.sendQueued(result);
    const [row] = f.wf2.state().outbox;
    assert.equal(row.status, 'FAILED');
    assert.equal(row.attempts, 1);
    delivery.fail = false;
    const sweep = async () => ok(await f.send('post', '/outbox/send-pending', {}, 'recovery'));

    assert.deepEqual(await sweep(), { sent: 0, failed: 0 }, 'not before the first wait');
    row.lastAttemptAt = new Date(Date.now() - 6 * MINUTE).toISOString();
    assert.deepEqual(await sweep(), { sent: 1, failed: 0 }, 'retried after 5 minutes');
    assert.equal(row.status, 'SENT');
    assert.equal(row.attempts, 2);
  });

  it('never retries automatically after the last attempt or a permanent failure', async () => {
    const { f, ok, submit, submission, delivery } = await setupLiveForm({
      levels: twoLevels,
      emails: EMAILS,
    });
    delivery.fail = true;
    await submission.sendQueued(await submit(3));
    delivery.fail = false;
    const [row] = f.wf2.state().outbox;
    const longAgo = new Date(Date.now() - 24 * 60 * MINUTE).toISOString();
    const sweep = async () => ok(await f.send('post', '/outbox/send-pending', {}, 'recovery'));

    Object.assign(row, { attempts: 5, lastAttemptAt: longAgo });
    assert.deepEqual(await sweep(), { sent: 0, failed: 0 }, 'five attempts in all');
    Object.assign(row, { attempts: 1, lastError: 'RECIPIENT_NOT_PERMITTED' });
    assert.deepEqual(await sweep(), { sent: 0, failed: 0 }, 'a permanent failure');
    assert.equal(row.status, 'FAILED', 'an administrator can still retry it');
    assert.equal(delivery.sent.length, 0);
  });

  it('waits longer after each attempt', async () => {
    const { f, ok, submit, submission, delivery } = await setupLiveForm({
      levels: twoLevels,
      emails: EMAILS,
    });
    delivery.fail = true;
    await submission.sendQueued(await submit(4));
    const [row] = f.wf2.state().outbox;
    const sweep = async () => ok(await f.send('post', '/outbox/send-pending', {}, 'recovery'));

    // After the third attempt the wait is 60 minutes.
    Object.assign(row, {
      attempts: 3,
      lastAttemptAt: new Date(Date.now() - 30 * MINUTE).toISOString(),
    });
    assert.deepEqual(await sweep(), { sent: 0, failed: 0 });
    row.lastAttemptAt = new Date(Date.now() - 61 * MINUTE).toISOString();
    assert.deepEqual(await sweep(), { sent: 0, failed: 1 }, 'retried, and failed again');
    assert.equal(row.attempts, 4);
  });
});

describe('V2 reminder sweep progress', () => {
  it('walks every page of due tasks, past tasks that stay due', async () => {
    const due = ['1', '2', '3', '4', '5', '6', '7'];
    const pages = [];
    const handled = [];
    const repository = {
      async dueTasks(_c, { limit, afterTaskId }) {
        pages.push(afterTaskId);
        return due
          .filter((id) => afterTaskId === null || Number(id) > Number(afterTaskId))
          .slice(0, limit)
          .map((taskId) => ({ taskId, instanceId: 'i' }));
      },
      // Tasks 1–5 stay due (e.g. waiting for information); 6 and 7 are handled.
      async findTask(_c, taskId) {
        handled.push(taskId);
        if (Number(taskId) <= 5) throw new Error('still due');
        return null;
      },
      requeueStaleOutbox: async () => 0,
      pendingOutboxIds: async () => [],
      retryableOutboxIds: async () => [],
    };
    const recovery = createRecoveryService({
      repository,
      withConnection: async (_pool, work) => work({}),
      withTransaction: async (_pool, work) => work({}),
      logger: { info() {}, warn() {}, error() {} },
    });

    const summary = await recovery.runSla({ limit: 2 });
    assert.deepEqual(handled, due, 'every due task is reached');
    assert.deepEqual(pages, [null, '2', '4', '6']);
    assert.equal(summary.checked, 7);
    assert.equal(summary.problems, 5);
  });
});

describe('V2 "returned" e-mail per round', () => {
  it('sends the returned e-mail again when a resubmitted round is returned again', async () => {
    const { f, ok, submit, delivery } = await setupLiveForm({ levels: twoLevels, emails: EMAILS });
    const first = await submit(5);
    await decide(f, ok, first.instanceId, 'mahmood', 'RETURN');
    const second = await submit(5);
    assert.notEqual(second.instanceId, first.instanceId);
    await decide(f, ok, second.instanceId, 'mahmood', 'RETURN');

    const returned = f.wf2.state().outbox.filter((o) => o.eventCode === 'RETURNED');
    assert.equal(returned.length, 2, 'one per round');
    assert.equal(new Set(returned.map((o) => o.dedupeKey)).size, 2);
    assert.ok(delivery.sent.filter((m) => /returned$/.test(m.subject)).length >= 1);
  });
});
