// Row ↔ API mapping for reports (API §5; money as 2-decimal strings).
import { PERMISSIONS, formatSar, normalizeBusinessUnit } from '../shared/index.js';
import { coversBusinessUnit } from '../auth/rbac.js';
import { publicErrorText } from '../expenseHub.errors.js';
import { toExpenseDto } from '../expenses/dto.js';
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
  return {
    canEdit: own && draft,
    canEditPurpose: own && draft,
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

async function auditDto(r, report, workflow) {
  if (report.auditSelected !== 'Y') return null;
  const audit = await r.audits.getByReport(report.reportId);
  if (!audit) return null;
  // An auditor without an ExpenseHub profile has no person id: the last decision names them.
  const decidedBy = audit.outcome
    ? workflow.cycles[0]?.stages.flatMap((s) => s.decisions).at(-1)?.name
    : null;
  return {
    reasons: audit.reasons,
    outcome: audit.outcome,
    notes: audit.notes,
    auditorName: (await personName(r, audit.auditorId)) ?? decidedBy ?? null,
    actedAt: audit.actedAt,
  };
}

/** @param {{ waitingOn: object|null, workflow: object }} approval the claim's workflowDto() */
export async function reportDetail(r, report, auth, { waitingOn, workflow }) {
  const lineRows = (await r.expenses.listByReport(report.reportId)).sort(
    (a, b) => (a.lineNo ?? 0) - (b.lineNo ?? 0),
  );
  const claimant = await r.employees.get(report.personId);
  const history = (await r.reportHistory.listFor('REPORT', report.reportId)).sort(
    (a, b) => b.at.localeCompare(a.at) || b.historyId - a.historyId,
  );
  return {
    ...(await reportSummary(r, report, waitingOn)),
    claimant: {
      personId: report.personId,
      personNumber: claimant?.personNumber ?? '',
      fullName: claimant?.fullName ?? `#${report.personId}`,
      jobName: claimant?.jobName ?? null,
    },
    vatSar: formatSar(report.vatSar),
    cashSar: formatSar(report.cashSar),
    approvedAt: report.approvedAt,
    lines: await Promise.all(lineRows.map((l) => toExpenseDto(r, l))),
    audit: await auditDto(r, report, workflow),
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
    history: await Promise.all(history.map((h) => historyDto(r, h))),
    permissions: permissionsFor(auth, report, workflow, lineRows.length),
  };
}
