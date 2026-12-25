// FR-DSH-02: the claims waiting for the signed-in person, with flags and figures.
import { WAITING_FLAGS } from '../../src/modules/expense-hub/approvals/waiting.service.js';
import { grantRows, grantsOf } from './support/access.js';
import { describe, expect, it } from './support/spec.js';
import { createSqliteOracle } from './support/sqlite-oracle.js';
import { journey } from './support/workflow.js';

const NOTHING = {
  items: [],
  summary: { count: 0, amountSar: '0.00', oldestAt: null, flagged: 0, infoRequested: 0, audits: 0 },
};
const HOUR = 3_600_000;

const waitingFor = async (j, who) =>
  (await (await j.as(who)).get('/api/v1/approvals/waiting').expect(200)).body;
const holderOf = async (j, report) => (await j.approvals.holders(report.reportId))[0].holderUserId;

/** A submitted claim by 1011 with one line. */
const claim = async (j, amount, options, purpose) =>
  j.submit('1011', await j.draft('1011', [await j.expense('1011', amount, options)], purpose));

describe('claims waiting for me', () => {
  it('lists my own tasks only, longest waiting first, with their figures', async () => {
    const j = await journey();
    const clean = await claim(j, '300', { receipt: true }, 'Clean claim');
    j.time.advance(HOUR);
    const flagged = await claim(j, '450.50', {}, 'No receipt');
    const manager = await holderOf(j, clean);

    const { items, summary } = await waitingFor(j, manager);
    expect(items.map((x) => x.reportId)).toEqual([clean.reportId, flagged.reportId]);
    const [task] = await j.approvals.holders(clean.reportId);
    expect(items[0]).toEqual({
      taskId: task.taskId,
      rowVersion: task.rowVersion,
      instanceId: clean.workflow.current.instanceId,
      levelName: clean.waitingOn.levelName,
      assignedAt: '2026-10-18T06:00:00.000Z',
      dueAt: task.dueAt ?? null,
      reportId: clean.reportId,
      reportNumber: clean.reportNumber,
      purpose: 'Clean claim',
      claimantName: clean.claimantName,
      businessUnit: clean.businessUnit,
      lineCount: 1,
      totalSar: '300.00',
      netPayableSar: '300.00',
      submittedAt: clean.submittedAt,
      flags: [],
      isAudit: false,
      canAudit: false,
    });
    expect(items[1].flags).toEqual(['MISSING_RECEIPT']);
    expect(summary).toEqual({
      count: 2,
      amountSar: '750.50',
      oldestAt: '2026-10-18T06:00:00.000Z',
      flagged: 1,
      infoRequested: 0,
      audits: 0,
    });

    expect(await waitingFor(j, '1011')).toEqual(NOTHING); // the claimant
    expect(await waitingFor(j, '1007')).toEqual(NOTHING); // sees every claim, decides none
    // The listed task can be decided as it is, and then no longer waits.
    await j.approvals.decide(manager, clean.reportId);
    expect((await waitingFor(j, manager)).items.map((x) => x.reportId)).toEqual([flagged.reportId]);
  });

  it('points out limits, duplicates, foreign currency, invalid QR codes and open questions', async () => {
    const j = await journey();
    const report = await claim(j, '300', { receipt: true, over: { currency: 'USD' } });
    const [line] = report.lines;
    await j.data.withTransaction(async (r) => {
      await r.policyViolations.replaceForExpense(
        line.expenseId,
        ['LIMIT', 'DUPLICATE', 'ATTENDEES'].map((ruleCode) => ({
          ruleCode,
          level: 'WARN',
          message: ruleCode,
        })),
      );
      const [receipt] = await r.receipts.listByExpense(line.expenseId);
      await r.receipts.update(receipt.receiptId, { qrValid: 'N' }, { actorId: null });
      await r.reports.update(report.reportId, { infoRequested: 'Y' }, { actorId: null });
    });
    const { items, summary } = await waitingFor(j, await holderOf(j, report));
    expect(items[0].flags).toEqual(WAITING_FLAGS.filter((f) => f !== 'MISSING_RECEIPT'));
    // Nobody can decide while the question is open, so that is the group it counts in.
    expect(summary).toMatchObject({ count: 1, flagged: 0, infoRequested: 1 });
  });

  it('an open question alone is no policy flag', async () => {
    const j = await journey();
    const report = await claim(j, '300', { receipt: true });
    await j.data.withTransaction((r) =>
      r.reports.update(report.reportId, { infoRequested: 'Y' }, { actorId: null }),
    );
    const { items, summary } = await waitingFor(j, await holderOf(j, report));
    expect(items[0].flags).toEqual(['INFO_REQUESTED']);
    expect(summary).toMatchObject({ flagged: 0, infoRequested: 1 });
  });

  it('marks an audit, and whether this person may open the audit page', async () => {
    for (const [units, canAudit] of [
      [['AAP'], true],
      [['PKG'], false],
    ]) {
      let limit = ['AAP'];
      const j = await journey(undefined, {
        grants: (who) =>
          who === '1005'
            ? grantRows(['EXPENSE_HUB.HUB:VIEW', 'EXPENSE_HUB.AUDIT:MANAGE'], limit)
            : grantsOf(who),
      });
      const report = await j.toLastLevel(await claim(j, '4000', {}));
      expect(report.status).toBe('PENDING_AUDIT');
      limit = units; // the role was changed after the claim was selected
      const { items, summary } = await waitingFor(j, '1005');
      expect(items[0]).toMatchObject({ reportId: report.reportId, isAudit: true, canAudit });
      expect(summary).toMatchObject({ count: 1, flagged: 0, audits: 1 });
    }
  });

  it('never lists a claim of one’s own, whatever the engine answers', async () => {
    const j = await journey();
    const report = await claim(j, '300', { receipt: true });
    const [task] = await j.approvals.holders(report.reportId);
    j.approvals.runtime.openTasks = async () => [
      { ...task, recordKey: { REPORT_ID: String(report.reportId) }, assignedAt: task.assignedAt },
    ];
    expect(await waitingFor(j, '1011')).toEqual(NOTHING);
    expect((await waitingFor(j, '1010')).summary.count).toBe(1);
  });

  it('costs one round trip per table, however many claims wait', async () => {
    const store = createSqliteOracle();
    const j = await journey(undefined, { data: store.data });
    const reports = [];
    for (const amount of ['100', '200', '300']) reports.push(await claim(j, amount, {}));
    const manager = await holderOf(j, reports[0]);
    await waitingFor(j, manager);
    const selects = () =>
      store.statements
        .map((s) => /FROM (EH_(?:REPORTS|EXPENSES|RECEIPTS|POLICY_VIOLATIONS))\b/.exec(s.sql)?.[1])
        .filter(Boolean)
        .sort();
    store.statements.length = 0;
    expect((await waitingFor(j, manager)).items).toHaveLength(3);
    expect(selects()).toEqual(['EH_EXPENSES', 'EH_POLICY_VIOLATIONS', 'EH_RECEIPTS', 'EH_REPORTS']);
    store.statements.length = 0;
    expect(await waitingFor(j, '1011')).toEqual(NOTHING);
    expect(selects()).toEqual([]); // most people: nothing waits, nothing is read
  });
});
