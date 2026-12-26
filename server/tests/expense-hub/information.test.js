// An approver's question to the claimant (OQ-06): the claim can be completed (receipt, texts)
// without starting its approval again, and only until the question is answered or withdrawn. An
// audit is decided on its own page.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { H } from './support/test-utils.js';
import { sampleReceipt } from './support/sample.js';
import { journey } from './support/workflow.js';

/** A submitted claim of 1011 without a receipt, and its approver's question. */
async function asked({ toUserId = null } = {}) {
  const j = await journey();
  const { service, actor } = j.approvals;
  const expenseId = await j.expense('1011', '500');
  const report = await j.submit('1011', await j.draft('1011', [expenseId]));
  const [task] = await j.approvals.holders(report.reportId);
  const ask = () =>
    service.askInfo(actor(task.holderUserId), task.taskId, {
      toUserId,
      question: 'Where is the receipt?',
      rowVersion: task.rowVersion,
    });
  await ask();
  const agent = await j.as('1011');
  const patch = async (over, status) => {
    const { body: line } = await agent.get(`/api/v1/expenses/${expenseId}`).expect(200);
    const send = {
      typeId: line.typeId,
      expenseDate: line.expenseDate,
      merchant: line.merchant,
      description: line.description,
      attendees: line.attendees,
      justification: line.justification,
      amount: line.amount,
      currency: line.currency,
      quantity: null,
      tripId: null,
      quickPayId: null,
      costCenter: null,
      taxInvoice: line.taxInvoice,
      receiptId: line.receipt?.receiptId ?? null,
      version: line.version,
      ...over,
    };
    return (await agent.patch(`/api/v1/expenses/${expenseId}`).set(H).send(send).expect(status))
      .body;
  };
  return { ...j, service, actor, agent, report, expenseId, holder: task.holderUserId, patch };
}

describe('a question to the claimant', () => {
  it('shows on the claim, opens it for the receipt and closes with the answer', async () => {
    const j = await asked();
    let detail = await j.detail(j.report.reportId);
    assert.equal(detail.infoRequested, true);
    assert.equal(detail.workflow.question.text, 'Where is the receipt?');
    assert.equal(detail.workflow.question.canAnswer, true);
    assert.deepEqual(
      [
        detail.permissions.canCompleteLines,
        detail.permissions.canEditPurpose,
        detail.permissions.canEdit,
      ],
      [true, true, false],
    );
    assert.equal(detail.lines[0].editMode, 'LIMITED');

    const uploaded = await j.agent
      .post('/api/v1/receipts')
      .set(H)
      .attach('file', await sampleReceipt(), 'r.png')
      .expect(201);
    const saved = await j.patch(
      { receiptId: uploaded.body.receiptId, description: 'Site visit' },
      200,
    );
    assert.equal(saved.receiptAttached, true);
    const refused = await j.patch({ amount: '900.00' }, 409);
    assert.equal(refused.error.code, 'INVALID_STATE');

    const { question } = detail.workflow;
    await j.service.answerInfo(j.actor('1011'), question.rfiId, {
      answer: 'Attached now',
      rowVersion: question.rowVersion,
    });
    detail = await j.detail(j.report.reportId);
    assert.equal(detail.infoRequested, false);
    assert.equal(detail.workflow.question, null);
    assert.equal(detail.lines[0].editMode, 'NONE');
    assert.equal(detail.status, 'PENDING_APPROVAL');
    assert.deepEqual(
      detail.history.map((h) => [h.action, h.comment]).filter(([a]) => a.startsWith('INFO')),
      [
        ['INFO_REPLIED', 'Attached now'],
        ['INFO_REQUESTED', 'Where is the receipt?'],
      ],
    );
    await j.patch({ description: 'Too late' }, 409);
  });

  it('keeps the lines of the report while it is open', async () => {
    const j = await asked();
    const { version } = await j.detail(j.report.reportId);
    const url = `/api/v1/reports/${j.report.reportId}`;
    await j.agent
      .patch(url)
      .set(H)
      .send({ purpose: 'Plant visit, Jubail', expenseIds: [j.expenseId], version })
      .expect(409);
    await j.agent.patch(url).set(H).send({ purpose: 'Plant visit, Jubail', version }).expect(200);
  });

  it('ends when it is withdrawn, and when the claim is', async () => {
    const j = await asked();
    const { question } = (await j.detail(j.report.reportId)).workflow;
    await j.service.cancelInfo(j.actor(j.holder), question.rfiId, {
      rowVersion: question.rowVersion,
    });
    assert.equal((await j.detail(j.report.reportId)).infoRequested, false);

    const k = await asked();
    await k.approvals.cancel('1011', k.report.reportId);
    const detail = await k.detail(k.report.reportId);
    assert.deepEqual([detail.status, detail.infoRequested], ['DRAFT', false]);
  });

  it('does not open the claim when someone else is asked', async () => {
    const j = await asked({ toUserId: '1005' });
    const detail = await j.detail(j.report.reportId);
    assert.equal(detail.infoRequested, false);
    assert.equal(detail.workflow.question.canAnswer, false);
    assert.equal(detail.lines[0].editMode, 'NONE');
  });
});

describe('where a step is decided', () => {
  it('sends the auditor to the audit page and everyone else to the request', async () => {
    const j = await journey();
    // No receipt: the audit rules select it.
    const report = await j.toLastLevel(
      await j.submit('1011', await j.draft('1011', [await j.expense('1011', '500')])),
    );
    const { service, actor } = j.approvals;
    const [auditor] = await j.approvals.holders(report.reportId);
    const seen = await service.getRequest(actor(auditor.holderUserId), auditor.instanceId);
    assert.equal(report.status, 'PENDING_AUDIT');
    assert.equal(seen.myTask.decideOn, `/hr/expense-hub/audit/${report.reportId}`);

    const other = await j.submit('1011', await j.draft('1011', [await j.expense('1011', '300')]));
    const [manager] = await j.approvals.holders(other.reportId);
    const page = await service.getRequest(actor(manager.holderUserId), manager.instanceId);
    assert.equal(page.myTask.decideOn, null);
  });
});
