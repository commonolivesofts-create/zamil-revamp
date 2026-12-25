// Pure rules of the Payables and Quick Pays pages.
import { plural } from '../../ehFormat.js'
import { PAYABLES_QUEUES } from '../../ehRules.js'

export const QUEUES = Object.freeze({
  READY: { label: 'Ready for payment', icon: 'send', tone: 'mint' },
  INVOICED: { label: 'Invoiced', icon: 'landmark', tone: 'primary' },
  PAID: { label: 'Paid', icon: 'circle-check', tone: 'mint' },
  ERROR: { label: 'Errors', icon: 'triangle-alert', tone: 'bad' },
})
export const queueFrom = (value) => (PAYABLES_QUEUES.includes(value) ? value : 'READY')

export const NO_PAYEE = 'Not set up as a supplier with a bank account in Payables'

export const OWN_CLAIM = 'Your own claim: someone else in Finance must send it'
export const OWN_QUICK_PAY = 'Your own Quick Pay: someone else in Finance must invoice it'

/** Why a report cannot be sent to Payables, or null. */
export function cannotSend(row) {
  if (row.status !== 'READY_FOR_PAYMENT') return 'Already sent to Payables'
  if (row.isOwn) return OWN_CLAIM
  return row.payeeReady ? null : NO_PAYEE
}

/** An invoice's status as Fusion words it; its all-capital codes (PAID) in sentence case. */
export const fusionStatusLabel = (status) =>
  status && status === status.toUpperCase()
    ? status[0] + status.slice(1).toLowerCase().replaceAll('_', ' ')
    : status

export const matchPayable = (row, query) =>
  (!query.queue || row.queue === query.queue) &&
  (!query.businessUnit || row.businessUnit === query.businessUnit)

export const QUICK_PAY_STATUS = Object.freeze({
  NEW: { label: 'New' },
  INVOICE_REQUESTED: { label: 'Invoice requested', tone: 'warn' },
  INVOICED: { label: 'Invoiced', tone: 'warn' },
  PAID: { label: 'Paid', tone: 'ok' },
  ERROR: { label: 'Error', tone: 'bad' },
  EXCLUDED: { label: 'Excluded' },
})
/** The filters; "Invoiced" also covers an invoice that was requested. */
export const QUICK_PAY_FILTERS = Object.freeze([
  { key: 'NEW', label: 'New', tone: 'progress' },
  { key: 'INVOICED', label: 'Invoiced', tone: 'primary' },
  { key: 'PAID', label: 'Paid', tone: 'ok' },
  { key: 'ERROR', label: 'Errors', tone: 'bad' },
  { key: 'EXCLUDED', label: 'Excluded', tone: 'draft' },
])
export const matchQuickPay = (row, query) =>
  !query.status ||
  row.status === query.status ||
  (query.status === 'INVOICED' && row.status === 'INVOICE_REQUESTED')

/** An invoice may still be created for it, or it may be excluded. */
export const isOpenQuickPay = (row) => ['NEW', 'INVOICE_REQUESTED', 'ERROR'].includes(row.status)
export function cannotInvoice(row) {
  if (!isOpenQuickPay(row)) return `${QUICK_PAY_STATUS[row.status]?.label ?? row.status} already`
  if (row.isOwn) return OWN_QUICK_PAY
  return row.payeeReady ? null : NO_PAYEE
}

/**
 * What to tell after sending: `results` from runEach over the send calls, `noun` what one row is,
 * `nameOf(row)`. A refusal comes back as { ok: false, error } or as a failed request; a receipt
 * that could not be attached is a warning on an invoice that does exist.
 */
export function sendFeedback(results, { noun, nameOf }) {
  const failed = []
  const warnings = []
  let invoiced = 0
  let settled = 0
  for (const { row, value, error } of results) {
    if (error || !value?.ok) {
      failed.push(
        `${nameOf(row)}: ${error?.message ?? value?.error ?? 'No answer from the server.'}`,
      )
      continue
    }
    if (value.invoiceNumber) invoiced += 1
    else settled += 1
    for (const warning of value.warnings ?? []) warnings.push(`${nameOf(row)}: ${warning}`)
  }
  const done = [
    invoiced && `${plural(invoiced, 'invoice')} created in Oracle Fusion.`,
    settled && `${plural(settled, noun)} settled, nothing to pay.`,
  ].filter(Boolean)
  if (!failed.length && !warnings.length) return done.join(' ')
  const problems = [
    failed.length && `${plural(failed.length, noun)} could not be sent, see Errors.`,
    warnings.length && 'Some receipts were not attached.',
  ].filter(Boolean)
  return {
    kind: done.length ? 'warning' : 'error',
    title: done.length ? 'Not everything was sent' : 'Nothing was sent',
    message: [...done, ...problems].join(' '),
    details: [...failed, ...warnings],
  }
}
