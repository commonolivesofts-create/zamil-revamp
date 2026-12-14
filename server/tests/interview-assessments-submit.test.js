/*
 * Interview Assessment → Workflow Manager V2 submission (generic connection, form
 * INTERVIEW_ASSESSMENTS): only Incomplete or Rejected assessments, only when the form is live,
 * RESUBMIT after a rejection, e-mails sent after the transaction; the header is locked and must be
 * in the actor's §7.4 scope (its creator or an HR user).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  INTERVIEW_FORM_CODE,
  createInterviewAssessmentService,
} from '../src/modules/hr/recruitment/interview-assessment/interviewAssessment.service.js';

function setup({ status = 'Incomplete', live = true, createdBy = '1001', hrUserIds = [] } = {}) {
  const calls = { submit: [], sent: [], locks: [] };
  const repository = {
    findHeaderStatus: async (_c, headerId, options = {}) => {
      calls.locks.push(Boolean(options.forUpdate));
      return headerId === '7' ? { headerId: 7, status, createdBy } : null;
    },
    isHrUser: async (_c, userId) => hrUserIds.includes(userId),
  };
  const workflowRuntime = {
    isLive: async (_c, formCode) => formCode === INTERVIEW_FORM_CODE && live,
    submit: async (_c, args) => {
      calls.submit.push(args);
      return { cycleNo: 1, queuedEmails: [5] };
    },
    sendQueued: async (result) => calls.sent.push(result.queuedEmails),
  };
  const run = (work) => work({});
  const service = createInterviewAssessmentService({
    repository,
    withConnection: async (_p, work) => run(work),
    withTransaction: async (_p, work) => run(work),
    workflowRuntime,
  });
  return { service, calls };
}
const actor = { userId: 11, employeeNumber: '1001' };

describe('interview assessment submit for approval (Workflow Manager V2)', () => {
  it('submits an Incomplete assessment and sends its e-mails', async () => {
    const { service, calls } = setup();
    const result = await service.submit(actor, '7');
    assert.equal(result.status, 'Inprocess');
    assert.equal(result.eventCode, 'SUBMIT');
    assert.deepEqual(calls.submit, [
      {
        formCode: 'INTERVIEW_ASSESSMENTS',
        eventCode: 'SUBMIT',
        recordKey: { HEADER_ID: '7' },
        actorUserId: 11,
      },
    ]);
    assert.deepEqual(calls.sent, [[5]]);
    assert.deepEqual(calls.locks, [true], 'the header row is locked before its status is checked');
  });

  it("refuses another user's assessment as not found, but lets HR submit it", async () => {
    const other = setup({ createdBy: '2002' });
    await assert.rejects(other.service.submit(actor, '7'), { code: 'RESOURCE_NOT_FOUND' });
    assert.equal(other.calls.submit.length, 0);
    const hr = setup({ createdBy: '2002', hrUserIds: [11] });
    assert.equal((await hr.service.submit(actor, '7')).eventCode, 'SUBMIT');
  });

  it('resubmits a Rejected assessment', async () => {
    const { service, calls } = setup({ status: 'Rejected' });
    assert.equal((await service.submit(actor, '7')).eventCode, 'RESUBMIT');
    assert.equal(calls.submit[0].eventCode, 'RESUBMIT');
  });

  it('refuses one already in approval or approved, a missing one, and a form not live', async () => {
    for (const status of ['Inprocess', 'Approved']) {
      await assert.rejects(setup({ status }).service.submit(actor, '7'), {
        code: 'CANNOT_SUBMIT_STATUS',
      });
    }
    await assert.rejects(setup().service.submit(actor, '8'), { code: 'RESOURCE_NOT_FOUND' });
    const off = setup({ live: false });
    await assert.rejects(off.service.submit(actor, '7'), { code: 'APPROVAL_NOT_LIVE' });
    assert.equal(off.calls.submit.length, 0);
  });
});
