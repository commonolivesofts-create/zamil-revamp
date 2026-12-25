// M6 Done-when: each audit rule selects a report; adjustments recalc totals and notify;
// the accounting preview balances (debits = credits). The auditor releases or rejects the claim in
// Workflow Manager V2, as from the claim page.
import { describe, expect, it } from './support/spec.js';
import { grantRows, grantsOf } from './support/access.js';
import { sampleReceipt } from './support/sample.js';
import { H } from './support/test-utils.js';
import { journey } from './support/workflow.js';

/** The random sample is off unless a test turns it on (deterministic tests). */
async function setup(rules = {}, options = {}) {
  const j = await journey(undefined, options);
  await j.data.withTransaction(async (r) => {
    for (const [ruleCode, change] of Object.entries(rules)) {
      await r.auditRules.update(ruleCode, change, { actorId: null });
    }
  });
  return j;
}

function airfare(ctx, amount, over = {}) {
  return {
    typeId: ctx.typeId('AIRFARE'),
    expenseDate: '2026-10-10',
    merchant: `Saudia ${amount}`,
    description: 'Flight to the Jubail plant',
    attendees: null,
    justification: 'Customer visit',
    amount,
    currency: 'SAR',
    quantity: null,
    tripId: null,
    quickPayId: null,
    costCenter: null,
    taxInvoice: false,
    receiptId: null,
    ...over,
  };
}

/** A line with an attached receipt and no warnings (taxInvoice off: no QR total check). */
async function cleanLine(ctx, who, amount) {
  const agent = await ctx.as(who);
  const up = await agent
    .post('/api/v1/receipts')
    .set(H)
    .attach('file', await sampleReceipt(), `${amount}.png`)
    .expect(201);
  return airfare(ctx, amount, { receiptId: up.body.receiptId });
}

/** Creates the lines, submits, and approves every level before the Accountant. */
async function toAccountant(ctx, who, lines) {
  const agent = await ctx.as(who);
  const ids = [];
  for (const line of lines)
    ids.push((await agent.post('/api/v1/expenses').set(H).send(line).expect(201)).body.expenseId);
  return ctx.toLastLevel(await ctx.submit(who, await ctx.draft(who, ids)));
}

describe('audit selection end to end (FR-AUD-01/02)', () => {
  it('a clean report stays an ordinary approval (FR-AUD-02)', async () => {
    const ctx = await setup();
    const report = await toAccountant(ctx, '1011', [await cleanLine(ctx, '1011', '500')]);
    expect(report).toMatchObject({ status: 'PENDING_APPROVAL', audit: null });
    expect((await (await ctx.as('1005')).get('/api/v1/audit/queue')).body.items).toEqual([]);
    const done = await ctx.decide(report);
    expect(done.status).toBe('READY_FOR_PAYMENT');
    expect(done.history[0].action).toBe('APPROVED');
  });

  it.each([
    ['TOTAL_GT', async (ctx) => [await cleanLine(ctx, '1011', '3500')]],
    [
      'ANY_WARNING',
      async (ctx) => [
        {
          ...(await cleanLine(ctx, '1011', '180')),
          typeId: ctx.typeId('MEALS'),
          attendees: 'Client',
          justification: null,
        },
      ],
    ],
    ['MISSING_RECEIPT', async (ctx) => [airfare(ctx, '500')]],
  ])('%s selects the report', async (rule, lines) => {
    const ctx = await setup();
    const report = await toAccountant(ctx, '1011', await lines(ctx));
    expect(report.status).toBe('PENDING_AUDIT');
    expect(report.audit?.reasons).toContain(rule);
    expect(report.history[0]).toMatchObject({
      action: 'AUDIT_SELECTED',
      toStatus: 'PENDING_AUDIT',
    });
  });

  it('nothing is selected when the last approver does not audit the business unit', async () => {
    // Someone took the audit permission for this unit away from the Accountant.
    const ctx = await setup(
      {},
      {
        grants: (who) =>
          who === '1005'
            ? grantRows(['EXPENSE_HUB.HUB:VIEW', 'EXPENSE_HUB.AUDIT:MANAGE'], ['PKG'])
            : grantsOf(who),
      },
    );
    const report = await toAccountant(ctx, '1011', [airfare(ctx, '4000')]);
    expect(report).toMatchObject({ status: 'PENDING_APPROVAL', audit: null });
    expect((await ctx.decide(report)).status).toBe('READY_FOR_PAYMENT');
  });

  it('RANDOM_PCT at 100 % selects a clean report', async () => {
    const ctx = await setup({ RANDOM_PCT: { active: 'Y', paramNumber: 100 } });
    const report = await toAccountant(ctx, '1011', [await cleanLine(ctx, '1011', '500')]);
    expect(report.audit?.reasons).toEqual(['RANDOM_PCT']);
  });

  it('DUPLICATE selects when switched on', async () => {
    const ctx = await setup({ DUPLICATE: { active: 'Y' } });
    const line = await cleanLine(ctx, '1011', '500');
    const twin = await cleanLine(ctx, '1011', '500');
    const report = await toAccountant(ctx, '1011', [line, twin]);
    expect(report.audit?.reasons).toEqual(expect.arrayContaining(['ANY_WARNING', 'DUPLICATE']));
  });
});

describe('audit workspace (FR-AUD-03/04)', () => {
  it('queues, adjusts with totals + email, disallows, previews a balanced journal, releases', async () => {
    const ctx = await setup();
    let report = await toAccountant(ctx, '1011', [airfare(ctx, '4000'), airfare(ctx, '2000')]);
    expect(report.audit?.reasons).toEqual(['ANY_WARNING', 'MISSING_RECEIPT', 'TOTAL_GT']);
    const omar = await ctx.as('1005');

    const queue = async (who) => (await (await ctx.as(who)).get('/api/v1/audit/queue')).body.items;
    expect(await queue('1005')).toEqual([
      expect.objectContaining({
        reportId: report.reportId,
        totalSar: '6000.00',
        lineCount: 2,
        receipts: 0,
        reasons: report.audit.reasons,
        pendingSince: '2026-10-18T06:00:00.000Z',
        waitingOn: {
          levelName: 'Accountant',
          approvers: ['Omar Al-Shehri'],
          since: '2026-10-18T06:00:00.000Z',
        },
        mine: true,
      }),
    ]);
    expect(await queue('1006')).toEqual([]); // audits another business unit
    expect(report.permissions.canAudit).toBe(false); // seen by the claimant
    expect(await ctx.detail(report.reportId, '1005')).toMatchObject({
      permissions: { canAudit: true },
      workflow: { myTask: { levelName: 'Accountant', isLast: true } },
    });

    const [big, small] = report.lines;
    const adjust = (who, line, approvedAmount, reason) =>
      who
        .post(`/api/v1/audit/${report.reportId}/lines/${line.expenseId}/adjust`)
        .set(H)
        .send({ approvedAmount, reason });

    expect(
      (await adjust(omar, big, '4500', 'x').expect(400)).body.error.details.issues[0].path,
    ).toBe('approvedAmount');
    await adjust(omar, big, '3000', '').expect(400);
    await adjust(await ctx.as('1011'), big, '3000', 'Mine').expect(403);
    await adjust(await ctx.as('1002'), big, '3000', 'Not an auditor').expect(403);
    await adjust(await ctx.as('1006'), big, '3000', 'Another business unit').expect(404);

    report = (await adjust(omar, big, '3000', 'Economy fare only').expect(200)).body;
    expect(report).toMatchObject({
      totalSar: '6000.00',
      cashSar: '5000.00',
      netPayableSar: '5000.00',
    });
    expect(report.lines[0]).toMatchObject({
      amountSar: '4000.00',
      approvedAmountSar: '3000.00',
      adjustmentReason: 'Economy fare only',
    });
    expect(report.history[0]).toMatchObject({
      action: 'LINE_ADJUSTED',
      actorName: 'Omar Al-Shehri',
    });
    expect(report.history[0].comment).toContain('SAR 4,000.00 → SAR 3,000.00');
    expect((await ctx.mail())[0]).toMatchObject({
      to: ctx.pid('1011'),
      template: 'LINE_ADJUSTED',
    });

    report = (await adjust(omar, small, '0', 'Duplicate of another claim').expect(200)).body;
    expect(report.netPayableSar).toBe('3000.00');
    expect(report.history[0].action).toBe('LINE_DISALLOWED');

    const preview = (
      await omar.get(`/api/v1/reports/${report.reportId}/accounting-preview`).expect(200)
    ).body;
    expect(preview).toMatchObject({ totalDr: '3000.00', totalCr: '3000.00', balanced: true });
    expect(preview.lines.map((l) => [l.side, l.kind, l.amountSar])).toEqual([
      ['DR', 'EXPENSE', '3000.00'],
      ['CR', 'EMPLOYEE_LIABILITY', '3000.00'],
    ]);
    expect(preview.lines[1].account).toBe('IPP.001.110.21510.000.000000');

    report = await ctx.decide(report, 'APPROVE', 'Checked');
    expect(report.status).toBe('READY_FOR_PAYMENT');
    expect(report.audit).toMatchObject({
      outcome: 'RELEASED',
      auditorName: 'Omar Al-Shehri',
      notes: 'Checked',
    });
    expect(report.netPayableSar).toBe('3000.00');
    expect(report.history[0]).toMatchObject({ action: 'AUDIT_RELEASED', comment: 'Checked' });
    // Nothing more to do in audit.
    await adjust(omar, big, '2000', 'late').expect(409);
  });

  it('verifies receipts', async () => {
    const ctx = await setup();
    const report = await toAccountant(ctx, '1011', [await cleanLine(ctx, '1011', '3500')]);
    const receiptId = report.lines[0].receipt.receiptId;
    const omar = await ctx.as('1005');
    const after = (
      await omar
        .post(`/api/v1/audit/${report.reportId}/receipts/${receiptId}/verify`)
        .set(H)
        .send({})
        .expect(200)
    ).body;
    expect(after.lines[0].receipt.verified).toBe(true);
    expect(after.history[0].action).toBe('RECEIPT_VERIFIED');
    expect((await omar.get('/api/v1/audit/queue')).body.items[0]).toMatchObject({
      receipts: 1,
      receiptsVerified: 1,
    });
    await omar
      .post(`/api/v1/audit/${report.reportId}/receipts/999999/verify`)
      .set(H)
      .send({})
      .expect(404);
  });

  it('rejects with a reason; a resubmission is audited afresh', async () => {
    const ctx = await setup();
    let report = await toAccountant(ctx, '1011', [airfare(ctx, '4000')]);
    const omar = await ctx.as('1005');
    await omar
      .post(`/api/v1/audit/${report.reportId}/lines/${report.lines[0].expenseId}/adjust`)
      .set(H)
      .send({ approvedAmount: '1000', reason: 'Cap' })
      .expect(200);
    report = await ctx.decide(report, 'REJECT', 'Attach the invoice');
    expect(report.status).toBe('REJECTED');
    expect(report.audit).toMatchObject({
      outcome: 'REJECTED',
      notes: 'Attach the invoice',
      auditorName: 'Omar Al-Shehri',
    });

    const ahmed = await ctx.as('1011');
    report = (
      await ahmed
        .post(`/api/v1/reports/${report.reportId}/correct`)
        .set(H)
        .send({ version: report.version })
        .expect(200)
    ).body;
    report = await ctx.submit('1011', report);
    expect(report.audit).toBeNull();
    expect(report.lines[0]).toMatchObject({ approvedAmountSar: '4000.00', adjustmentReason: null });
    expect(report.netPayableSar).toBe('4000.00');
    // The new round is selected again, with an audit of its own.
    report = await ctx.toLastLevel(report);
    expect(report).toMatchObject({
      status: 'PENDING_AUDIT',
      audit: { outcome: null, notes: null },
    });
  });

  it('needs the auditor’s own open task, and never the claimant (DB-02)', async () => {
    // A second auditor of the same business unit; the workflow asks the first one.
    const ctx = await setup(
      {},
      {
        grants: (who) => (who === '1012' ? grantsOf('1005') : grantsOf(who)),
      },
    );
    const report = await toAccountant(ctx, '1011', [airfare(ctx, '4000')]);
    const other = await ctx.as('1012');
    expect((await other.get('/api/v1/audit/queue')).body.items[0]).toMatchObject({ mine: false });
    expect((await ctx.detail(report.reportId, '1012')).permissions.canAudit).toBe(false);
    const refused = await other
      .post(`/api/v1/audit/${report.reportId}/lines/${report.lines[0].expenseId}/adjust`)
      .set(H)
      .send({ approvedAmount: '1', reason: 'x' })
      .expect(403);
    expect(refused.body.error.message).toBe('This report is not waiting for your audit.');

    const own = await toAccountant(ctx, '1012', [airfare(ctx, '4000')]);
    const mine = await other
      .post(`/api/v1/audit/${own.reportId}/lines/${own.lines[0].expenseId}/adjust`)
      .set(H)
      .send({ approvedAmount: '1', reason: 'x' })
      .expect(403);
    expect(mine.body.error.code).toBe('SOD_VIOLATION');
  });

  it('the Accountant’s own claim goes to their manager, who does not audit', async () => {
    const ctx = await setup();
    const report = await toAccountant(ctx, '1005', [airfare(ctx, '4000')]);
    expect(report).toMatchObject({
      status: 'PENDING_APPROVAL',
      waitingOn: { levelName: 'Accountant', approvers: ['Faisal Al-Qahtani'] },
    });
    await expect(ctx.decide(report, 'APPROVE', null, '1005')).rejects.toMatchObject({
      statusCode: 403,
    });
    expect((await ctx.decide(report)).status).toBe('READY_FOR_PAYMENT');
  });
});

describe('accounting preview (FR-ACC-01)', () => {
  it('splits recoverable VAT from a ZATCA receipt and hides the report from others', async () => {
    const ctx = await setup();
    // D-41 turns VAT recovery off; this covers the switch being turned back on.
    await ctx.data.withTransaction((r) =>
      r.systemOptions.update(
        { optionKey: 'VAT_RECOVERY', businessUnit: '*' },
        { optionValue: 'Y' },
        { actorId: null },
      ),
    );
    const ahmed = await ctx.as('1011');
    const up = await ahmed
      .post('/api/v1/receipts')
      .set(H)
      .attach('file', await sampleReceipt(), 'albaik.png')
      .expect(201);
    const id = (
      await ahmed
        .post('/api/v1/expenses')
        .set(H)
        .send({
          ...airfare(ctx, '115'),
          typeId: ctx.typeId('MEALS'),
          merchant: 'Al Baik',
          attendees: 'Client',
          justification: null,
          taxInvoice: true,
          receiptId: up.body.receiptId,
        })
        .expect(201)
    ).body.expenseId;
    const report = (
      await ahmed
        .post('/api/v1/reports')
        .set(H)
        .send({ purpose: 'Lunch', expenseIds: [id] })
        .expect(201)
    ).body;
    const preview = (
      await ahmed.get(`/api/v1/reports/${report.reportId}/accounting-preview`).expect(200)
    ).body;
    expect(preview.lines).toEqual([
      {
        side: 'DR',
        kind: 'EXPENSE',
        account: 'IPP.003.127.55210.000.000000',
        accountName: expect.any(String),
        amountSar: '100.00',
      },
      {
        side: 'DR',
        kind: 'INPUT_VAT',
        account: 'IPP.001.110.13410.000.000000',
        accountName: expect.any(String),
        amountSar: '15.00',
      },
      {
        side: 'CR',
        kind: 'EMPLOYEE_LIABILITY',
        account: 'IPP.001.110.21510.000.000000',
        accountName: expect.any(String),
        amountSar: '115.00',
      },
    ]);
    expect(preview.balanced).toBe(true);
    await (
      await ctx.as('1012')
    )
      .get(`/api/v1/reports/${report.reportId}/accounting-preview`)
      .expect(404);
  });
});
