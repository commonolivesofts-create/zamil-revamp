import { publicErrorText } from '../expenseHub.errors.js';

const quote = (comment) => (comment ? ['', `“${comment}”`] : []);

/** What the audit rules are called in an email; the pages use the same names. */
const AUDIT_REASONS = {
  ANY_WARNING: 'Policy warning',
  MISSING_RECEIPT: 'Missing receipt',
  TOTAL_GT: 'Large total',
  RANDOM_PCT: 'Random sample',
  DUPLICATE: 'Possible duplicate',
};

const auditReasons = (codes) =>
  codes
    ? codes
        .split(', ')
        .map((code) => AUDIT_REASONS[code] ?? code)
        .join(', ')
    : '—';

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

  // ─── Claims (M5) ──────────────────────────────────────────────────────────
  APPROVAL_REQUEST: (p, name) => ({
    subject: `Approval needed: ${p.reportNumber} · ${p.claimantName} · ${p.total}`,
    text: [
      `Hello ${name},`,
      '',
      `${p.claimantName} submitted expense report ${p.reportNumber} for ${p.total}.`,
      `Purpose: ${p.purpose}`,
      '',
      `It is waiting for your approval as ${p.stepName}.`,
    ].join('\n'),
    action: { label: 'Review the report', url: p.link },
  }),

  // FR-AUD-01: the report was selected for audit; `comment` carries the matched rules.
  AUDIT_REQUEST: (p, name) => ({
    subject: `Audit needed: ${p.reportNumber} · ${p.claimantName} · ${p.total}`,
    text: [
      `Hello ${name},`,
      '',
      `Expense report ${p.reportNumber} from ${p.claimantName} (${p.total}) is approved and was selected for audit.`,
      `Purpose: ${p.purpose}`,
      `Why: ${auditReasons(p.comment)}`,
      '',
      'Verify the receipts, adjust lines if needed, then release or reject it.',
    ].join('\n'),
    action: { label: 'Open the audit', url: p.link },
  }),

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

  REPORT_APPROVED: (p, name) => ({
    subject: `Approved: ${p.reportNumber} (${p.total})`,
    text: [
      `Hello ${name},`,
      '',
      `Your expense report ${p.reportNumber} for ${p.total} is fully approved and is ready for payment.`,
      'Finance sends it to Oracle Fusion Payables; you will see the invoice and payment on the report.',
    ].join('\n'),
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

  REPORT_REJECTED: (p, name) => ({
    subject: `Rejected: ${p.reportNumber}`,
    text: [
      `Hello ${name},`,
      '',
      `${p.actorName} (${p.stepName}) rejected your expense report ${p.reportNumber} for ${p.total}.`,
      ...quote(p.comment),
      '',
      'Correct the report and submit it again; the approval starts from the first step.',
    ].join('\n'),
    action: { label: 'Correct the report', url: p.link },
  }),

  INFO_REQUESTED: (p, name) => ({
    subject: `More information needed: ${p.reportNumber}`,
    text: [
      `Hello ${name},`,
      '',
      `${p.actorName} (${p.stepName}) needs more information about your expense report ${p.reportNumber}.`,
      ...quote(p.comment),
      '',
      'Reply on the report. You can also add receipts and update the purpose or justification.',
    ].join('\n'),
    action: { label: 'Reply', url: p.link },
  }),

  INFO_REPLIED: (p, name) => ({
    subject: `Reply received: ${p.reportNumber}`,
    text: [
      `Hello ${name},`,
      '',
      `${p.claimantName} replied to your question on expense report ${p.reportNumber} (${p.total}).`,
      ...quote(p.comment),
    ].join('\n'),
    action: { label: 'Review the report', url: p.link },
  }),

  REPORT_WITHDRAWN: (p, name) => ({
    subject: `Withdrawn: ${p.reportNumber}`,
    text: [
      `Hello ${name},`,
      '',
      `${p.claimantName} withdrew expense report ${p.reportNumber} (${p.total}). No action is needed from you.`,
    ].join('\n'),
    action: null,
  }),
};

export function renderTemplate(code, payload, recipientName) {
  const render = TEMPLATES[code];
  if (!render) {
    return { subject: `[${code}]`, text: JSON.stringify(payload, null, 2), action: null };
  }
  return render(payload, recipientName);
}
