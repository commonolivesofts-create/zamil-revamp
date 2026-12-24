import { sharedLoader } from './sharedLoad.js'
import { trainingHubService } from './trainingHubService.js'

// The caller's Training Hub profile (GET /me), shared by every Training Hub page so moving
// between pages does not reload it. Fresh for 30 s; `invalidateMe()` after a change that moves
// a count (approvals, notifications, requests) makes the next page load it again.
const me = sharedLoader(() => trainingHubService.me(), 30_000)

export function loadMe(signal, { service, now } = {}) {
  return me.load(signal, { now, ...(service && { fetch: () => service.me() }) })
}

export const invalidateMe = me.invalidate
