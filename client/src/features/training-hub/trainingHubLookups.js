import { sharedLoader } from './sharedLoad.js'
import { trainingHubService } from './trainingHubService.js'

// Reference data every page uses (GET /lookups: categories, skills, positions, people, roles),
// shared across pages and fresh for 60 s. Call `invalidateLookups()` after changing the skills
// library, a position or an employee's position, so the next read is current.
const lookups = sharedLoader(() => trainingHubService.lookups(), 60_000)

export function loadLookups(signal, { service, now } = {}) {
  return lookups.load(signal, { now, ...(service && { fetch: () => service.lookups() }) })
}

export const invalidateLookups = lookups.invalidate

/** Id → item maps for quick lookups in render. */
export const byId = (items, key = 'id') => new Map((items ?? []).map((item) => [item[key], item]))
