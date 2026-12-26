// Implements: API §8 — the Finance AP screens over INT-08/09 (FR-PAY-01/03, FR-QP-02/03/04).
// Finance sees and acts on the business units its PAYABLES:MANAGE or QUICK_PAYS:MANAGE covers.
import {
  PERMISSIONS,
  formatSar,
  businessUnitsMatch,
  normalizeBusinessUnit,
} from '../shared/index.js';
import { businessUnitsFor } from '../auth/rbac.js';
import { assertTransition } from '../domain/integrity.js';
import { EhError } from '../expenseHub.errors.js';
import { personName } from '../reports/workflow.js';
import { sendQuickPayInvoice, sendReportInvoice } from './core.js';

const PAID_SHOWN_DAYS = 90;

function queueOf(r) {
  if (r.status === 'PAID') return 'PAID';
  if (r.syncError) return 'ERROR';
  return r.status === 'INVOICED' ? 'INVOICED' : 'READY';
}

export class PayablesService {
  deps;
  constructor(deps) {
    this.deps = deps;
  }

  /** UI-UX §5.5: ready, invoiced, recently paid and errors for my BUs. */
  list(auth) {
    const units = businessUnitsFor(auth, PERMISSIONS.PAYABLES_MANAGE);
    const since = new Date(
      this.deps.clock().getTime() - PAID_SHOWN_DAYS * 86_400_000,
    ).toISOString();
    return this.deps.data.read(async (r) => {
      const rows = (await r.reports.listByStatus(['READY_FOR_PAYMENT', 'INVOICED', 'PAID']))
        .filter((x) => units.some((unit) => businessUnitsMatch(unit, x.businessUnit)))
        .filter((x) => x.status !== 'PAID' || (x.paidAt ?? '') >= since);
      const items = [];
      const employees = new Map((await r.employees.list()).map((e) => [e.personId, e]));
      for (const x of rows) {
        const employee = employees.get(x.personId);
        items.push({
          reportId: x.reportId,
          reportNumber: x.reportNumber,
          purpose: x.purpose,
          claimantName: employee?.fullName ?? `#${x.personId}`,
          isOwn: x.personId === auth.personId,
          businessUnit: normalizeBusinessUnit(x.businessUnit),
          status: x.status,
          queue: queueOf(x),
          netPayableSar: formatSar(x.netPayableSar),
          payeeReady: employee?.payeeOk === 'Y' && !!employee.supplierNumber,
          approvedAt: x.approvedAt,
          fusionInvoiceId: x.fusionInvoiceId,
          fusionInvoiceNum: x.fusionInvoiceNum,
          fusionStatus: x.fusionStatus,
          paymentRef: x.paymentRef,
          paidAt: x.paidAt,
          syncError: x.syncError,
        });
      }
      return items.sort((a, b) => (a.approvedAt ?? '').localeCompare(b.approvedAt ?? ''));
    });
  }

  async assertScope(auth, reportIds) {
    const units = businessUnitsFor(auth, PERMISSIONS.PAYABLES_MANAGE);
    await this.deps.data.read(async (r) => {
      for (const id of reportIds) {
        const report = await r.reports.get(id);
        if (!report || !units.some((unit) => businessUnitsMatch(unit, report.businessUnit))) {
          throw new EhError('NOT_FOUND', `Report ${id} not found`);
        }
      }
    });
  }

  /** FR-PAY-01 "Send to Payables" — one invoice per report, each on its own. */
  async send(auth, reportIds) {
    await this.assertScope(auth, reportIds);
    const results = [];
    for (const id of reportIds) results.push(await sendReportInvoice(this.deps, id, auth.personId));
    return results;
  }

  /** INT-09 now (also the hourly job). */
  refreshStatus() {
    return this.deps.jobs.run('poll-invoice-status');
  }
}

export class QuickPayService {
  deps;
  constructor(deps) {
    this.deps = deps;
  }

  /** FR-QP-02 queue for my BUs. */
  list(auth, status) {
    const units = businessUnitsFor(auth, PERMISSIONS.QUICK_PAYS_MANAGE);
    return this.deps.data.read(async (r) => {
      const items = [];
      const invoices = new Map((await r.quickPayInvoices.list()).map((x) => [x.quickPayId, x]));
      const employees = new Map((await r.employees.list()).map((e) => [e.personId, e]));
      for (const qp of await r.quickPays.list()) {
        if (!units.some((unit) => businessUnitsMatch(unit, qp.businessUnit))) continue;
        const row = invoices.get(qp.quickPayId);
        const queueStatus = row?.status ?? 'NEW';
        if (status && queueStatus !== status) continue;
        const employee = employees.get(qp.personId);
        items.push({
          quickPayId: qp.quickPayId,
          employeeName: employee?.fullName ?? `#${qp.personId}`,
          personNumber: employee?.personNumber ?? '',
          isOwn: qp.personId === auth.personId,
          businessUnit: normalizeBusinessUnit(qp.businessUnit),
          elementName: qp.elementName,
          effectiveDate: qp.effectiveDate,
          amountSar: formatSar(qp.amountSar),
          status: queueStatus,
          payeeReady: employee?.payeeOk === 'Y' && !!employee.supplierNumber,
          invoiceNumber: row?.invoiceNumber ?? null,
          fusionInvoiceId: row?.fusionInvoiceId ?? null,
          fusionStatus: row?.fusionStatus ?? null,
          paymentRef: row?.paymentRef ?? null,
          paidAt: row?.paidAt ?? null,
          syncError: row?.syncError ?? null,
          excludedReason: row?.excludedReason ?? null,
        });
      }
      return items.sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
    });
  }

  async assertScope(auth, quickPayIds) {
    const units = businessUnitsFor(auth, PERMISSIONS.QUICK_PAYS_MANAGE);
    await this.deps.data.read(async (r) => {
      for (const id of quickPayIds) {
        const qp = await r.quickPays.get(id);
        if (!qp || !units.some((unit) => businessUnitsMatch(unit, qp.businessUnit)))
          throw new EhError('NOT_FOUND', `Quick Pay ${id} not found`);
      }
    });
  }

  /** FR-QP-02 "Create invoice" (one or many); also retries an ERROR row. */
  async invoice(auth, quickPayIds) {
    await this.assertScope(auth, quickPayIds);
    const results = [];
    for (const id of quickPayIds)
      results.push(await sendQuickPayInvoice(this.deps, id, auth.personId));
    return results;
  }

  /** FR-QP-02 "Exclude" — not payable through Payables; a reason is mandatory. */
  async exclude(auth, quickPayId, reason) {
    await this.assertScope(auth, [quickPayId]);
    return this.deps.data.withTransaction(async (r) => {
      const at = this.deps.clock().toISOString();
      // A send for the same Quick Pay locks it too, so it is either sent or excluded, never both.
      await r.quickPays.getForUpdate(quickPayId);
      const existing = await r.quickPayInvoices.getByQuickPay(quickPayId);
      let row;
      if (!existing) {
        row = await r.quickPayInvoices.insert(
          {
            quickPayId,
            status: 'EXCLUDED',
            invoiceNumber: null,
            fusionInvoiceId: null,
            fusionStatus: null,
            paymentRef: null,
            paidAt: null,
            syncError: null,
            excludedReason: reason,
            requestedBy: auth.personId,
          },
          { actorId: auth.personId },
        );
      } else {
        assertTransition('QUICK_PAY_INVOICE', existing.status, 'EXCLUDED');
        row = await r.quickPayInvoices.update(
          existing.qpInvoiceId,
          { status: 'EXCLUDED', excludedReason: reason },
          { actorId: auth.personId, expectedVersion: existing.version },
        );
      }
      await r.reportHistory.append({
        entityType: 'QUICK_PAY',
        entityId: quickPayId,
        at,
        actorId: auth.personId,
        action: 'EXCLUDED',
        fromStatus: existing?.status ?? 'NEW',
        toStatus: 'EXCLUDED',
        detail: { comment: reason, by: await personName(r, auth.personId) },
      });
      return row;
    });
  }
}
