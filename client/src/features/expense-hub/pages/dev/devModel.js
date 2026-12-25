// Pure rules of the test-tool pages.
export const SIMULATOR_ACTIONS = Object.freeze(['validate', 'pay', 'cancel', 'void'])

/** Which simulator actions make sense for an invoice's state. */
export function allowedActions({ canceled, validationStatus, paidStatus }) {
  if (canceled) return []
  const paid = paidStatus === 'Paid'
  return SIMULATOR_ACTIONS.filter((action) => {
    if (action === 'validate') return validationStatus !== 'Validated'
    return action === 'void' ? paid : !paid
  })
}

export const INVOICE_STATES = Object.freeze({
  open: { label: 'Not validated', tone: 'draft' },
  validated: { label: 'Validated', tone: 'progress' },
  paid: { label: 'Paid', tone: 'ok' },
  cancelled: { label: 'Cancelled', tone: 'bad' },
})
export function invoiceState({ canceled, validationStatus, paidStatus }) {
  if (canceled) return 'cancelled'
  if (paidStatus === 'Paid') return 'paid'
  return validationStatus === 'Validated' ? 'validated' : 'open'
}

/** A link from message data, only when it is a normal web address; otherwise null. */
export function webLink(url) {
  try {
    const parsed = new URL(url)
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : null
  } catch {
    return null
  }
}
