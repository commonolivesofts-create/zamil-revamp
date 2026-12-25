// Implements: FR-AUD-03/04 — the audit workspace on a claim selected for audit (PENDING_AUDIT):
// check receipts, reduce or disallow lines. Who may act: an auditor (AUDIT:MANAGE) of the claim's
// business unit who holds its open approval task, never the claimant (DB-02, DB-03).
import {
  PERMISSIONS,
  businessUnitsMatch,
  formatSar,
  formatSarLabel,
  normalizeBusinessUnit,
  parseSar,
} from '../shared/index.js';
import { waitingOnDto } from '../approvals/dto.js';
import { businessUnitsFor, coversBusinessUnit } from '../auth/rbac.js';
import { adjustLineAmount, assertNotClaimant } from '../domain/integrity.js';
import { EhError, fieldError } from '../expenseHub.errors.js';
import { notifyClaim, personName, recalcTotals } from '../reports/workflow.js';

export class AuditService {
  deps;
  constructor(deps) {
    this.deps = deps;
  }

  now() {
    return this.deps.clock().toISOString();
  }
  link(path) {
    return `${this.deps.appBaseUrl}${path}`;
  }

  /** The report in audit, locked, when this auditor may work on it now. */
  async auditable(r, auth, reportId) {
    const report = await r.reports.getForUpdate(reportId);
    if (!report || !coversBusinessUnit(auth, PERMISSIONS.AUDIT_MANAGE, report.businessUnit)) {
      throw new EhError('NOT_FOUND', 'Report not found');
    }
    if (report.status !== 'PENDING_AUDIT') {
      throw new EhError('INVALID_STATE', 'This report is not in audit.', {
        status: report.status,
      });
    }
    assertNotClaimant(auth.personId, report.personId, 'DB-02');
    const tasks = await this.deps.workflow.openTasks(r, auth.userId);
    if (!tasks.some((task) => task.reportId === reportId)) {
      throw new EhError('FORBIDDEN', 'This report is not waiting for your audit.');
    }
    return report;
  }

  /** Reports in audit for the business units I audit, oldest first (API §7). */
  queue(auth) {
    const { data, workflow } = this.deps;
    const units = businessUnitsFor(auth, PERMISSIONS.AUDIT_MANAGE);
    return data.read(async (r) => {
      const reports = (await r.reports.listByStatus(['PENDING_AUDIT'])).filter((x) =>
        units.some((unit) => businessUnitsMatch(unit, x.businessUnit)),
      );
      if (reports.length === 0) return [];
      const latest = await workflow.latestMany(
        r,
        reports.map((x) => x.reportId),
      );
      const mine = new Set((await workflow.openTasks(r, auth.userId)).map((t) => t.reportId));
      const items = await Promise.all(
        reports.map(async (report) => {
          const lines = await r.expenses.listByReport(report.reportId);
          const receipts = (
            await Promise.all(lines.map((l) => r.receipts.listByExpense(l.expenseId)))
          ).flat();
          const waitingOn = waitingOnDto(latest.get(report.reportId));
          return {
            reportId: report.reportId,
            reportNumber: report.reportNumber,
            purpose: report.purpose,
            claimantName: await personName(r, report.personId),
            businessUnit: normalizeBusinessUnit(report.businessUnit),
            totalSar: formatSar(report.totalSar),
            lineCount: lines.length,
            receipts: receipts.length,
            receiptsVerified: receipts.filter((x) => x.verifiedByAuditor === 'Y').length,
            reasons: (await r.audits.getByReport(report.reportId))?.reasons ?? [],
            pendingSince: waitingOn?.since ?? report.updatedAt,
            waitingOn,
            mine: mine.has(report.reportId) && report.personId !== auth.personId,
          };
        }),
      );
      return items.sort((a, b) => a.pendingSince.localeCompare(b.pendingSince));
    });
  }

  /** FR-AUD-03: the auditor checked the receipt against the line. */
  verifyReceipt(auth, reportId, receiptId) {
    return this.deps.data.withTransaction(async (r) => {
      const report = await this.auditable(r, auth, reportId);
      const receipt = await r.receipts.get(receiptId);
      const line = receipt?.expenseId ? await r.expenses.get(receipt.expenseId) : undefined;
      if (!receipt || !line || line.reportId !== report.reportId) {
        throw new EhError('NOT_FOUND', 'Receipt not found on this report');
      }
      if (receipt.verifiedByAuditor === 'Y') return receipt;
      const updated = await r.receipts.update(
        receiptId,
        { verifiedByAuditor: 'Y' },
        { actorId: auth.personId, expectedVersion: receipt.version },
      );
      await r.reportHistory.append({
        entityType: 'REPORT',
        entityId: reportId,
        at: this.now(),
        actorId: auth.personId,
        action: 'RECEIPT_VERIFIED',
        fromStatus: null,
        toStatus: null,
        detail: { receiptId, expenseId: line.expenseId, comment: line.merchant },
      });
      return updated;
    });
  }

  /** FR-AUD-04: reduce or disallow (0) a line with a reason; totals recalculated; claimant told. */
  adjust(auth, reportId, expenseId, input) {
    return this.deps.data.withTransaction(async (r) => {
      const report = await this.auditable(r, auth, reportId);
      const line = await r.expenses.get(expenseId);
      if (!line || line.reportId !== report.reportId) {
        throw new EhError('NOT_FOUND', 'Line not found on this report');
      }
      const to = parseSar(input.approvedAmount);
      if (to > line.amountSar) {
        throw fieldError(
          'approvedAmount',
          `The approved amount cannot be more than the claimed ${formatSarLabel(line.amountSar)}.`,
        );
      }
      const from = line.approvedAmountSar;
      if (to === from && input.reason.trim() === (line.adjustmentReason ?? '')) return line;
      // DB-03: not the claimant; PENDING_AUDIT only; original amount kept.
      const updated = await adjustLineAmount(r, expenseId, to, input.reason, auth.personId);
      const totals = await recalcTotals(r, reportId, auth.personId);
      const summary = `${line.merchant ?? 'Line'}: ${formatSarLabel(from)} → ${formatSarLabel(to)} — ${input.reason.trim()}`;
      await r.reportHistory.append({
        entityType: 'REPORT',
        entityId: reportId,
        at: this.now(),
        actorId: auth.personId,
        action: to === 0 ? 'LINE_DISALLOWED' : 'LINE_ADJUSTED',
        fromStatus: null,
        toStatus: null,
        detail: { expenseId, from, to, comment: summary },
      });
      await notifyClaim(r, report.personId, 'LINE_ADJUSTED', totals, {
        actorId: auth.personId,
        comment: summary,
        link: this.link(`/reports/${reportId}`),
      });
      return updated;
    });
  }
}
