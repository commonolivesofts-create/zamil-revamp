import { formatSar, normalizeBusinessUnit } from '../shared/index.js';
import { decideStep, lockReport, transitionReport } from '../domain/integrity.js';
import { EhError } from '../expenseHub.errors.js';
import {
  activateNext,
  announceStep,
  cancelOpenSteps,
  notifyClaim,
  personName,
} from '../reports/workflow.js';

export class ApprovalService {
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

  /** A PENDING step assigned to the actor on a report in approval; others look not found. */
  async actionable(r, auth, stepId) {
    const notMine = () => new EhError('NOT_FOUND', 'This approval is not waiting for you.');
    const waiting = await r.approvalSteps.get(stepId);
    if (waiting?.assignedTo !== auth.personId) throw notMine();
    // Two decisions at once (double click, withdraw during approval) wait here; the step is read
    // again under the report's lock, so the second one sees what the first did.
    const report = await lockReport(r, waiting.reportId);
    const step = await r.approvalSteps.getForUpdate(stepId);
    if (step?.assignedTo !== auth.personId) throw notMine();
    if (step.status !== 'PENDING' || report.status !== 'PENDING_APPROVAL') {
      throw new EhError('INVALID_STATE', 'This approval has already been decided or withdrawn.', {
        stepStatus: step.status,
        reportStatus: report.status,
      });
    }
    return { step, report };
  }

  // ─── Inbox ────────────────────────────────────────────────────────────────

  async flagsOf(r, report) {
    const flags = new Set();
    if (report.infoRequested === 'Y') flags.add('INFO_REQUESTED');
    for (const line of await r.expenses.listByReport(report.reportId)) {
      if (line.currency !== 'SAR') flags.add('FOREIGN_CURRENCY');
      if (line.receiptRequired === 'Y' && line.receiptAttached === 'N')
        flags.add('MISSING_RECEIPT');
      for (const v of await r.policyViolations.listByExpense(line.expenseId)) {
        if (v.ruleCode === 'LIMIT') flags.add('OVER_LIMIT');
        if (v.ruleCode === 'DUPLICATE') flags.add('DUPLICATE');
      }
      for (const receipt of await r.receipts.listByExpense(line.expenseId)) {
        if (receipt.qrValid === 'N') flags.add('QR_INVALID');
      }
    }
    // Stable order = the order of INBOX_FLAGS in the contract.
    const order = [
      'OVER_LIMIT',
      'MISSING_RECEIPT',
      'DUPLICATE',
      'FOREIGN_CURRENCY',
      'QR_INVALID',
      'INFO_REQUESTED',
    ];
    return order.filter((f) => flags.has(f));
  }

  /** Pending steps assigned to me, oldest first (FR-DSH-02). */
  inbox(personId) {
    return this.deps.data.read(async (r) => {
      const items = [];
      for (const step of await r.approvalSteps.listPendingFor(personId)) {
        const report = await r.reports.get(step.reportId);
        // Selected reports wait in audit; they are listed too, so an auditor without the
        // Accountant role (D-34: their supervisor) still finds them.
        const inAudit = report?.status === 'PENDING_AUDIT' && step.isAuditStep === 'Y';
        if (!report || !step.pendingSince || (report.status !== 'PENDING_APPROVAL' && !inAudit))
          continue;
        items.push({
          stepId: step.stepId,
          kind: inAudit ? 'AUDIT' : 'APPROVAL',
          stepName: step.stepName,
          reportId: report.reportId,
          reportNumber: report.reportNumber,
          purpose: report.purpose,
          claimantName: await personName(r, report.personId),
          businessUnit: normalizeBusinessUnit(report.businessUnit),
          totalSar: formatSar(report.totalSar),
          lineCount: (await r.expenses.listByReport(report.reportId)).length,
          pendingSince: step.pendingSince,
          flags: await this.flagsOf(r, report),
          version: report.version,
        });
      }
      return items.sort((a, b) => a.pendingSince.localeCompare(b.pendingSince));
    });
  }

  // ─── Decisions ────────────────────────────────────────────────────────────

  approve(auth, stepId, comment) {
    return this.deps.data.withTransaction(async (r) => {
      const at = this.now();
      const { step, report } = await this.actionable(r, auth, stepId);
      await decideStep(r, stepId, 'APPROVED', auth.personId, comment, at);
      // Approving answers an open question too (OQ-06).
      if (report.infoRequested === 'Y') {
        await r.reports.update(report.reportId, { infoRequested: 'N' }, { actorId: auth.personId });
      }

      const next = await activateNext(r, report.reportId, auth.personId, at);
      if (next) {
        // The audit step may move the report to PENDING_AUDIT (FR-AUD-01).
        const updated = await announceStep(r, report.reportId, next, auth.personId, at, (p) =>
          this.link(p),
        );
        return { report: updated, step: next };
      }

      // Last step approved. OQ-03 proposal: the Accountant step is the audit; audit selection
      // (PENDING_AUDIT) arrives with M6 — until then a fully approved report is ready to pay.
      const done = await transitionReport(r, report.reportId, 'READY_FOR_PAYMENT', auth.personId, {
        action: 'APPROVED',
        at,
        patch: { approvedAt: at },
        detail: { lastStep: step.stepName },
      });
      await notifyClaim(r, report.personId, 'REPORT_APPROVED', done, {
        link: this.link(`/reports/${report.reportId}`),
      });
      return { report: done, step: null };
    });
  }

  reject(auth, stepId, comment) {
    return this.deps.data.withTransaction(async (r) => {
      const at = this.now();
      const { step, report } = await this.actionable(r, auth, stepId);
      await decideStep(r, stepId, 'REJECTED', auth.personId, comment, at);
      await cancelOpenSteps(r, report.reportId, auth.personId, at);
      const rejected = await transitionReport(r, report.reportId, 'REJECTED', auth.personId, {
        action: 'REJECTED',
        at,
        patch: { infoRequested: 'N' },
        detail: { comment, stepName: step.stepName },
      });
      await notifyClaim(r, report.personId, 'REPORT_REJECTED', rejected, {
        stepName: step.stepName,
        actorId: auth.personId,
        comment,
        link: this.link(`/reports/${report.reportId}`),
      });
      return rejected;
    });
  }

  /** OQ-06 proposal: the report stays PENDING_APPROVAL with an "info requested" flag. */
  requestInfo(auth, stepId, comment) {
    return this.deps.data.withTransaction(async (r) => {
      const { step, report } = await this.actionable(r, auth, stepId);
      if (report.personId === auth.personId) {
        throw new EhError('SOD_VIOLATION', 'You cannot approve or reject your own claim.');
      }
      const updated = await r.reports.update(
        report.reportId,
        { infoRequested: 'Y' },
        { actorId: auth.personId, expectedVersion: report.version },
      );
      await r.reportHistory.append({
        entityType: 'REPORT',
        entityId: report.reportId,
        at: this.now(),
        actorId: auth.personId,
        action: 'INFO_REQUESTED',
        fromStatus: null,
        toStatus: null,
        detail: { comment, stepName: step.stepName, stepId },
      });
      await notifyClaim(r, report.personId, 'INFO_REQUESTED', updated, {
        stepName: step.stepName,
        actorId: auth.personId,
        comment,
        link: this.link(`/reports/${report.reportId}`),
      });
      return updated;
    });
  }
}
