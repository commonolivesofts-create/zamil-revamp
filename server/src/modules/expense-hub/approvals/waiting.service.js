// Implements: FR-DSH-02 — the claims waiting for the signed-in person's decision, with what an
// approver looks for first. Read only: who decides, and the decision itself, are Workflow Manager
// V2's.
import {
  PERMISSIONS,
  businessUnitsMatch,
  formatSar,
  normalizeBusinessUnit,
  sumSar,
} from '../shared/index.js';
import { businessUnitsFor } from '../auth/rbac.js';
import { personName } from '../reports/workflow.js';

/** Everything the list can point out about a claim, in the order it is shown. */
export const WAITING_FLAGS = [
  'OVER_LIMIT',
  'MISSING_RECEIPT',
  'DUPLICATE',
  'FOREIGN_CURRENCY',
  'QR_INVALID',
  'INFO_REQUESTED',
];

const IN_APPROVAL = ['PENDING_APPROVAL', 'PENDING_AUDIT'];

function flagsOf(report, lines, violations, receipts) {
  const broken = (ruleCode) => violations.some((v) => v.ruleCode === ruleCode);
  const found = {
    OVER_LIMIT: broken('LIMIT'),
    MISSING_RECEIPT: lines.some((l) => l.receiptRequired === 'Y' && l.receiptAttached === 'N'),
    DUPLICATE: broken('DUPLICATE'),
    FOREIGN_CURRENCY: lines.some((l) => l.currency !== 'SAR'),
    QR_INVALID: receipts.some((x) => x.qrValid === 'N'),
    INFO_REQUESTED: report.infoRequested === 'Y',
  };
  return WAITING_FLAGS.filter((flag) => found[flag]);
}

/** One group per claim, as the page filters them: an audit, an open question, flagged or ready. */
function groupOf({ isAudit, flags }) {
  if (isAudit) return 'audits';
  if (flags.includes('INFO_REQUESTED')) return 'infoRequested';
  return flags.length > 0 ? 'flagged' : 'ready';
}

/** The figures of the approver card. */
function summaryOf(rows) {
  const inGroup = (group) => rows.filter(({ item }) => groupOf(item) === group).length;
  return {
    count: rows.length,
    amountSar: formatSar(sumSar(rows.map(({ report }) => report.totalSar))),
    oldestAt: rows[0]?.item.assignedAt ?? null,
    flagged: inGroup('flagged'),
    infoRequested: inGroup('infoRequested'),
    audits: inGroup('audits'),
  };
}

export class WaitingService {
  constructor(deps) {
    this.deps = deps;
  }

  /** Longest waiting first. Rows asked for together are read in one round trip per table. */
  waiting(auth) {
    const { data, workflow } = this.deps;
    const auditUnits = businessUnitsFor(auth, PERMISSIONS.AUDIT_MANAGE);
    return data.read(async (r) => {
      // One task per claim, should somebody hold two of them; tasks come oldest first.
      const tasks = new Map();
      for (const task of await workflow.openTasks(r, auth.userId)) {
        if (task.reportId !== null && !tasks.has(task.reportId)) tasks.set(task.reportId, task);
      }
      const reports = (await Promise.all([...tasks.keys()].map((id) => r.reports.get(id)))).filter(
        (x) => x && x.personId !== auth.personId && IN_APPROVAL.includes(x.status),
      );
      const rows = await Promise.all(
        reports.map(async (report) => {
          const task = tasks.get(report.reportId);
          const [claimantName, lines] = await Promise.all([
            personName(r, report.personId),
            r.expenses.listByReport(report.reportId),
          ]);
          const [violations, receipts] = await Promise.all([
            Promise.all(lines.map((l) => r.policyViolations.listByExpense(l.expenseId))),
            Promise.all(lines.map((l) => r.receipts.listByExpense(l.expenseId))),
          ]);
          const isAudit = report.status === 'PENDING_AUDIT';
          const item = {
            taskId: task.taskId,
            rowVersion: task.rowVersion,
            instanceId: task.instanceId,
            levelName: task.levelName,
            assignedAt: task.assignedAt,
            dueAt: task.dueAt,
            reportId: report.reportId,
            reportNumber: report.reportNumber,
            purpose: report.purpose,
            claimantName,
            businessUnit: normalizeBusinessUnit(report.businessUnit),
            lineCount: lines.length,
            totalSar: formatSar(report.totalSar),
            netPayableSar: formatSar(report.netPayableSar),
            submittedAt: report.submittedAt,
            flags: flagsOf(report, lines, violations.flat(), receipts.flat()),
            isAudit,
            // Without it the audit page refuses them; the request page still lets them decide.
            canAudit:
              isAudit && auditUnits.some((unit) => businessUnitsMatch(unit, report.businessUnit)),
          };
          return { report, item };
        }),
      );
      rows.sort((a, b) => a.item.assignedAt.localeCompare(b.item.assignedAt));
      return { items: rows.map(({ item }) => item), summary: summaryOf(rows) };
    });
  }
}
