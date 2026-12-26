// Implements: FR-REP-01…07 — create, edit, submit, correct. Submitting hands the claim to Workflow
// Manager V2 (approvals/claimWorkflow.js), which decides it and drives its status from then on
// (approvals/claimHandler.js). Every status change goes through transitionReport() (one history row
// each, TRD §4.3).
import { formatSar, normalizeBusinessUnit, parseSar } from '../shared/index.js';
import { waitingOnDto, workflowDto } from '../approvals/dto.js';
import { canViewReport } from '../auth/rbac.js';
import { transitionReport } from '../domain/integrity.js';
import { checkPrerequisites } from '../domain/prerequisites.js';
import { riyadhDate } from '../lib/dates.js';
import { EhError, fieldError } from '../expenseHub.errors.js';
import { evaluateExpense } from '../expenses/context.js';
import { informationOpen } from '../expenses/dto.js';
import { reportDetail, reportSummary } from './dto.js';
import { recalcTotals, renumberLines } from './workflow.js';

const IN_APPROVAL = ['PENDING_APPROVAL', 'PENDING_AUDIT'];

export class ReportService {
  deps;
  constructor(deps) {
    this.deps = deps;
  }

  now() {
    return this.deps.clock().toISOString();
  }
  today() {
    return riyadhDate(this.deps.clock());
  }

  /** Own report, locked for this transaction, or NOT_FOUND. */
  async own(r, personId, reportId) {
    const report = await r.reports.getForUpdate(reportId);
    if (!report || report.personId !== personId) throw new EhError('NOT_FOUND', 'Report not found');
    return report;
  }

  static assertVersion(report, version) {
    if (report.version !== version) {
      throw new EhError(
        'VERSION_CONFLICT',
        'This report was changed in another window. Reload to see the latest version.',
      );
    }
  }

  static assertStatus(report, ...allowed) {
    if (!allowed.includes(report.status)) {
      throw new EhError(
        'INVALID_STATE',
        `This is not possible while the report is ${report.status}.`,
        {
          status: report.status,
        },
      );
    }
  }

  /** Lines must be the claimant's own and free (unreported, or already on this report). */
  async attachLines(r, report, expenseIds, actorId) {
    // By id: two reports claiming the same lines wait for each other instead of deadlocking.
    const wanted = new Set([...expenseIds].sort((a, b) => a - b));
    for (const id of wanted) {
      const line = await r.expenses.getForUpdate(id);
      if (
        !line ||
        line.personId !== actorId ||
        (line.reportId !== null && line.reportId !== report.reportId)
      ) {
        throw fieldError('expenseIds', 'Choose your own expenses that are not on another report');
      }
    }
    for (const line of await r.expenses.listByReport(report.reportId)) {
      if (!wanted.has(line.expenseId)) {
        await r.expenses.update(line.expenseId, { reportId: null, lineNo: null }, { actorId });
      }
    }
    for (const id of wanted) {
      const line = await r.expenses.getOrThrow(id);
      if (line.reportId === null)
        await r.expenses.update(id, { reportId: report.reportId }, { actorId });
    }
    await renumberLines(r, report.reportId, actorId);
    return recalcTotals(r, report.reportId, actorId);
  }

  // ─── Reads ────────────────────────────────────────────────────────────────

  /** Own reports, newest first, with who has each one now. */
  listOwn(auth, status) {
    return this.deps.data.read(async (r) => {
      const rows = await r.reports.listByPerson(auth.personId, status ? [status] : undefined);
      const inApproval = rows.filter((x) => IN_APPROVAL.includes(x.status)).map((x) => x.reportId);
      const latest = await this.deps.workflow.latestMany(r, inApproval);
      return Promise.all(
        rows.map((row) => reportSummary(r, row, waitingOnDto(latest.get(row.reportId)))),
      );
    });
  }

  /** The claimant, its approvers, and Finance and auditors of the business unit; else NOT_FOUND. */
  async getVisible(r, auth, reportId) {
    const report = await r.reports.get(reportId);
    const visible =
      report &&
      (await canViewReport(auth, report, () =>
        this.deps.workflow.isParticipant(r, reportId, auth.userId),
      ));
    if (!visible) throw new EhError('NOT_FOUND', 'Report not found');
    return report;
  }

  /**
   * The claim page. Once the claim is known to be visible, its own data and its approval are read
   * side by side, each on its own connection; neither waits for the other while it holds one.
   */
  async detail(auth, reportId) {
    const { data, workflow } = this.deps;
    const report = await data.read((r) => this.getVisible(r, auth, reportId));
    const [compose, live, requests] = await Promise.all([
      data.read((r) => reportDetail(r, report)),
      data.read((r) => workflow.isLive(r)),
      // The number is given at the first submission, so without one there is no request to read.
      report.reportNumber === null ? [] : data.read((r) => workflow.history(r, reportId)),
    ]);
    return compose(auth, workflowDto(requests, { live, userId: auth.userId }));
  }

  // ─── Draft ────────────────────────────────────────────────────────────────

  create(personId, input) {
    return this.deps.data.withTransaction(async (r) => {
      const employee = await r.employees.get(personId);
      if (!employee || employee.active !== 'Y') {
        throw new EhError('FORBIDDEN', 'Your HCM assignment is not active.');
      }
      const report = await r.reports.insert(
        {
          reportNumber: null,
          personId,
          businessUnit: normalizeBusinessUnit(employee.businessUnit),
          purpose: input.purpose,
          reportDate: this.today(),
          status: 'DRAFT',
          totalSar: parseSar(0),
          cashSar: parseSar(0),
          cardSar: parseSar(0),
          vatSar: parseSar(0),
          advanceAppliedSar: parseSar(0),
          netPayableSar: parseSar(0),
          auditSelected: 'N',
          infoRequested: 'N',
          submittedAt: null,
          approvedAt: null,
          releasedAt: null,
          fusionInvoiceId: null,
          fusionInvoiceNum: null,
          fusionStatus: null,
          paymentRef: null,
          paidAt: null,
          syncError: null,
          source: 'APP',
        },
        { actorId: personId },
      );
      await r.reportHistory.append({
        entityType: 'REPORT',
        entityId: report.reportId,
        at: this.now(),
        actorId: personId,
        action: 'CREATED',
        fromStatus: null,
        toStatus: 'DRAFT',
        detail: { lines: input.expenseIds.length },
      });
      return this.attachLines(r, report, input.expenseIds, personId);
    });
  }

  /** DRAFT: the purpose and the lines. While an approver's question is open: the purpose only. */
  update(personId, reportId, input) {
    return this.deps.data.withTransaction(async (r) => {
      const report = await this.own(r, personId, reportId);
      ReportService.assertVersion(report, input.version);
      const questionOpen = informationOpen(report);
      if (!questionOpen) ReportService.assertStatus(report, 'DRAFT');
      if (questionOpen && input.expenseIds) {
        throw new EhError(
          'INVALID_STATE',
          'Expenses cannot be added or removed while the report is with an approver. Withdraw it first.',
        );
      }
      let row = report;
      if (input.purpose !== report.purpose) {
        row = await r.reports.update(reportId, { purpose: input.purpose }, { actorId: personId });
        await r.reportHistory.append({
          entityType: 'REPORT',
          entityId: reportId,
          at: this.now(),
          actorId: personId,
          action: 'PURPOSE_CHANGED',
          fromStatus: null,
          toStatus: null,
          detail: { from: report.purpose, to: input.purpose },
        });
      }
      if (input.expenseIds) row = await this.attachLines(r, row, input.expenseIds, personId);
      return row;
    });
  }

  /** Discard a draft that was never submitted (no number to keep); its lines become unreported. */
  delete(personId, reportId) {
    return this.deps.data.withTransaction(async (r) => {
      const report = await this.own(r, personId, reportId);
      if (report.status !== 'DRAFT' || report.reportNumber !== null) {
        throw new EhError('INVALID_STATE', 'Only a draft that was never submitted can be deleted.');
      }
      for (const line of await r.expenses.listByReport(reportId)) {
        await r.expenses.update(
          line.expenseId,
          { reportId: null, lineNo: null },
          { actorId: personId },
        );
      }
      await r.reports.delete(reportId);
      await r.reportHistory.append({
        entityType: 'REPORT',
        entityId: reportId,
        at: this.now(),
        actorId: personId,
        action: 'DELETED',
        fromStatus: 'DRAFT',
        toStatus: null,
        detail: null,
      });
    });
  }

  // ─── Submit (FR-REP-03) ───────────────────────────────────────────────────

  /** Rebuilds the policy input of a saved line, to re-check it at submit. */
  async inputOf(r, line) {
    const type = await r.expenseTypes.getOrThrow(line.typeId);
    const [receipt] = await r.receipts.listByExpense(line.expenseId);
    return {
      typeId: line.typeId,
      expenseDate: line.expenseDate,
      merchant: line.merchant,
      description: line.description,
      attendees: line.attendees,
      justification: line.justification,
      amount: type.category === 'STANDARD' ? formatSar(line.amount) : null,
      currency: line.currency,
      quantity:
        type.category === 'MILEAGE' && line.quantity !== null ? String(line.quantity) : null,
      tripId: line.tripId,
      quickPayId: line.quickPayId,
      costCenter: line.costCenter,
      taxInvoice: line.taxInvoice === 'Y',
      receiptId: receipt?.receiptId ?? null,
    };
  }

  /**
   * Checks the claim, gives it its number and starts its approval, all in one transaction: when
   * the workflow refuses it (nobody to approve, not set up…), the claim stays the draft it was.
   */
  async submit(auth, reportId, version) {
    const { data, workflow } = this.deps;
    const submission = await data.withTransaction(async (r) => {
      const { personId } = auth;
      const at = this.now();
      const today = this.today();
      let report = await this.own(r, personId, reportId);
      ReportService.assertVersion(report, version);
      ReportService.assertStatus(report, 'DRAFT');
      if (!(await workflow.isLive(r))) {
        throw new EhError(
          'APPROVAL_NOT_LIVE',
          'Approval of expense claims is not switched on yet. Ask the workflow administrator.',
        );
      }
      const lines = await r.expenses.listByReport(reportId);
      if (lines.length === 0) {
        throw new EhError('VALIDATION', 'Add at least one expense before submitting.');
      }

      // FR-SET-02.
      const employee = await r.employees.get(personId);
      if (!employee) throw new EhError('FORBIDDEN', 'Your HCM assignment is not active.');
      const prerequisites = checkPrerequisites(employee);
      if (!prerequisites.ok) {
        throw new EhError('PREREQUISITE_MISSING', 'You cannot submit yet.', {
          checks: prerequisites.checks.filter((c) => !c.ok),
        });
      }

      // FR-REP-03: the server re-checks every line; any BLOCK stops the submit. Violations are
      // refreshed and then frozen (DRD EH_POLICY_VIOLATIONS).
      // The lines are checked side by side, then written together: a long claim costs hardly more
      // round trips than a short one.
      const evaluated = await Promise.all(
        lines.map(async (line) =>
          evaluateExpense(r, personId, await this.inputOf(r, line), {
            today,
            expenseId: line.expenseId,
          }),
        ),
      );
      const blocked = [];
      const writes = [];
      let adjusted = false;
      for (const [i, line] of lines.entries()) {
        const e = evaluated[i];
        writes.push(
          r.policyViolations.replaceForExpense(
            line.expenseId,
            e.output.results
              .filter((x) => x.level !== 'PASS')
              .map((x) => ({
                ruleCode: x.rule,
                level: x.level,
                message: x.message,
              })),
          ),
        );
        // A new submission is audited afresh: earlier audit adjustments are undone (FR-REP-04).
        if (e.output.level !== line.policyLevel || line.approvedAmountSar !== line.amountSar) {
          adjusted = true;
          writes.push(
            r.expenses.update(
              line.expenseId,
              {
                policyLevel: e.output.level,
                approvedAmountSar: line.amountSar,
                adjustmentReason: null,
              },
              { actorId: personId },
            ),
          );
        }
        if (e.output.level === 'BLOCK') {
          blocked.push({
            expenseId: line.expenseId,
            merchant: line.merchant,
            results: e.output.results.filter((x) => x.level === 'BLOCK'),
          });
        }
      }
      await Promise.all(writes);
      if (blocked.length) {
        throw new EhError('POLICY_BLOCK', 'Fix the blocked expenses before submitting.', {
          lines: blocked,
        });
      }

      report = await recalcTotals(r, reportId, personId, adjusted ? null : lines);
      // OQ-19 proposal: EH-<BU>-<YYYY>-<6 digits>, gap-free, kept on resubmission.
      let reportNumber = report.reportNumber;
      if (!reportNumber) {
        const prefix = `EH-${normalizeBusinessUnit(report.businessUnit)}-${today.slice(0, 4)}`;
        reportNumber = `${prefix}-${String(await r.sequences.next(prefix)).padStart(6, '0')}`;
      }

      await transitionReport(r, reportId, 'PENDING_APPROVAL', personId, {
        action: 'SUBMITTED',
        at,
        patch: { reportNumber, submittedAt: at, auditSelected: 'N', infoRequested: 'N' },
        detail: { reportNumber },
      });
      return workflow.submit(r, reportId, auth.userId);
    });
    await workflow.sendQueued(submission);
  }

  // ─── After a rejection ────────────────────────────────────────────────────

  /** FR-REP-04: a rejected report goes back to DRAFT; the next submit starts a new approval. */
  correct(personId, reportId, version) {
    return this.deps.data.withTransaction(async (r) => {
      const report = await this.own(r, personId, reportId);
      ReportService.assertVersion(report, version);
      ReportService.assertStatus(report, 'REJECTED');
      return transitionReport(r, reportId, 'DRAFT', personId, {
        action: 'CORRECTED',
        at: this.now(),
      });
    });
  }
}
