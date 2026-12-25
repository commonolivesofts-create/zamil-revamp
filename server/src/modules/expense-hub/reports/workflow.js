// Implements: FR-REP building blocks shared by the report, audit, approval and payables code.
// Every function runs inside the caller's transaction.
import { effectiveVat, formatSarLabel, sumSar } from '../shared/index.js';
import { selectForAudit } from '../domain/audit.js';
import { transitionReport } from '../domain/integrity.js';
import { enqueueEmail } from '../notifications/outbox.js';

/**
 * Report totals from its lines (FR-REP-01): `knownLines` when the caller has just read them. Card
 * and advances arrive in phases 2–3.
 */
export async function recalcTotals(r, reportId, actorId, knownLines = null) {
  const report = await r.reports.getOrThrow(reportId);
  const lines = knownLines ?? (await r.expenses.listByReport(reportId));
  const cash = lines.filter((l) => l.source === 'CASH');
  const card = lines.filter((l) => l.source === 'CARD');
  const cashSar = sumSar(cash.map((l) => l.approvedAmountSar));
  const totals = {
    totalSar: sumSar(lines.map((l) => l.amountSar)),
    // FR-AUD-04: VAT follows the approved amount of an adjusted line.
    vatSar: sumSar(lines.map((l) => effectiveVat(l.vatSar, l.approvedAmountSar, l.amountSar))),
    cashSar,
    cardSar: sumSar(card.map((l) => l.approvedAmountSar)),
    netPayableSar: cashSar - report.advanceAppliedSar,
  };
  const changed = Object.keys(totals).some((k) => totals[k] !== report[k]);
  return changed ? r.reports.update(reportId, totals, { actorId }) : report;
}

/** Renumbers lines by date (line_no within the report). */
export async function renumberLines(r, reportId, actorId) {
  const lines = (await r.expenses.listByReport(reportId)).sort(
    (a, b) => a.expenseDate.localeCompare(b.expenseDate) || a.expenseId - b.expenseId,
  );
  for (const [i, line] of lines.entries()) {
    if (line.lineNo !== i + 1)
      await r.expenses.update(line.expenseId, { lineNo: i + 1 }, { actorId });
  }
}

export async function personName(r, personId) {
  if (personId === null) return null;
  return (await r.employees.get(personId))?.fullName ?? `#${personId}`;
}

/**
 * FR-AUD-01: the last approval level is the audit. The audit rules decide whether the claim needs
 * a full audit (→ PENDING_AUDIT, reasons stored in EH_AUDIT) or stays an ordinary approval.
 */
export async function auditIfSelected(r, reportId, { levelName, actorId, at }) {
  const report = await r.reports.getOrThrow(reportId);
  const lines = await r.expenses.listByReport(reportId);
  const reasons = selectForAudit({
    lines: await Promise.all(
      lines.map(async (l) => ({
        receiptRequired: l.receiptRequired === 'Y',
        receiptAttached: l.receiptAttached === 'Y',
        violations: await r.policyViolations.listByExpense(l.expenseId),
      })),
    ),
    totalSar: report.totalSar,
    sampleKey: report.reportNumber ?? String(reportId),
    rules: (await r.auditRules.list()).map((rule) => ({
      ruleCode: rule.ruleCode,
      paramNumber: rule.paramNumber,
      active: rule.active === 'Y',
    })),
  });
  if (reasons.length === 0) return;

  // EH_AUDIT is one row per report: a resubmission re-opens it with the new reasons.
  const existing = await r.audits.getByReport(reportId);
  const fresh = { reasons, auditorId: null, outcome: null, notes: null, actedAt: null };
  await Promise.all([
    existing
      ? r.audits.update(existing.auditId, fresh, { actorId })
      : r.audits.insert({ reportId, ...fresh }, { actorId }),
    transitionReport(r, reportId, 'PENDING_AUDIT', actorId, {
      action: 'AUDIT_SELECTED',
      at,
      patch: { auditSelected: 'Y' },
      detail: { reasons, stepName: levelName },
    }),
  ]);
}

/** Queues one claim email (FR-NTF-01) in the caller's transaction. */
export async function notifyClaim(r, recipientId, template, report, extra) {
  const payload = {
    reportNumber: report.reportNumber ?? `#${report.reportId}`,
    purpose: report.purpose,
    claimantName: await personName(r, report.personId),
    total: formatSarLabel(report.totalSar),
    actorName: await personName(r, extra.actorId ?? null),
    comment: extra.comment ?? null,
    link: extra.link,
  };
  await enqueueEmail(r, recipientId, template, payload);
}
