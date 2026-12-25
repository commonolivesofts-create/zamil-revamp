// Test helpers for whole-claim journeys on the dev seed: sign-ins, lines, reports through
// approval, audit and Payables. The claimant and Finance use the real HTTP API; approvers decide in
// Workflow Manager V2, as from the claim page.

import { sampleReceipt } from './sample.js';
import { H, seededApp, signedIn, testClock } from './test-utils.js';

const IN_APPROVAL = ['PENDING_APPROVAL', 'PENDING_AUDIT'];

/** Seeded app on a fixed clock, with the random audit sample off (deterministic). */
export async function journey(start = '2026-10-18T06:00:00.000Z', options = {}) {
  const time = testClock(start);
  const ctx = await seededApp({ ...options, clock: time.clock });
  await ctx.data.withTransaction((r) =>
    r.auditRules.update('RANDOM_PCT', { active: 'N' }, { actorId: null }),
  );
  const types = await ctx.data.read((r) => r.expenseTypes.list());
  const people = await ctx.data.read((r) => r.employees.list());
  const agents = new Map();

  const j = {
    ...ctx,
    time,
    typeId: (code) => types.find((t) => t.typeCode === code).typeId,
    pid: (n) => people.find((p) => p.personNumber === n).personId,
    async as(n) {
      if (!agents.has(n)) agents.set(n, await signedIn(ctx.app, n));
      return agents.get(n);
    },
    /** An airfare line; `receipt` = attach the sample receipt (no audit warnings). */
    async expense(who, amount, opts = {}) {
      const agent = await j.as(who);
      let receiptId = null;
      if (opts.receipt) {
        receiptId = (
          await agent
            .post('/api/v1/receipts')
            .set(H)
            .attach('file', await sampleReceipt(), 'r.png')
            .expect(201)
        ).body.receiptId;
      }
      const body = {
        typeId: j.typeId('AIRFARE'),
        expenseDate: '2026-10-10',
        merchant: `Saudia ${Math.random().toString(36).slice(2, 7)}`,
        description: 'Flight to Jubail',
        attendees: null,
        justification: 'Customer visit',
        amount,
        currency: 'SAR',
        quantity: null,
        tripId: null,
        quickPayId: null,
        costCenter: null,
        taxInvoice: false,
        receiptId,
        ...opts.over,
      };
      return (await agent.post('/api/v1/expenses').set(H).send(body).expect(201)).body.expenseId;
    },
    async draft(who, expenseIds, purpose = 'Plant visit') {
      return (
        await (
          await j.as(who)
        )
          .post('/api/v1/reports')
          .set(H)
          .send({ purpose, expenseIds })
          .expect(201)
      ).body;
    },
    /** The submitted report, or the error answer when another `status` is expected. */
    async submit(who, report, status = 200) {
      const agent = await j.as(who);
      return (
        await agent
          .post(`/api/v1/reports/${report.reportId}/submit`)
          .set(H)
          .send({ version: report.version })
          .expect(status)
      ).body;
    },
    /** The report as one person sees it; the claimant by default. */
    async detail(reportId, who) {
      const personId = await ctx.data.read(async (r) => (await r.reports.get(reportId)).personId);
      const owner = people.find((p) => p.personId === personId).personNumber;
      const agent = await j.as(who ?? owner);
      return (await agent.get(`/api/v1/reports/${reportId}`).expect(200)).body;
    },
    /** `who`, or the first person it waits for, decides on the open level. */
    async decide(report, action = 'APPROVE', comment = null, who = null) {
      const [holder] = await ctx.approvals.holders(report.reportId);
      await ctx.approvals.decide(who ?? holder.holderUserId, report.reportId, action, comment);
      return j.detail(report.reportId);
    },
    /** Approves every level, the audit included. */
    async approveAll(report) {
      let current = report;
      while (IN_APPROVAL.includes(current.status)) current = await j.decide(current);
      return current;
    },
    /** Approves up to the last level, where the Accountant audits a selected claim. */
    async toLastLevel(report) {
      let current = report;
      while (current.waitingOn.levelName !== 'Accountant') current = await j.decide(current);
      return current;
    },
    /** A clean claim by 1011, approved → READY_FOR_PAYMENT. */
    async ready(amount = '500') {
      const report = await j.submit(
        '1011',
        await j.draft('1011', [await j.expense('1011', amount, { receipt: true })]),
      );
      return j.approveAll(report);
    },
    async sendToPayables(reportId) {
      return (
        await (
          await j.as('1007')
        )
          .post('/api/v1/payables/send')
          .set(H)
          .send({ ids: [reportId] })
          .expect(200)
      ).body.items[0];
    },
    async simulate(invoiceId, action) {
      await (
        await j.as('1007')
      )
        .post(`/api/v1/dev/fusion/invoices/${invoiceId}/${action}`)
        .set(H)
        .send({})
        .expect(200);
    },
    /** Outbox rows, newest first. */
    mail: () =>
      ctx.data.read(async (r) =>
        (await r.notifications.listRecent(500)).map((n) => ({
          to: n.recipientId,
          template: n.templateCode,
          status: n.status,
        })),
      ),
  };
  return j;
}
