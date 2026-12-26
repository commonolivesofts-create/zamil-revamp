// Implements: INTEGRATION §5 (INT-08 invoice payload) and §6 (INT-09 status mapping).
// Pure: no I/O. Field names follow REST 11.13.18.05 — [VERIFY] in the test pod (M8, OQ-21).
// Amounts are exact halalas until this boundary; Fusion's JSON takes numbers, so the 2-decimal
// string is converted last (a 2-decimal value round-trips exactly through a JSON number).
import { effectiveVat, formatSar, sumSar } from '../../shared/index.js';

/** D-57: fills {invoiceNumber} / {invoiceDate} in the FUSION_INVOICE_DFF templates. */
export function invoiceDffValues(templates, invoiceNumber, invoiceDate) {
  const entries = Object.entries(templates).map(([k, v]) => [
    k,
    v.replace(/\{invoiceNumber\}/g, invoiceNumber).replace(/\{invoiceDate\}/g, invoiceDate),
  ]);
  return entries.length ? Object.fromEntries(entries) : undefined;
}

const amount = (h) => Number(formatSar(h));

export function buildReportInvoice(input) {
  const lines = [];
  let net = 0;
  let vat = 0;
  // One line per reimbursable (CASH) line still approved; card lines are never sent.
  for (const line of input.lines) {
    if (line.source !== 'CASH' || line.approvedSar <= 0) continue;
    const lineVat = effectiveVat(line.vatSar, line.approvedSar, line.claimedSar);
    const lineNet = line.approvedSar - lineVat;
    net += lineNet;
    vat += lineVat;
    lines.push({
      LineNumber: lines.length + 1,
      LineType: 'Item',
      LineAmount: amount(lineNet),
      Description:
        `${line.expenseDate} ${line.typeName}${line.merchant ? ` – ${line.merchant}` : ''}${lineVat > 0 ? ` (VAT recoverable ${formatSar(lineVat)})` : ''}`.slice(
          0,
          240,
        ),
      DistributionCombination: line.chargeAccount,
      ...(lineVat > 0 && { TaxClassificationCode: input.options.taxClassificationCode }),
    });
  }
  // FR-PAY-02: net payable = reimbursable − advance applied. The lines must add up to it.
  const expected = net + vat - input.advanceAppliedSar;
  if (expected !== input.netPayableSar) {
    throw new Error(
      `Invoice lines (${formatSar(expected)}) do not add up to the net payable (${formatSar(input.netPayableSar)}).`,
    );
  }
  // Phase 2: one negative line per advance application (OQ-13).
  return {
    InvoiceNumber: input.reportNumber,
    InvoiceCurrency: 'SAR',
    PaymentCurrency: 'SAR',
    InvoiceAmount: amount(input.netPayableSar),
    InvoiceDate: input.invoiceDate,
    BusinessUnit: input.options.businessUnit,
    Supplier: input.supplier.name,
    SupplierNumber: input.supplier.number,
    SupplierSite: input.supplier.site,
    InvoiceType: input.options.invoiceType,
    InvoiceSource: input.options.invoiceSource,
    Description: `Expense report ${input.reportNumber} – ${input.purpose}`.slice(0, 240),
    PaymentMethodCode: input.options.paymentMethod,
    PayGroup: input.options.payGroup,
    PaymentTerms: input.options.paymentTerms,
    invoiceDff: invoiceDffValues(
      input.options.invoiceDff ?? {},
      input.reportNumber,
      input.invoiceDate,
    ),
    invoiceLines: lines,
  };
}

export function buildQuickPayInvoice(input) {
  const description = `${input.elementName} (Quick Pay ${input.effectiveDate})`;
  return {
    InvoiceNumber: input.invoiceNumber,
    InvoiceCurrency: 'SAR',
    PaymentCurrency: 'SAR',
    InvoiceAmount: amount(input.amountSar),
    InvoiceDate: input.invoiceDate,
    BusinessUnit: input.options.businessUnit,
    Supplier: input.supplier.name,
    SupplierNumber: input.supplier.number,
    SupplierSite: input.supplier.site,
    InvoiceType: input.options.invoiceType,
    InvoiceSource: input.options.invoiceSource,
    Description: description,
    PaymentMethodCode: input.options.paymentMethod,
    PayGroup: input.options.payGroup,
    PaymentTerms: input.options.paymentTerms,
    invoiceDff: invoiceDffValues(
      input.options.invoiceDff ?? {},
      input.invoiceNumber,
      input.invoiceDate,
    ),
    invoiceLines: [
      {
        LineNumber: 1,
        LineType: 'Item',
        LineAmount: amount(input.amountSar),
        Description: description,
        DistributionCombination: input.account,
      },
    ],
  };
}

/** Sum of the lines as halalas (tests / sanity checks). */
export function linesTotal(payload) {
  return sumSar(payload.invoiceLines.map((l) => Math.round(l.LineAmount * 100)));
}

/**
 * `paidInEh` = ExpenseHub already shows the invoice as PAID (so an unpaid invoice with a voided
 * payment means the payment was voided).
 */
export function mapInvoiceStatus(invoice, payments, paidInEh) {
  if (invoice.CanceledFlag) return { action: 'CANCELLED', fusionStatus: 'CANCELLED' };
  const live = payments.filter((p) => p.status !== 'VOIDED');
  if (invoice.PaidStatus === 'Paid') {
    const payment = live.at(-1);
    if (payment) {
      return {
        action: 'PAID',
        fusionStatus: 'PAID',
        paymentRef: payment.paymentNumber,
        paidAt: payment.paymentDate,
      };
    }
    // Paid but the payment report has not caught up yet: try again next hour.
    return { action: 'UPDATE', fusionStatus: invoice.ValidationStatus };
  }
  if (invoice.PaidStatus === 'Partially paid') {
    return { action: 'PARTIALLY_PAID', fusionStatus: 'PARTIALLY_PAID' };
  }
  if (paidInEh) return { action: 'VOIDED', fusionStatus: invoice.ValidationStatus };
  return { action: 'UPDATE', fusionStatus: invoice.ValidationStatus };
}
