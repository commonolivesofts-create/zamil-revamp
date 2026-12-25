// Each ExpenseHub event puts one message for the right person on the dev Mail page (FR-NTF-01).
// Approvals are announced by Workflow Manager V2.
import { describe, expect, it } from './support/spec.js';
import { H } from './support/test-utils.js';
import { journey } from './support/workflow.js';

/** Runs `event` and returns the messages it added (newest first). */
async function added(j, event) {
  const before = (await j.mail()).length;
  await event();
  const after = await j.mail();
  return after.slice(0, after.length - before);
}

describe('one message per event, to the right person (FR-NTF-01)', () => {
  it('walks a claim from submit to paid', async () => {
    const j = await journey();
    const ahmed = j.pid('1011');
    // SAR 4,000 without a receipt: selected for audit (warning, missing receipt, > 3,000).
    let report = await j.draft('1011', [await j.expense('1011', '4000')]);
    expect(
      await added(j, async () => {
        report = await j.toLastLevel(await j.submit('1011', report));
      }),
    ).toEqual([]);
    expect(report.status).toBe('PENDING_AUDIT');

    const omar = await j.as('1005');
    expect(
      await added(j, () =>
        omar
          .post(`/api/v1/audit/${report.reportId}/lines/${report.lines[0].expenseId}/adjust`)
          .set(H)
          .send({ approvedAmount: '3500', reason: 'Economy fare' })
          .expect(200),
      ),
    ).toEqual([{ to: ahmed, template: 'LINE_ADJUSTED', status: 'QUEUED' }]);
    expect(await added(j, () => j.decide(report))).toEqual([]);

    expect(await added(j, () => j.sendToPayables(report.reportId))).toEqual([
      { to: ahmed, template: 'REPORT_INVOICED', status: 'QUEUED' },
    ]);
    const invoiceId = (await j.data.read((r) => r.reports.getOrThrow(report.reportId)))
      .fusionInvoiceId;
    expect(await added(j, () => j.simulate(invoiceId, 'pay'))).toEqual([
      { to: ahmed, template: 'REPORT_PAID', status: 'QUEUED' },
    ]);

    // They read as emails on the dev Mail page.
    const { items } = (await (await j.as('1009')).get('/api/v1/dev/mail').expect(200)).body;
    expect(items[0]).toMatchObject({
      templateCode: 'REPORT_PAID',
      to: { name: 'Ahmed Al-Subaie' },
    });
    expect(items[0].subject).toMatch(/^Paid: EH-AAP-2026-000001/);
    expect(items.find((m) => m.templateCode === 'REPORT_INVOICED').subject).toMatch(
      /^Sent for payment/,
    );
  });
});
