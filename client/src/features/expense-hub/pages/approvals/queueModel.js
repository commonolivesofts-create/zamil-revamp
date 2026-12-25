// Pure rules shared by the lists where someone waits for a decision or a payment.
import { isOutcomeUnknown } from '../../../../services/api/apiClient.js'
import { fmtRelative } from '../../ehFormat.js'

const DAY_MS = 86_400_000

export const AGES = Object.freeze([
  { key: 'today', label: 'Under 1 day', tone: 'ok' },
  { key: 'recent', label: '1 to 2 days', tone: 'progress' },
  { key: 'late', label: '3 days or more', tone: 'bad' },
])
export function ageOf(since, now = Date.now()) {
  const days = Math.floor((new Date(now).getTime() - new Date(since).getTime()) / DAY_MS)
  return days < 1 ? 'today' : days < 3 ? 'recent' : 'late'
}
/** "waiting 2 days", from the API's instant. */
export const waitingSince = (since, now) => fmtRelative(since, now).replace(/ ago$/, '')

export const FLAG_LABEL = Object.freeze({
  OVER_LIMIT: 'Over limit',
  MISSING_RECEIPT: 'Missing receipt',
  DUPLICATE: 'Possible duplicate',
  FOREIGN_CURRENCY: 'Foreign currency',
  QR_INVALID: 'Invalid QR code',
  INFO_REQUESTED: 'Information requested',
})
export const REASON_LABEL = Object.freeze({
  ANY_WARNING: 'Policy warning',
  MISSING_RECEIPT: 'Missing receipt',
  TOTAL_GT: 'Large total',
  RANDOM_PCT: 'Random sample',
  DUPLICATE: 'Possible duplicate',
})

/** Why an inbox row cannot be approved together with others, or null. */
export function noBulkReason(row) {
  if (row.kind === 'AUDIT') return 'Audits are done one by one'
  return row.flags.length ? 'Open flagged reports and approve them one by one' : null
}

export const matchInbox = (row, query) =>
  (!query.kind || row.kind === query.kind) &&
  (!query.flagged || (query.flagged === 'yes') === row.flags.length > 0) &&
  (!query.flag || row.flags.includes(query.flag)) &&
  (!query.age || ageOf(row.pendingSince) === query.age)

export const matchAudit = (row, query) =>
  (!query.reason || row.reasons.includes(query.reason)) &&
  (!query.receipts || (query.receipts === 'done') === row.receiptsVerified >= row.receipts) &&
  (!query.age || ageOf(row.pendingSince) === query.age)

/**
 * Runs `operation(row)` for one row after another and collects { row, value } or { row, error }.
 * An answer that never came, or a session that ended, stops the run and is thrown: the rows after
 * it must not be sent blindly.
 */
export async function runEach(rows, operation, onProgress) {
  const results = []
  for (const [index, row] of rows.entries()) {
    onProgress?.(index + 1)
    try {
      results.push({ row, value: await operation(row) })
    } catch (error) {
      if (isOutcomeUnknown(error) || error?.status === 401 || error?.status == null) throw error
      results.push({ row, error })
    }
  }
  return results
}
