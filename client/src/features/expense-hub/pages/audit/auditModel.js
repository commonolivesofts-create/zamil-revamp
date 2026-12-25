// Pure rules of the audit page.
import { formatHalalas, parseSar } from '../../ehRules.js'
import { fmtMoney } from '../../ehFormat.js'

export const REASON_MAX = 500

export const draftOf = (line) => ({
  amount: line.approvedAmountSar,
  reason: line.adjustmentReason ?? '',
})

/** The accountant typed something on this line that is not saved. */
export const isChanged = (line, draft) => {
  if (!draft) return false
  const saved = draftOf(line)
  return draft.amount.trim() !== saved.amount || draft.reason.trim() !== saved.reason.trim()
}

/**
 * Checks an approved amount and its reason before sending: { errors, body }. The server repeats
 * every check. Never above the claimed amount; 0 disallows the line.
 */
export function checkAdjustment(line, { amount, reason }) {
  const errors = {}
  let approvedAmount = null
  try {
    const halalas = parseSar(amount)
    if (halalas < 0) throw new RangeError()
    if (halalas > parseSar(line.amountSar))
      errors.amount = `Not more than the claimed ${fmtMoney(line.amountSar)}.`
    approvedAmount = formatHalalas(halalas)
  } catch {
    errors.amount = 'Enter an amount in SAR, for example 120.50.'
  }
  if (!reason.trim()) errors.reason = 'Enter a reason.'
  else if (reason.trim().length > REASON_MAX)
    errors.reason = `Use at most ${REASON_MAX} characters.`
  const ok = Object.keys(errors).length === 0
  return { errors, body: ok ? { approvedAmount, reason: reason.trim() } : null }
}

export const receiptCount = (lines) => ({
  total: lines.filter((line) => line.receipt).length,
  done: lines.filter((line) => line.receipt?.verified).length,
})
