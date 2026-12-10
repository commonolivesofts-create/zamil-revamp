import { securityAdminService } from './securityAdminService.js'

// The account totals shown on the Users, User roles and Permission overrides pages: every
// account, active, MFA-enrolled and locked, each the total of a one-row user list. The pages
// share one set of requests, and moving between them within ACCOUNT_TOTALS_MAX_AGE_MS reuses
// it instead of sending the four counts again. `fresh` (Refresh) always asks again.
// The shared request is not tied to one page's signal; a failed set is forgotten at once.
export const ACCOUNT_TOTAL_QUERIES = Object.freeze([
  {},
  { status: 'ACTIVE' },
  { mfaEnrolled: 'true' },
  { locked: 'true' },
])
export const ACCOUNT_TOTALS_MAX_AGE_MS = 30_000

export function createAccountTotals({
  listUsers = (query) => securityAdminService.listUsers(query),
  now = () => Date.now(),
} = {}) {
  let cached = null
  // Resolves to one Promise.allSettled entry per ACCOUNT_TOTAL_QUERIES item, in order, with the
  // list result as the value, so each page keeps its own handling of a partial failure.
  return function loadAccountTotals({ fresh = false } = {}) {
    if (!fresh && cached && now() - cached.at < ACCOUNT_TOTALS_MAX_AGE_MS) return cached.request
    const request = Promise.allSettled(
      ACCOUNT_TOTAL_QUERIES.map((extra) => listUsers({ page: 1, limit: 1, ...extra })),
    ).then((results) => {
      if (results.some((result) => result.status === 'rejected') && cached?.request === request)
        cached = null
      return results
    })
    cached = { at: now(), request }
    return request
  }
}

export const loadAccountTotals = createAccountTotals()

// For pages that show the four totals only when all of them loaded.
export async function loadAllAccountTotals(readTotal) {
  const results = await loadAccountTotals()
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) throw failed.reason
  const [total, active, enrolled, locked] = results.map((result) => readTotal(result.value))
  return { total, active, enrolled, locked }
}
