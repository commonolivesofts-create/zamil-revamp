/*
 * Interview Assessment → Workflow Manager V2 submission (generic connection, form
 * INTERVIEW_ASSESSMENTS): only Incomplete or Rejected assessments, only when the form is live,
 * RESUBMIT after a rejection, e-mails sent after the transaction.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  INTERVIEW_FORM_CODE,
  createInterviewAssessmentService,
} from '../src/modules/hr/recruitment/interview-assessment/interviewAssessment.service.js';

function setup({ status = 'Incomplete', live = true } = {}) {
  const calls = { submit: [], sent: [] };
  const repository = {
    findHeaderStatus: async (_c, headerId) => (headerId === '7' ? { headerId: 7, status } : null),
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
