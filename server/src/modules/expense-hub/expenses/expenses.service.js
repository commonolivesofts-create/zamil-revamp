// Implements: FR-CAP-01…10, FR-POL-02/03 — the policy engine is authoritative on save: any BLOCK
// refuses the save (422 POLICY_BLOCK); WARN results are stored as violations (DRD: replaced on each
// validation while the line is editable).
import { parseSar } from '../shared/index.js';
import { lockReport } from '../domain/integrity.js';
import { riyadhDate } from '../lib/dates.js';
import { EhError, fieldError } from '../expenseHub.errors.js';
import { recalcTotals } from '../reports/workflow.js';
import { evaluateExpense } from './context.js';
import { assertLineEditable } from '../domain/integrity.js';
import { editMode } from './dto.js';

export class ExpenseService {
  deps;
  constructor(deps) {
    this.deps = deps;
  }

  today() {
    return riyadhDate(this.deps.clock());
  }

  validate(personId, input, expenseId) {
    return this.deps.data.read((r) =>
      evaluateExpense(r, personId, input, { today: this.today(), expenseId }),
    );
  }

  assertNoBlock(e) {
    if (e.output.level === 'BLOCK') {
      throw new EhError('POLICY_BLOCK', 'Fix the items marked as blocking before saving.', {
        results: e.output.results.filter((r) => r.level === 'BLOCK'),
      });
    }
  }

  /** The persisted columns derived from the input and its evaluation. */
  fields(input, e) {
    const o = e.output;
    const amountSar = o.amountSar;
    const standard = e.type.category === 'STANDARD';
    return {
      expenseDate: input.expenseDate,
      typeId: e.type.typeId,
      merchant: input.merchant ?? null,
      description: input.description ?? null,
      attendees: input.attendees ?? null,
      justification: input.justification ?? null,
      quantity: o.quantity === null ? null : Number(o.quantity),
      unitRateSar: o.unitRateSar,
      // Mileage / per diem: the calculated SAR amount is the claimed amount (FR-CAP-05).
      // STANDARD always has an amount here: a missing one is a BLOCK (DETAILS rule).
      amount: standard ? parseSar(input.amount) : amountSar,
      currency: standard ? input.currency : 'SAR',
      fxRate: o.fxRate ?? '1.00000000',
      fxRateDate: o.fxRateDate,
      amountSar,
      vatSar: o.vatSar,
      netSar: o.netSar,
      approvedAmountSar: amountSar,
      adjustmentReason: null,
      taxInvoice: input.taxInvoice ? 'Y' : 'N',
      receiptRequired: o.receiptRequired ? 'Y' : 'N',
      receiptAttached: e.receipt ? 'Y' : 'N',
      chargeAccount: e.chargeAccount,
      costCenter: input.costCenter || null,
      tripId: input.tripId ?? null,
      quickPayId: input.quickPayId ?? null,
      source: 'CASH',
      cardTxnId: null,
      receiptHash: e.receipt?.sha256 ?? null,
      policyLevel: o.level,
    };
  }

  async saveViolations(r, expenseId, e) {
    await r.policyViolations.replaceForExpense(
      expenseId,
      e.output.results
        .filter((x) => x.level !== 'PASS')
        .map((x) => ({ ruleCode: x.rule, level: x.level, message: x.message })),
    );
  }

  async linkReceipt(r, expense, receiptId, actorId) {
    for (const old of await r.receipts.listByExpense(expense.expenseId)) {
      if (old.receiptId !== receiptId) {
        await r.receipts.update(old.receiptId, { expenseId: null }, { actorId });
      }
    }
    if (receiptId) {
      const receipt = await r.receipts.getForUpdate(receiptId);
      if (!receipt) throw new EhError('NOT_FOUND', 'Receipt not found');
      // Taken by another expense since the policy check read it.
      if (receipt.expenseId !== null && receipt.expenseId !== expense.expenseId) {
        throw fieldError('receiptId', 'This receipt is not available');
      }
      if (receipt.expenseId !== expense.expenseId) {
        await r.receipts.update(
          receiptId,
          { expenseId: expense.expenseId },
          { actorId, expectedVersion: receipt.version },
        );
      }
    }
  }

  create(personId, input) {
    return this.deps.data.withTransaction(async (r) => {
      const e = await evaluateExpense(r, personId, input, { today: this.today() });
      this.assertNoBlock(e);
      const row = await r.expenses.insert(
        { personId, reportId: null, lineNo: null, ...this.fields(input, e) },
        { actorId: personId },
      );
      await this.saveViolations(r, row.expenseId, e);
      await this.linkReceipt(r, row, input.receiptId ?? null, personId);
      await r.reportHistory.append({
        entityType: 'EXPENSE',
        entityId: row.expenseId,
        actorId: personId,
        action: 'CREATED',
        fromStatus: null,
        toStatus: null,
        detail: { policyLevel: row.policyLevel },
      });
      return row;
    });
  }

  /** Own expense or NOT_FOUND (others' expenses are not revealed). */
  async own(r, personId, expenseId) {
    const row = await r.expenses.get(expenseId);
    if (!row || row.personId !== personId) throw new EhError('NOT_FOUND', 'Expense not found');
    return row;
  }

  /** Own expense and its report, both locked: the report first, as every report action does. */
  async ownForUpdate(r, personId, expenseId) {
    const { reportId } = await this.own(r, personId, expenseId);
    const report = reportId === null ? null : await lockReport(r, reportId);
    const expense = await r.expenses.getForUpdate(expenseId);
    if (!expense) throw new EhError('NOT_FOUND', 'Expense not found');
    if (expense.reportId !== reportId) {
      throw new EhError(
        'VERSION_CONFLICT',
        'Expense was changed by someone else. Reload and try again.',
      );
    }
    return { expense, report };
  }

  update(personId, expenseId, input) {
    return this.deps.data.withTransaction(async (r) => {
      const { expense: current, report } = await this.ownForUpdate(r, personId, expenseId);
      const mode = editMode(report);
      if (mode === 'NONE') {
        throw new EhError(
          'INVALID_STATE',
          'This expense is on a submitted report and cannot be changed.',
          { status: report.status },
        );
      }
      const e = await evaluateExpense(r, personId, input, { today: this.today(), expenseId });
      this.assertNoBlock(e);
      const next = this.fields(input, e);
      if (mode === 'LIMITED') {
        // What an auditor already approved or reduced stays as it is.
        delete next.approvedAmountSar;
        delete next.adjustmentReason;
      }
      const changed = Object.keys(next).filter(
        (k) => JSON.stringify(next[k]) !== JSON.stringify(current[k]),
      );
      assertLineEditable(report?.status ?? null, changed);
      const row = await r.expenses.update(expenseId, next, {
        actorId: personId,
        expectedVersion: input.version,
      });
      await this.saveViolations(r, expenseId, e);
      await this.linkReceipt(r, row, input.receiptId ?? null, personId);
      await r.reportHistory.append({
        entityType: 'EXPENSE',
        entityId: expenseId,
        actorId: personId,
        action: 'UPDATED',
        fromStatus: null,
        toStatus: null,
        detail: { fields: changed },
      });
      if (row.reportId !== null) await recalcTotals(r, row.reportId, personId);
      return row;
    });
  }

  /** FR-CAP-09: only unreported expenses; the receipt file moves to _deleted/ (TRD §9). */
  async delete(personId, expenseId) {
    const moved = await this.deps.data.withTransaction(async (r) => {
      const { expense: row } = await this.ownForUpdate(r, personId, expenseId);
      if (row.reportId !== null) {
        throw new EhError(
          'INVALID_STATE',
          'This expense is on a report. Remove it from the report first.',
        );
      }
      const receipts = await r.receipts.listByExpense(expenseId);
      for (const receipt of receipts) await r.receipts.delete(receipt.receiptId);
      await r.policyViolations.replaceForExpense(expenseId, []);
      await r.expenses.delete(expenseId);
      await r.reportHistory.append({
        entityType: 'EXPENSE',
        entityId: expenseId,
        actorId: personId,
        action: 'DELETED',
        fromStatus: null,
        toStatus: null,
        detail: { amountSar: row.amountSar, receipts: receipts.map((x) => x.receiptId) },
      });
      return receipts.map((x) => x.filePath);
    });
    for (const filePath of moved)
      await this.deps.files.moveToDeleted(filePath).catch(() => undefined);
  }

  get(personId, expenseId) {
    return this.deps.data.read((r) => this.own(r, personId, expenseId));
  }
}
