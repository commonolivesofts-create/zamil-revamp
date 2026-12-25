import { sharedLoader } from '../training-hub/sharedLoad.js'
import { profileService } from './services/profileService.js'

// The caller's Expense Hub profile (GET /me), shared by every page so moving between pages does
// not reload it. `invalidateMe()` after a change that can move permissions or prerequisites.
const me = sharedLoader(() => profileService.me(), 30_000)

export function loadMe(signal, { service, now } = {}) {
  return me.load(signal, { now, ...(service && { fetch: () => service.me() }) })
}

export const invalidateMe = me.invalidate
