/*
 * Workflow Manager V2 — E7 acceptance checks that close the remaining rows of the acceptance
 * matrix (docs/workflow-manager-v2/04-ACCEPTANCE-AND-DELIVERY.md; trace in
 * docs/workflow-manager-v2/uat/ACCEPTANCE-TRACE.md). The other rows are proven by the slice tests
 * named in the trace.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { setupLiveForm } from './helpers/wf2Live.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const filesUnder = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full) : [full];
  });

describe('ISO-01 — V2 is isolated from Workflow Manager V1', () => {
  it('never imports V1 code and never names V1 tables (server and client)', () => {
    const sources = [
      ...filesUnder(path.join(here, '../src/modules/workflow-manager-v2')),
      ...filesUnder(path.join(here, '../../client/src/features/workflow-manager-v2')),
    ].filter((f) => /\.(js|jsx)$/.test(f));
    assert.ok(sources.length > 40);
    for (const file of sources) {
      const text = readFileSync(file, 'utf8');
      assert.doesNotMatch(
        text,
        // Only real imports count (comments may name V1 to explain the separation).
        /(?:from|import\()\s*['"][^'"]*\bworkflow-manager\//,
        `${file} imports V1`,
      );
      // V1 tables are XX_ZRV_WF_* (V2 tables are XX_ZRV_WF2_*).
      assert.doesNotMatch(text, /xx_zrv_wf_(?!\*)[a-z]/i, `${file} names a V1 table`);
    }
  });
});

// Two parallel approvers (any one decides), then HR.
const parallel = (n) => [
  {
    ...defaultLevel('l1', 'Managers'),
    mode: 'ANY',
    approvers: [
      { type: 'EMPLOYEE', employeeNumber: n.mahmood },
      { type: 'EMPLOYEE', employeeNumber: n.carol },
    ],
    fyi: [{ type: 'REQUESTER' }],
    actions: ['APPROVE', 'REJECT', 'RFI'],
  },
  { ...defaultLevel('l2', 'HR'), approvers: [{ type: 'EMPLOYEE', employeeNumber: n.bader }] },
];

describe('RUN-03 — parallel decisions race', () => {
  it('completes the level once when two approvers decide at the same moment', async () => {
    const { f, ok, submit } = await setupLiveForm({ levels: parallel });
    const { instanceId } = await submit(1);
    const tasks = Object.fromEntries(
      await Promise.all(
        ['mahmood', 'carol'].map(async (as) => [
          as,
          ok(await f.get(`/requests/${instanceId}`, as)).myTask,
        ]),
      ),
    );
    const [first, second] = await Promise.all(
      ['mahmood', 'carol'].map((as) =>
        f.send(
          'post',
          `/tasks/${tasks[as].taskId}/decision`,
          { action: 'APPROVE', rowVersion: tasks[as].rowVersion },
          as,
        ),
      ),
    );
    const statuses = [first.status, second.status].sort();
    assert.deepEqual(statuses, [200, 409], 'exactly one decision wins');
    const loser = first.status === 409 ? first : second;
    assert.equal(loser.body.error.code, 'TASK_CLOSED');
    const s = f.wf2.state();
    assert.equal(s.stages.filter((x) => x.status === 'APPROVED').length, 1, 'level approved once');
    assert.equal(s.tasks.filter((x) => x.status === 'OPEN').length, 1, 'only the HR task is open');
    assert.equal(s.actions.filter((a) => a.actionCode === 'STAGE_APPROVED').length, 1);
  });
});

const EMAILS = {
  FYI: { to: ['FYI_RECIPIENTS'], subject: 'For your information: {{request.reference}}' },
  RFI_REQUESTED: {
    to: ['RFI_RECIPIENT'],
    subject: 'Question about {{request.reference}}',
    body: '{{rfi.question}}',
  },
  RFI_ANSWERED: {
    to: ['RFI_REQUESTER'],
    subject: 'Answer about {{request.reference}}',
    body: '{{rfi.answer}}',
  },
  CANCELLED: {
    to: ['TASK_ASSIGNEES'],
    subject: 'Cancelled: {{request.reference}}',
    body: '{{action.comment}}',
  },
};

describe('RUN-06 / RUN-08 / RUN-10 — question, answer and FYI notices', () => {
  it('mails the FYI recipients of the activated level, the person asked and the asker', async () => {
    const { f, ok, submit, submission, delivery } = await setupLiveForm({
      levels: parallel,
      emails: EMAILS,
    });
    const result = await submit(2);
    await submission.sendQueued(result);
    const to = (subject) => delivery.sent.filter((m) => m.subject === subject).map((m) => m.to);
    assert.deepEqual(to('For your information: 2'), [
      `user.${f.users.zaid.employeeNumber}@example.com`,
    ]);
    const { myTask } = ok(await f.get(`/requests/${result.instanceId}`, 'mahmood'));
    ok(
      await f.send(
        'post',
        `/tasks/${myTask.taskId}/rfi`,
        { question: 'Which budget line?', rowVersion: 1 },
        'mahmood',
      ),
      201,
    );
    assert.deepEqual(to('Question about 2'), [`user.${f.users.zaid.employeeNumber}@example.com`]);
    assert.equal(delivery.sent.at(-1).text.split('\n')[0], 'Which budget line?');
    const { openRfi } = ok(await f.get(`/requests/${result.instanceId}`, 'zaid'));
    ok(
      await f.send(
        'post',
        `/rfis/${openRfi.rfiId}/answer`,
        { answer: 'Line 4410', rowVersion: openRfi.rowVersion },
        'zaid',
      ),
    );
    assert.deepEqual(to('Answer about 2'), [`user.${f.users.mahmood.employeeNumber}@example.com`]);
  });
});

describe('RUN-09 / SEC-03 — open question when cancelling; FYI and asked people cannot approve', () => {
  it('ends the open question with the request and refuses approval by FYI or asked people', async () => {
    const { f, ok, submit, delivery } = await setupLiveForm({ levels: parallel, emails: EMAILS });
    const { instanceId } = await submit(3);
    const mahmood = ok(await f.get(`/requests/${instanceId}`, 'mahmood')).myTask;
    ok(
      await f.send(
        'post',
        `/tasks/${mahmood.taskId}/rfi`,
        { toUserId: f.users.bader.userId, question: 'OK for HR?', rowVersion: 1 },
        'mahmood',
      ),
      201,
    );
    // Zaid is an FYI recipient, Supervisor is the person asked: neither holds the task.
    for (const as of ['zaid', 'bader']) {
      const attempt = await f.send(
        'post',
        `/tasks/${mahmood.taskId}/decision`,
        { action: 'APPROVE', rowVersion: 1 },
        as,
      );
      assert.equal(attempt.status, 403, `${as} cannot approve`);
      assert.equal(ok(await f.get(`/requests/${instanceId}`, as)).myTask, null);
    }
    const { rowVersion } = ok(await f.get(`/requests/${instanceId}`, 'zaid'));
    const cancelled = ok(
      await f.send(
        'post',
        `/requests/${instanceId}/cancel`,
        { comment: 'Duplicate request', rowVersion },
        'zaid',
      ),
    );
    assert.equal(cancelled.openRfi, null);
    assert.equal(cancelled.rfis[0].status, 'CANCELLED', 'no orphan question');
    const cancelMails = delivery.sent
      .filter((m) => m.subject === 'Cancelled: 3')
      .map((m) => m.to)
      .sort();
    assert.deepEqual(
      cancelMails,
      [
        `user.${f.users.carol.employeeNumber}@example.com`,
        `user.${f.users.mahmood.employeeNumber}@example.com`,
      ].sort(),
      'the holders who lost their tasks are told',
    );
  });
});

describe('SEC-02 / SEC-04 — the form decides who opens its record', () => {
  it('offers the link to the record only to people the form allows', async () => {
    const { f, ok, submit, handler } = await setupLiveForm({ levels: parallel });
    const { instanceId } = await submit(4);
    assert.equal(
      ok(await f.get(`/requests/${instanceId}`, 'mahmood')).recordLink,
      '/hr/requisitions/4',
    );
    handler.hiddenFrom = [f.users.mahmood.userId];
    const hidden = ok(await f.get(`/requests/${instanceId}`, 'mahmood'));
    assert.equal(hidden.recordLink, null);
    assert.ok(hidden.myTask, 'the approver still decides from the request page');
  });
});
