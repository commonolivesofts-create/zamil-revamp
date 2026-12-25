import { publicErrorText } from '../expenseHub.errors.js';

const TEMPLATES = {
  // INTEGRATION §2.4: Finance / Admin are told when an interface fails after its retries.
  SYNC_FAILED: (payload, name) => ({
    subject: `Oracle Fusion sync failed: ${payload.jobName}`,
    text: [
      `Hello ${name},`,
      '',
      `The ${payload.jobName} job (${payload.interfaces.join(', ')}) failed and made no changes.`,
      '',
      `Error: ${publicErrorText(payload.error)}`,
      '',
      'ExpenseHub keeps using the data from the last successful sync. Check the integration monitor for the request and response.',
    ].join('\n'),
    action: { label: 'Open integration monitor', url: payload.link },
  }),

  // ─── Claims. Approval e-mails are Workflow Manager V2 templates. ───────────
  // FR-AUD-04: `comment` = "<line>: SAR a → SAR b — <reason>".
  LINE_ADJUSTED: (p, name) => ({
    subject: `Amount changed in audit: ${p.reportNumber}`,
    text: [
      `Hello ${name},`,
      '',
      `${p.actorName} adjusted a line on your expense report ${p.reportNumber} during audit:`,
      '',
      p.comment ?? '',
      '',
      'The report total has been recalculated. Your original amount is kept in the history.',
    ].join('\n'),
    action: { label: 'Open the report', url: p.link },
  }),

  // Teams channel only (readyForPayment.js), so it greets nobody.
  REPORT_READY_FOR_PAYMENT: (p) => ({
    subject: `Approved: ${p.reportNumber} (${p.total})`,
    text: 'Ready for payment in ExpenseHub.',
    action: { label: 'Open the report', url: p.link },
  }),

  // INT-08: the report is now a Fusion Payables invoice (FR-NTF-01 "invoiced").
  REPORT_INVOICED: (p, name) => ({
    subject: `Sent for payment: ${p.reportNumber} (${p.total})`,
    text: [
      `Hello ${name},`,
      '',
      `Your expense report ${p.reportNumber} is now invoice ${p.comment ?? p.reportNumber} in Oracle Fusion Payables.`,
      'It is paid with the next payment run; you will get an email with the payment reference.',
    ].join('\n'),
    action: { label: 'Open the report', url: p.link },
  }),

  // INT-09: Fusion paid the invoice; `comment` = payment reference.
  REPORT_PAID: (p, name) => ({
    subject: `Paid: ${p.reportNumber} (${p.total})`,
    text: [
      `Hello ${name},`,
      '',
      `Your expense report ${p.reportNumber} has been paid by Oracle Fusion Payables.`,
      `Payment reference: ${p.comment ?? '—'}`,
      '',
      'The money reaches your bank account according to the bank transfer schedule.',
    ].join('\n'),
    action: { label: 'Open the report', url: p.link },
  }),
};

export function renderTemplate(code, payload, recipientName) {
  const render = TEMPLATES[code];
  if (!render) {
    return { subject: `[${code}]`, text: JSON.stringify(payload, null, 2), action: null };
  }
  return render(payload, recipientName);
}
