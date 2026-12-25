// Training Hub routes inside the Zamil app. The hub's old in-app links (notifications store
// paths like `/requests/12` or `/catalog?session=4`) are mapped here, so stored links keep working.
export const TH_ROOT = '/hr/training-hub'

export const TH_PATHS = Object.freeze({
  dashboard: TH_ROOT,
  catalog: `${TH_ROOT}/catalog`,
  calendar: `${TH_ROOT}/calendar`,
  newRequest: `${TH_ROOT}/requests/new`,
  requests: `${TH_ROOT}/requests`,
  request: (requestId) => `${TH_ROOT}/requests/${encodeURIComponent(requestId)}`,
  skills: `${TH_ROOT}/skills`,
  assessments: `${TH_ROOT}/assessments`,
  approvals: `${TH_ROOT}/approvals`,
  team: `${TH_ROOT}/team`,
  jsm: `${TH_ROOT}/jsm`,
  attendance: `${TH_ROOT}/attendance`,
  exams: `${TH_ROOT}/exams`,
  sessions: `${TH_ROOT}/sessions`,
  setup: `${TH_ROOT}/setup`,
  reports: `${TH_ROOT}/reports`,
  audit: `${TH_ROOT}/audit`,
})

const LEGACY_PREFIX =
  /^\/(?:new|catalog|calendar|requests|skills|assessments|approvals|team|jsm|attendance|exams|sessions|setup|reports|audit)(?:[/?#]|$)/

/**
 * Maps a link stored by the hub (`/requests/12`, `/catalog?session=4`, `/`) to its Zamil route.
 * Only same-app relative paths are accepted; anything else falls back to the dashboard.
 */
export function hubLink(link) {
  const value = String(link ?? '')
  if (!value.startsWith('/') || value.startsWith('//')) return TH_PATHS.dashboard
  if (value === '/') return TH_PATHS.dashboard
  if (value.startsWith('/new')) return TH_PATHS.newRequest + value.slice(4)
  return LEGACY_PREFIX.test(value) ? `${TH_ROOT}${value}` : TH_PATHS.dashboard
}
