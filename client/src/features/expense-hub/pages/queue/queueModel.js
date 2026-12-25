// Pure rules shared by the lists where a report waits for an audit or a payment.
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

export const REASON_LABEL = Object.freeze({
  ANY_WARNING: 'Policy warning',
  MISSING_RECEIPT: 'Missing receipt',
  TOTAL_GT: 'Large total',
  RANDOM_PCT: 'Random sample',
  DUPLICATE: 'Possible duplicate',
})

/** Who an audit waits for, as a filter. */
export const HOLDERS = Object.freeze([
  { value: 'me', label: 'You' },
  { value: 'others', label: 'Someone else' },
])

export const matchAudit = (row, query) =>
  (!query.holder || (query.holder === 'me') === row.mine) &&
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
