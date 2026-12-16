/*
 * Workflow Manager V2 — E4 requests for information and FYI: the holder asks one person (the
 * requester by default), the request pauses, only that person answers and only once, the asker
 * decides afterwards; withdrawal by the asker or an administrator; the two new worklist tabs;
 * FYI read marks; people asked can open the request.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  rfiAnswerRefusal,
  rfiCancelRefusal,
  rfiRefusal,
} from '../src/modules/workflow-manager-v2/runtime/decisionModel.js';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { setupLiveForm } from './helpers/wf2Live.js';

const levels = (n) => [
  { ...defaultLevel('l1', 'Direct supervisor'), fyi: [{ type: 'REQUESTER' }] },
  { ...defaultLevel('l2', 'HR'), approvers: [{ type: 'EMPLOYEE', employeeNumber: n.bader }] },
];

describe('V2 request-for-information rules', () => {
  const task = {
    status: 'OPEN',
    holderUserId: '7',
    rowVersion: 1,
    allowedActions: ['APPROVE', 'RFI'],
  };
  const base = {
    task,
    instance: { status: 'IN_PROCESS' },
    actorUserId: '7',
    design: { actions: ['APPROVE', 'RFI'] },
    toUserId: '3',
    question: 'Budget line?',
    rowVersion: 1,
  };
  it('checks asking, answering and withdrawing', () => {
    assert.equal(rfiRefusal(base), null);
    assert.equal(rfiRefusal({ ...base, openRfi: true }).code, 'RFI_ALREADY_OPEN');
    assert.equal(rfiRefusal({ ...base, toUserId: '7' }).code, 'ASK_SOMEONE_ELSE');
    assert.equal(rfiRefusal({ ...base, question: ' ' }).code, 'QUESTION_REQUIRED');
    assert.equal(
      rfiRefusal({ ...base, design: { actions: ['APPROVE'] } }).code,
      'ACTION_NOT_ALLOWED',
    );
    assert.equal(rfiRefusal({ ...base, actorUserId: '8' }).code, 'NOT_YOUR_TASK');
    const rfi = { status: 'OPEN', askedToUserId: '3', askedByUserId: '7', rowVersion: 1 };
    assert.equal(
      rfiAnswerRefusal({ rfi, actorUserId: '3', answer: 'Line 4410', rowVersion: 1 }),
      null,
    );
    assert.equal(rfiAnswerRefusal({ rfi, actorUserId: '7', answer: 'x' }).code, 'NOT_ASKED');
    assert.equal(
      rfiAnswerRefusal({ rfi: { ...rfi, status: 'ANSWERED' }, actorUserId: '3', answer: 'x' }).code,
      'RFI_CLOSED',
    );
    assert.equal(rfiAnswerRefusal({ rfi, actorUserId: '3', answer: '' }).code, 'ANSWER_REQUIRED');
    assert.equal(rfiCancelRefusal({ rfi, actorUserId: '7' }), null);
    assert.equal(rfiCancelRefusal({ rfi, actorUserId: '3' }).code, 'NOT_ASKER');
    assert.equal(rfiCancelRefusal({ rfi, actorUserId: '9', asAdmin: true }), null);
  });
});

describe('V2 requests for information and FYI (E4)', () => {
  it('pauses the request until the person asked answers once, then the asker decides', async () => {
    const { f, ok, submit } = await setupLiveForm({ levels });
    const { instanceId } = await submit(1);
    let mine = ok(await f.get(`/requests/${instanceId}`, 'mahmood'));
    assert.equal(mine.myTask.canRequestInfo, true);
    const ask = (body, as = 'mahmood') =>
      f.send('post', `/tasks/${mine.myTask.taskId}/rfi`, { rowVersion: 1, ...body }, as);
    assert.equal((await ask({ question: 'Which budget line?' }, 'bader')).status, 403);
    assert.equal((await ask({ question: ' ' })).status, 400);
    const asked = ok(await ask({ question: 'Which budget line?' }), 201);
    assert.equal(asked.openRfi.canWithdraw, true);
    assert.equal(asked.myTask.waitingForInformation, true);
    assert.equal(asked.myTask.canRequestInfo, false);
    assert.equal(asked.rfis[0].askedToUserId, f.users.zaid.userId, 'the requester by default');
    assert.equal((await ask({ question: 'Again?' })).body.error.code, 'RFI_ALREADY_OPEN');
    assert.equal(
      (
        await f.send(
          'post',
          `/tasks/${mine.myTask.taskId}/decision`,
          { action: 'APPROVE', rowVersion: 1 },
          'mahmood',
        )
      ).body.error.code,
      'WAITING_FOR_INFORMATION',
    );
    assert.equal(
      ok(await f.get('/worklist?tab=INFO_REQUESTED', 'zaid'))[0].question,
      'Which budget line?',
    );
    assert.equal(
      ok(await f.get('/worklist?tab=WAITING_INFO', 'mahmood'))[0].askedToName,
      'Requester User',
    );

    const forZaid = ok(await f.get(`/requests/${instanceId}`, 'zaid'));
    assert.equal(forZaid.openRfi.canAnswer, true);
    const answer = (body, as = 'zaid') =>
      f.send(
        'post',
        `/rfis/${forZaid.openRfi.rfiId}/answer`,
        { rowVersion: forZaid.openRfi.rowVersion, ...body },
        as,
      );
    assert.equal(
      (await answer({ answer: 'Line 4410' }, 'mahmood')).status,
      403,
      'only the person asked answers',
    );
    const answered = ok(await answer({ answer: 'Line 4410' }));
    assert.equal(answered.openRfi, null);
    assert.equal(answered.rfis[0].answer, 'Line 4410');
    assert.equal(
      (await answer({ answer: 'Again' })).body.error.code,
      'RFI_CLOSED',
      'answered exactly once',
    );
    assert.equal(ok(await f.get('/worklist?tab=INFO_REQUESTED', 'zaid')).length, 0);

    mine = ok(await f.get(`/requests/${instanceId}`, 'mahmood'));
    assert.equal(mine.myTask.waitingForInformation, false);
    const done = ok(
      await f.send(
        'post',
        `/tasks/${mine.myTask.taskId}/decision`,
        { action: 'APPROVE', rowVersion: mine.myTask.rowVersion },
        'mahmood',
      ),
    );
    assert.equal(done.stages[1].status, 'ACTIVE');
    assert.deepEqual(
      done.actions
        .filter((a) => a.actionCode.startsWith('RFI_'))
        .map((a) => [a.actionCode, a.comment]),
      [
        ['RFI_REQUESTED', 'Which budget line?'],
        ['RFI_ANSWERED', 'Line 4410'],
      ],
    );
  });

  it('lets the asker or an administrator withdraw, and lets someone other than the requester be asked', async () => {
    const { f, ok, submit } = await setupLiveForm({ levels });
    const { instanceId } = await submit(2);
    const { myTask } = ok(await f.get(`/requests/${instanceId}`, 'mahmood'));
    ok(
      await f.send(
        'post',
        `/tasks/${myTask.taskId}/rfi`,
        { toUserId: f.users.carol.userId, question: 'Do you agree?', rowVersion: 1 },
        'mahmood',
      ),
      201,
    );
    const forCarol = ok(await f.get(`/requests/${instanceId}`, 'carol'));
    assert.equal(forCarol.openRfi.canAnswer, true, 'the person asked may open the request');
    const { rfiId, rowVersion } = forCarol.openRfi;
    assert.equal(
      (await f.send('post', `/rfis/${rfiId}/withdraw`, { rowVersion }, 'carol')).status,
      403,
    );
    const withdrawn = ok(
      await f.send(
        'post',
        `/rfis/${rfiId}/withdraw`,
        { rowVersion, comment: 'Carol is away' },
        'recovery',
      ),
    );
    assert.equal(withdrawn.openRfi, null);
    assert.equal(withdrawn.rfis[0].status, 'CANCELLED');
    assert.ok(
      withdrawn.actions.some(
        (a) => a.actionCode === 'RFI_WITHDRAWN' && a.comment === 'Carol is away',
      ),
    );
    ok(
      await f.send(
        'post',
        `/tasks/${myTask.taskId}/rfi`,
        { question: 'Second question', rowVersion: 1 },
        'mahmood',
      ),
      201,
    );
  });

  it('marks FYI items as read', async () => {
    const { f, ok, submit } = await setupLiveForm({ levels });
    const { instanceId } = await submit(3);
    const before = ok(await f.get(`/requests/${instanceId}`, 'zaid'));
    assert.equal(before.unreadFyiIds.length, 1);
    assert.equal(ok(await f.get('/worklist?tab=FYI', 'zaid'))[0].readAt, null);
    const after = ok(await f.send('post', `/requests/${instanceId}/fyi-read`, {}, 'zaid'));
    assert.deepEqual(after.unreadFyiIds, []);
    assert.ok(ok(await f.get('/worklist?tab=FYI', 'zaid'))[0].readAt);
    assert.equal(
      (await f.send('post', `/requests/${instanceId}/fyi-read`, {}, 'carol')).status,
      404,
    );
  });
});
