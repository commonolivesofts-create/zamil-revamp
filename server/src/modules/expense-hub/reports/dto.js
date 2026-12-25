// Row ↔ API mapping for reports (API §5; money as 2-decimal strings).
import { PERMISSIONS, formatSar, normalizeBusinessUnit } from '../shared/index.js';
import { coversBusinessUnit } from '../auth/rbac.js';
import { publicErrorText } from '../expenseHub.errors.js';
import { informationOpen, toExpenseDto } from '../expenses/dto.js';
import { personName } from './workflow.js';

/** @param {object|null} waitingOn who has the claim now (approvals/dto.js) */
export async function reportSummary(r, report, waitingOn) {
  const lines = await r.expenses.listByReport(report.reportId);
  return {
    reportId: report.reportId,
    reportNumber: report.reportNumber,
    purpose: report.purpose,
    status: report.status,
    claimantName: await personName(r, report.personId),
    businessUnit: normalizeBusinessUnit(report.businessUnit),
    reportDate: report.reportDate,
    totalSar: formatSar(report.totalSar),
    netPayableSar: formatSar(report.netPayableSar),
    lineCount: lines.length,
    submittedAt: report.submittedAt,
    waitingOn,
    infoRequested: informationOpen(report),
    version: report.version,
    updatedAt: report.updatedAt,
  };
}

function historyText(detail, key) {
  if (detail && typeof detail === 'object' && key in detail) {
    const value = detail[key];
    return typeof value === 'string' ? value : null;
  }
  return null;
}

async function historyDto(r, h) {
  const comment = historyText(h.detail, 'comment');
  return {
    historyId: h.historyId,
    at: h.at,
    // Someone without an ExpenseHub profile is recorded by name.
    actorName: (await personName(r, h.actorId)) ?? historyText(h.detail, 'actorName'),
    action: h.action,
    fromStatus: h.fromStatus,
    toStatus: h.toStatus,
    comment: h.action === 'SEND_FAILED' ? publicErrorText(comment) : comment,
    stepName: historyText(h.detail, 'stepName'),
  };
}

/** @param {{ current: object|null, myTask: object|null }} workflow */
export function permissionsFor(auth, report, workflow, lineCount) {
  const own = report.personId === auth.personId;
  const draft = report.status === 'DRAFT';
  const questionOpen = informationOpen(report);
  return {
    canEdit: own && draft,
    canEditPurpose: own && (draft || questionOpen),
    // While an approver's question is open: receipts and texts, never amounts (editMode LIMITED).
    canCompleteLines: own && questionOpen,
    canSubmit: own && draft && lineCount > 0,
    canDelete: own && draft && report.reportNumber === null,
    canCorrect: own && report.status === 'REJECTED',
    canWithdraw: own && workflow.current !== null,
    canAudit:
      !own &&
      report.status === 'PENDING_AUDIT' &&
      workflow.myTask !== null &&
      coversBusinessUnit(auth, PERMISSIONS.AUDIT_MANAGE, report.businessUnit),
  };
}

async function auditDto(r, report) {
  if (report.auditSelected !== 'Y') return null;
  const audit = await r.audits.getByReport(report.reportId);
  if (!audit) return null;
  return {
    reasons: audit.reasons,
    outcome: audit.outcome,
    notes: audit.notes,
    auditorName: await personName(r, audit.auditorId),
    actedAt: audit.actedAt,
  };
}

/** An auditor without an ExpenseHub profile has no person id: the last decision names them. */
function withAuditor(audit, workflow) {
  if (!audit) return null;
  const decidedBy = audit.outcome
    ? workflow.cycles[0]?.stages.flatMap((s) => s.decisions).at(-1)?.name
    : null;
  return { ...audit, auditorName: audit.auditorName ?? decidedBy ?? null };
}

/**
 * Reads the claim's own data and returns `(auth, approval) => the claim page`, so its approval can
 * be read at the same time. `approval`: the claim's workflowDto(), `{ waitingOn, workflow }`.
 */
export async function reportDetail(r, report) {
  const lineRows = (await r.expenses.listByReport(report.reportId)).sort(
    (a, b) => (a.lineNo ?? 0) - (b.lineNo ?? 0),
  );
  const claimant = await r.employees.get(report.personId);
  const history = (await r.reportHistory.listFor('REPORT', report.reportId)).sort(
    (a, b) => b.at.localeCompare(a.at) || b.historyId - a.historyId,
  );
  const summary = await reportSummary(r, report, null);
  const lines = await Promise.all(lineRows.map((l) => toExpenseDto(r, l)));
  const audit = await auditDto(r, report);
  const events = await Promise.all(history.map((h) => historyDto(r, h)));
  return (auth, { waitingOn, workflow }) => ({
    ...summary,
    waitingOn,
    claimant: {
      personId: report.personId,
      personNumber: claimant?.personNumber ?? '',
      fullName: claimant?.fullName ?? `#${report.personId}`,
      jobName: claimant?.jobName ?? null,
    },
    vatSar: formatSar(report.vatSar),
    cashSar: formatSar(report.cashSar),
    approvedAt: report.approvedAt,
    lines,
    audit: withAuditor(audit, workflow),
    fusion:
      report.fusionInvoiceNum || report.syncError
        ? {
            invoiceNumber: report.fusionInvoiceNum,
            status: report.fusionStatus,
            paymentRef: report.paymentRef,
            paidAt: report.paidAt,
            syncError: publicErrorText(report.syncError),
          }
        : null,
    workflow,
    history: events,
    permissions: permissionsFor(auth, report, workflow, lineRows.length),
  });
}
