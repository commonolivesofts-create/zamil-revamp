/*
 * Workflow Manager V2 — E5 e-mails, reminders and escalation, recovery: e-mails are queued in the
 * step's transaction with the request's real values and the pinned template, sent after commit,
 * one per recipient, never twice; a delivery failure never fails the step and is retried by an
 * administrator; reminders and escalations run on demand without duplicates and wait while
 * information is requested; runtime problems are resolved or dismissed.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createMailer, runtimeContext } from '../src/modules/workflow-manager-v2/runtime/mail.js';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { fakeDelivery, setupLiveForm } from './helpers/wf2Live.js';

const HOUR = 3600000;
const EMAILS = {
  TASK_ASSIGNED: {
    to: ['TASK_ASSIGNEES'],
    subject: '{{form.name}} {{request.reference}} waits for you',
    body: 'Dear {{task.assignee}}, {{level.name}} is yours. {{link.task}}',
  },
  APPROVED: {
    to: ['REQUESTER'],
    cc: ['PRIOR_APPROVERS'],
    subject: '{{form.name}} {{request.reference}} approved',
  },
  REMINDER: { to: ['TASK_ASSIGNEES'], subject: 'Reminder: {{form.name}} {{request.reference}}' },
  ESCALATED: {
    to: ['ESCALATION_TARGET'],
    subject: 'Escalated: {{form.name}} {{request.reference}}',
  },
  RFI_REQUESTED: {
    to: ['RFI_RECIPIENT'],
    subject: 'Question about {{request.reference}}',
    body: '{{rfi.question}}',
  },
};
const twoLevels = (n) => [
  {
    ...defaultLevel('l1', 'Direct supervisor'),
    sla: {
      dueHours: 72,
      reminderEveryHours: 24,
      escalateAfterHours: 48,
      escalateTo: { type: 'EMPLOYEE', employeeNumber: n.bader },
    },
  },
  { ...defaultLevel('l2', 'HR'), approvers: [{ type: 'EMPLOYEE', employeeNumber: n.bader }] },
];
const emailOf = (f, name) => `user.${f.users[name].employeeNumber}@example.com`;

describe('V2 workflow e-mails (E5)', () => {
  it('renders the context with the request’s real values', () => {
    const context = runtimeContext(
      {
        instanceId: '9',
        formName: 'Personnel Requisition',
        formCode: 'PR',
        reference: '105637',
        status: 'IN_PROCESS',
        submittedAt: '2026-11-26T08:00:00.000Z',
        detailRoute: '/hr/requisitions/:id',
        recordKey: { ID: '105637' },
        snapshot: {
          requester: { fullName: 'Zaid', employeeNumber: '2172' },
          values: { requester: '2172' },
          lines: [],
        },
      },
      { levelName: 'HR', comment: 'OK' },
      'https://zamil.example/',
    );
    assert.equal(context.values['request.reference'], '105637');
    assert.equal(context.values['requester.name'], 'Zaid');
    assert.equal(context.values['request.submittedAt'], '2026-11-26 08:00 UTC');
    assert.equal(context.links.task, 'https://zamil.example/workflow-manager-v2/requests/9');
    assert.equal(context.links.form, 'https://zamil.example/hr/requisitions/105637');
    assert.equal(context.fields.requester, '2172');
  });

  it('displays historical business-unit labels as their renamed Fusion BU names', () => {
    const context = runtimeContext(
      {
        snapshot: { values: { division: 'FPP BU', businessUnit: 'IPP' }, lines: [] },
      },
      {},
      '',
    );
    assert.equal(context.fields.division, 'PKG BU');
    assert.equal(context.fields.businessUnit, 'AAP BU');
    assert.equal(context.values['request.businessUnit'], 'PKG BU');
  });

  it('sends in the background without delaying the step (slow mail server)', async () => {
    const rows = new Map([['1', { outboxId: '1', status: 'PENDING', rowVersion: 1, to: ['a@x'] }]]);
    let release;
    const delivered = [];
    const mailer = (background) =>
      createMailer({
        repository: {
          findOutbox: async (_c, id) => rows.get(id),
          claimOutbox: async (_c, id) => Object.assign(rows.get(id), { status: 'SENDING' }),
          markOutbox: async (_c, id, { status }) => Object.assign(rows.get(id), { status }),
        },
        delivery: {
          deliverWorkflowMessage: (message) =>
            new Promise((resolve) => {
              release = () => resolve(delivered.push(message));
            }),
        },
        withTransaction: (_pool, work) => work({}),
        logger: { error() {}, warn() {} },
        background,
      });
    assert.equal(await mailer(true).send(['1']), null, 'the step returns before the mail server');
    assert.equal(delivered.length, 0);
    while (!release) await new Promise((resolve) => setImmediate(resolve)); // reaches the server
    release();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(delivered.length, 1, 'the e-mail still goes out');
    assert.equal(rows.get('1').status, 'SENT');
    assert.deepEqual(await mailer(false).send([]), { sent: 0, failed: 0 });
  });

  it('copies only the final approval to the mailboxes the form names', async () => {
    const rejected = { to: ['REQUESTER'], subject: 'Rejected' };
    const { f, ok, submit, delivery } = await setupLiveForm({
      levels: twoLevels,
      emails: { ...EMAILS, REJECTED: rejected },
      approvedCopyTo: ['ops@example.com'],
    });
    const decide = async (instanceId, as, action) => {
      const { myTask } = ok(await f.get(`/requests/${instanceId}`, as));
      const body = { action, comment: 'Test', rowVersion: 1 };
      delivery.sent.length = 0;
      ok(await f.send('post', `/tasks/${myTask.taskId}/decision`, body, as));
      return delivery.sent.map((mail) => mail.to).sort();
    };
    const first = await submit(1);
    assert.ok(!(await decide(first.instanceId, 'mahmood', 'APPROVE')).includes('ops@example.com'));
    assert.deepEqual(
      await decide(first.instanceId, 'bader', 'APPROVE'),
      ['ops@example.com', emailOf(f, 'zaid'), emailOf(f, 'mahmood'), emailOf(f, 'bader')].sort(),
    );
    const second = await submit(2);
    assert.deepEqual(await decide(second.instanceId, 'mahmood', 'REJECT'), [emailOf(f, 'zaid')]);
  });

  it('queues with the step, sends after commit, one per recipient, never twice', async () => {
    const { f, ok, submit, submission, delivery } = await setupLiveForm({
      levels: twoLevels,
      emails: EMAILS,
    });
    const result = await submit(1);
    assert.equal(result.queuedEmails.length, 1);
    assert.equal(delivery.sent.length, 0, 'nothing is sent before the form commits');
    const [queued] = f.wf2.state().outbox;
    assert.equal(queued.subject, 'Personnel Requisition 1 waits for you');
    assert.match(queued.text, /Dear Manager User, Direct supervisor is yours\./);
    assert.deepEqual(queued.to, [emailOf(f, 'mahmood')]);
    assert.deepEqual(await submission.sendQueued(result), { sent: 1, failed: 0 });
    assert.deepEqual(await submission.sendQueued(result), { sent: 0, failed: 0 }, 'already sent');
    assert.equal(delivery.sent.length, 1);

    const { myTask } = ok(await f.get(`/requests/${result.instanceId}`, 'mahmood'));
    ok(
      await f.send(
        'post',
        `/tasks/${myTask.taskId}/decision`,
        { action: 'APPROVE', rowVersion: 1 },
        'mahmood',
      ),
    );
    assert.deepEqual(
      delivery.sent.at(-1).to,
      emailOf(f, 'bader'),
      'level 2 assignment sent right after the decision',
    );
    const bader = ok(await f.get(`/requests/${result.instanceId}`, 'bader'));
    ok(
      await f.send(
        'post',
        `/tasks/${bader.myTask.taskId}/decision`,
        { action: 'APPROVE', rowVersion: 1 },
        'bader',
      ),
    );
    const approved = delivery.sent
      .filter((m) => m.subject === 'Personnel Requisition 1 approved')
      .map((m) => m.to)
      .sort();
    assert.deepEqual(
      approved,
      [emailOf(f, 'bader'), emailOf(f, 'mahmood'), emailOf(f, 'zaid')].sort(),
    );
    assert.ok(f.wf2.state().outbox.every((o) => o.status === 'SENT'));
  });

  it('never fails a step because mail is down; an administrator retries or cancels', async () => {
    const { f, ok, submit, submission, delivery } = await setupLiveForm({
      levels: twoLevels,
      emails: EMAILS,
    });
    const result = await submit(2);
    delivery.fail = true;
    assert.deepEqual(await submission.sendQueued(result), { sent: 0, failed: 1 });
    const { myTask } = ok(await f.get(`/requests/${result.instanceId}`, 'mahmood'));
    const decided = ok(
      await f.send(
        'post',
        `/tasks/${myTask.taskId}/decision`,
        { action: 'APPROVE', rowVersion: 1 },
        'mahmood',
      ),
    );
    assert.equal(decided.stages[1].status, 'ACTIVE', 'the decision stands');
    const failed = ok(await f.get('/outbox?status=FAILED', 'recovery'));
    assert.equal(failed.length, 2);
    assert.equal(failed[0].lastError, 'DELIVERY_FAILED');
    assert.equal(ok(await f.get('/outbox/summary', 'recovery')).FAILED, 2);
    delivery.fail = false;
    const retried = ok(await f.send('post', `/outbox/${failed[0].outboxId}/retry`, {}, 'recovery'));
    assert.equal(retried.status, 'SENT');
    assert.equal(retried.attempts, 2);
    assert.equal(
      (await f.send('post', `/outbox/${failed[0].outboxId}/retry`, {}, 'recovery')).body.error.code,
      'EMAIL_NOT_RETRYABLE',
    );
    const cancelled = ok(
      await f.send(
        'post',
        `/outbox/${failed[1].outboxId}/cancel`,
        { rowVersion: failed[1].rowVersion },
        'recovery',
      ),
    );
    assert.equal(cancelled.status, 'CANCELLED');
    assert.equal((await f.get('/outbox', 'viewer')).status, 403);
  });

  it('sends waiting e-mails on demand', async () => {
    const { f, ok, submit } = await setupLiveForm({ levels: twoLevels, emails: EMAILS });
    await submit(3); // queued but the "form" never called sendQueued
    assert.deepEqual(ok(await f.send('post', '/outbox/send-pending', {}, 'recovery')), {
      sent: 1,
      failed: 0,
    });
  });
});

describe('V2 e-mail sending is claimed once (outbox SENDING)', () => {
  // A mail server that holds every message until released, to overlap two senders.
  const heldDelivery = () => {
    const delivery = fakeDelivery();
    const waiting = [];
    const deliver = delivery.deliverWorkflowMessage;
    delivery.deliverWorkflowMessage = (message) =>
      new Promise((resolve, reject) => {
        waiting.push(() => deliver(message).then(resolve, reject));
      });
    delivery.releaseAll = async () => {
      while (waiting.length) await waiting.shift()();
    };
    delivery.waiting = waiting;
    return delivery;
  };
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  it('two senders overlapping on the same e-mail deliver it once', async () => {
    const delivery = heldDelivery();
    const { f, ok, submit } = await setupLiveForm({ levels: twoLevels, emails: EMAILS, delivery });
    await submit(1); // queued; the "form" did not send it
    const [row] = f.wf2.state().outbox;

    // .then() starts the request now (a supertest request is only sent once awaited).
    const first = f.send('post', '/outbox/send-pending', {}, 'recovery').then((r) => r);
    for (let i = 0; i < 500 && !delivery.waiting.length; i += 1) await settle();
    assert.equal(delivery.waiting.length, 1, 'the first sender is at the mail server');
    assert.equal(f.wf2.state().outbox[0].status, 'SENDING');

    // Meanwhile a second sweep and an administrator's retry find nothing to send.
    assert.deepEqual(ok(await f.send('post', '/outbox/send-pending', {}, 'recovery')), {
      sent: 0,
      failed: 0,
    });
    const retry = await f.send('post', `/outbox/${row.outboxId}/retry`, {}, 'recovery');
    assert.equal(retry.status, 409);
    assert.equal(retry.body.error.code, 'EMAIL_NOT_RETRYABLE');
    assert.equal(retry.body.error.message, 'This e-mail is being sent right now.');

    await delivery.releaseAll();
    assert.deepEqual(ok(await first), { sent: 1, failed: 0 });
    assert.equal(delivery.sent.length, 1, 'delivered exactly once');
    assert.equal(f.wf2.state().outbox[0].status, 'SENT');
  });

  it('queues an e-mail again only when its sending attempt was cut off long ago', async () => {
    const { f, ok, submit, delivery } = await setupLiveForm({ levels: twoLevels, emails: EMAILS });
    await submit(2);
    const [row] = f.wf2.state().outbox;

    // An attempt that started a minute ago is still in progress: left alone.
    Object.assign(row, {
      status: 'SENDING',
      lastAttemptAt: new Date(Date.now() - 60000).toISOString(),
    });
    assert.deepEqual(ok(await f.send('post', '/outbox/send-pending', {}, 'recovery')), {
      sent: 0,
      failed: 0,
    });
    assert.equal(row.status, 'SENDING');
    assert.equal(delivery.sent.length, 0);

    // One that started 11 minutes ago was cut off (the process stopped mid-send): sent once more.
    row.lastAttemptAt = new Date(Date.now() - 11 * 60000).toISOString();
    assert.deepEqual(ok(await f.send('post', '/outbox/send-pending', {}, 'recovery')), {
      sent: 1,
      failed: 0,
    });
    assert.equal(row.status, 'SENT');
    assert.equal(delivery.sent.length, 1);
  });
});

describe('V2 reminders and escalation (E5)', () => {
  it('reminds and escalates once when due, and waits while information is requested', async () => {
    const { f, ok, submit, delivery } = await setupLiveForm({ levels: twoLevels, emails: EMAILS });
    const { instanceId } = await submit(4);
    const task = f.wf2.state().tasks[0];
    assert.ok(Date.parse(task.nextReminderAt) > Date.now(), 'first reminder after 24 h');
    const run = async () => ok(await f.send('post', '/recovery/run-sla', {}, 'recovery'));
    // Nothing is due yet.
    assert.equal((await run()).checked, 0);

    // Information requested: the task waits.
    task.nextReminderAt = new Date(Date.now() - HOUR).toISOString();
    task.escalateAt = new Date(Date.now() - HOUR).toISOString();
    f.wf2.state().rfis = [{ instanceId, status: 'OPEN' }];
    const waiting = await run();
    assert.equal(waiting.waitingForInformation, 1);
    assert.equal(waiting.reminders, 0);
    f.wf2.state().rfis = [];

    const summary = await run();
    assert.equal(summary.reminders, 1);
    assert.equal(summary.escalations, 1);
    assert.ok(summary.emailsSent >= 2);
    assert.ok(
      delivery.sent.some(
        (m) => m.subject === 'Reminder: Personnel Requisition 4' && m.to === emailOf(f, 'mahmood'),
      ),
    );
    assert.ok(
      delivery.sent.some(
        (m) => m.subject === 'Escalated: Personnel Requisition 4' && m.to === emailOf(f, 'bader'),
      ),
    );
    const after = f.wf2.state().tasks[0];
    assert.ok(Date.parse(after.nextReminderAt) > Date.now() + 23 * HOUR, 'next reminder in 24 h');
    assert.ok(after.escalatedAt);
    assert.equal(
      after.holderUserId,
      f.users.mahmood.userId,
      'escalation never moves or approves the task',
    );
    const again = await run();
    assert.equal(again.reminders + again.escalations, 0, 'nothing twice');
    const codes = f.wf2.state().actions.map((a) => a.actionCode);
    assert.ok(codes.includes('TASK_REMINDED') && codes.includes('TASK_ESCALATED'));
  });
});

describe('V2 runtime problem recovery (E5)', () => {
  it('resolves or dismisses a problem once, with a note', async () => {
    const { f, ok, form } = await setupLiveForm();
    f.wf2.state().exceptions.push({
      exceptionId: '9001',
      formId: form.formId,
      errorCode: 'NO_ROUTE',
      message: 'No route',
      status: 'OPEN',
      createdAt: new Date().toISOString(),
      rowVersion: 1,
    });
    const closed = ok(
      await f.send(
        'post',
        '/exceptions/9001/close',
        { status: 'RESOLVED', note: 'Default route added', rowVersion: 1 },
        'recovery',
      ),
    );
    assert.equal(closed.status, 'RESOLVED');
    assert.equal(
      (
        await f.send(
          'post',
          '/exceptions/9001/close',
          { status: 'DISMISSED', rowVersion: 1 },
          'recovery',
        )
      ).body.error.code,
      'PROBLEM_CHANGED',
    );
    const resolved = ok(await f.get('/exceptions?status=RESOLVED', 'recovery'));
    assert.equal(resolved[0].resolutionNote, 'Default route added');
  });

  it('delivers standardized Global emails on existing live forms immediately after apply-global', async () => {
    const { f, ok, submit, delivery } = await setupLiveForm({ levels: twoLevels, emails: {} });
    const res = ok(
      await f.send('post', '/templates/global-standard', {
        resetOverrides: true,
        overwriteCustom: true,
      }),
    );
    assert.equal(res.appliedEvents, 12);
    const out = await submit(5);
    await delivery;
    assert.ok(out.queuedEmails.length >= 1, 'global emails queued on live workflow');
    const subjects = f.wf2.state().outbox.map((row) => row.subject);
    assert.ok(
      subjects.some((s) => s.includes('Approval Required: Personnel Requisition (5)')),
      `expected global TASK_ASSIGNED subject, got ${JSON.stringify(subjects)}`,
    );
  });
});
