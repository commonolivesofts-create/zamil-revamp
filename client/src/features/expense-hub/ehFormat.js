// Labels and display formats of the Expense Hub. Dates are Riyadh dates; amounts arrive from the
// API as text with two decimals and are only grouped here, never computed.
const RIYADH = 'Asia/Riyadh'
const DASH = '–'

/** Breadcrumb of every Expense Hub page. */
export const EH_BREADCRUMB = Object.freeze(['Human resources', 'Expense Hub'])

const dayFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: RIYADH,
})
const businessDay = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: RIYADH,
})
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

/** An instant (default now) as a Riyadh business date, YYYY-MM-DD. */
export const riyadhDate = (at = new Date()) => businessDay.format(new Date(at))
export const riyadhHour = (at = new Date()) =>
  Number(new Date(at).toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: RIYADH }))

/** "2026-10-18" to "18 Oct 2026". */
export const fmtDate = (iso) =>
  iso ? dayFormat.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`)) : DASH
export const fmtDateTime = (iso) => (iso ? dateTimeFormat.format(new Date(iso)) : DASH)

/** "5 minutes ago", "yesterday". */
export function fmtRelative(iso, now = new Date()) {
  if (!iso) return DASH
  const seconds = Math.round((new Date(iso).getTime() - new Date(now).getTime()) / 1000)
  const abs = Math.abs(seconds)
  if (abs < 45) return 'just now'
  if (abs < 2700) return relative.format(Math.round(seconds / 60), 'minute')
  if (abs < 64_800) return relative.format(Math.round(seconds / 3600), 'hour')
  return relative.format(Math.round(seconds / 86_400), 'day')
}

/** Digits of an API amount with thousands separators: "1840.00" to "1,840.00". */
export function groupAmount(amount) {
  if (amount === null || amount === undefined || amount === '') return DASH
  const text = String(amount)
  const [whole = '0', fraction = ''] = text.replace('-', '').split('.')
  return `${text.startsWith('-') ? '-' : ''}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction.padEnd(2, '0')}`
}
/** "1840.00" to "SAR 1,840.00"; any currency code. */
export function fmtMoney(amount, currency = 'SAR') {
  if (amount === null || amount === undefined || amount === '') return DASH
  const text = groupAmount(amount)
  return text.startsWith('-') ? `-${currency} ${text.slice(1)}` : `${currency} ${text}`
}

/** Unit rates carry four decimals: "0.7500" to "0.75", at least two are kept. */
export const trimRate = (rate) => String(rate).replace(/(\.\d{2}\d*?)0+$/, '$1')

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export const REPORT_STATUS_LABEL = Object.freeze({
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'In approval',
  PENDING_AUDIT: 'In audit',
  READY_FOR_PAYMENT: 'Ready for payment',
  INVOICED: 'Invoiced',
  PAID: 'Paid',
  REJECTED: 'Rejected',
  SETTLED: 'Settled',
})
/** HR pill tone: ok | warn | bad | null (quiet). */
export const REPORT_STATUS_TONE = Object.freeze({
  DRAFT: null,
  PENDING_APPROVAL: 'warn',
  PENDING_AUDIT: 'warn',
  READY_FOR_PAYMENT: 'ok',
  INVOICED: 'ok',
  PAID: 'ok',
  REJECTED: 'bad',
  SETTLED: 'ok',
})

export const STAGE_LABEL = Object.freeze({
  submitted: 'Submitted',
  approved: 'Approved',
  audited: 'Audited',
  invoiced: 'Invoiced',
  paid: 'Paid',
})

export const LEVEL_LABEL = Object.freeze({
  PASS: 'Within policy',
  WARN: 'Warning',
  BLOCK: 'Blocked',
})
export const LEVEL_TONE = Object.freeze({ PASS: 'ok', WARN: 'warn', BLOCK: 'bad' })
export const LEVEL_ICON = Object.freeze({
  PASS: 'circle-check',
  WARN: 'triangle-alert',
  BLOCK: 'circle-x',
})
export const RULE_LABEL = Object.freeze({
  DETAILS: 'Details',
  DATE: 'Date',
  FX_RATE: 'Exchange rate',
  AMOUNT: 'Amount',
  LIMIT: 'Limit',
  RECEIPT: 'Receipt',
  VAT: 'VAT',
  QR_TOTAL: 'Invoice total',
  JUSTIFICATION: 'Justification',
  ATTENDEES: 'Attendees',
  ACCOUNT: 'Charge account',
  TRIP: 'Business trip',
  DUPLICATE: 'Duplicate check',
})
export const SEGMENT_LABEL = Object.freeze({
  COMPANY: 'Company',
  LOCATION: 'Location',
  COST_CENTER: 'Cost centre',
  ACCOUNT: 'Account',
  SEGMENT5: 'Segment 5',
  SEGMENT6: 'Segment 6',
})

export const PREREQUISITE_LABEL = Object.freeze({
  ACTIVE_ASSIGNMENT: 'Active assignment',
  LINE_MANAGER: 'Line managers',
  DEFAULT_ACCOUNT: 'Default expense account',
  PAYEE: 'Bank account',
})
export const CONTACT_LABEL = Object.freeze({
  HR: 'Contact HR',
  FINANCE: 'Contact Finance (Accounts Payable)',
  ADMIN: 'Contact the Zamil administrator',
})

// The approval entries STEP_… are from before approvals moved to the workflow; they stay
// so an old report's history can still be read.
export const HISTORY_LABEL = Object.freeze({
  CREATED: 'Report created',
  SUBMITTED: 'Submitted for approval',
  STEP_APPROVED: 'Approved',
  STEP_REJECTED: 'Rejected',
  APPROVED: 'Fully approved, ready for payment',
  REJECTED: 'Report rejected',
  WITHDRAWN: 'Withdrawn by the claimant',
  CORRECTED: 'Reopened for correction',
  INFO_REQUESTED: 'More information requested',
  INFO_REPLIED: 'Question answered',
  INFO_WITHDRAWN: 'Question withdrawn',
  PURPOSE_CHANGED: 'Purpose changed',
  AUDIT_SELECTED: 'Selected for audit',
  AUDIT_RELEASED: 'Audit released, ready for payment',
  LINE_ADJUSTED: 'Line amount adjusted',
  LINE_DISALLOWED: 'Line disallowed',
  RECEIPT_VERIFIED: 'Receipt verified',
  SENT_TO_PAYABLES: 'Sent to Oracle Fusion Payables',
  SEND_FAILED: 'Sending to Payables failed',
  PAID: 'Paid by Oracle Fusion',
  FUSION_CANCELLED: 'Invoice cancelled in Fusion',
  PAYMENT_VOIDED: 'Payment voided in Fusion',
  SETTLED: 'Settled, nothing to pay',
})

/** A claim's title: its number, or that it is a draft (drafts have no number yet). */
export const reportTitle = (report) => report.reportNumber || 'Draft report'
export const expenseTitle = (expense) => expense.merchant || expense.typeName

/** "A", "A and B", "A, B and 3 more": people on one line. */
export function namesText(names, shown = 2) {
  const rest = names.length - shown
  if (rest > 0) return `${names.slice(0, shown).join(', ')} and ${rest} more`
  return new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(names)
}

/** Who a submitted report is with: `report.waitingOn` ({ levelName, approvers, since }). */
export const holderText = (waiting) =>
  waiting &&
  `${
    waiting.approvers.length
      ? `With ${namesText(waiting.approvers)} (${waiting.levelName})`
      : `At ${waiting.levelName}`
  }, waiting since ${fmtRelative(waiting.since)}`
