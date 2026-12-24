// Attendance API (/api/v1/attendance on the main server) through the shared apiClient: the Zamil
// session, CSRF token, timeouts and error handling are the app's own. Paths and bodies are the
// standalone app's (attendance/apps/api/src/modules/*/routes.ts) one for one; every method
// resolves to the response `data`.
import { apiClient } from '@/services/api/apiClient.js'

export const ATT_BASE = '/attendance'

/** The read-only reports of this slice: `POST <path>/list` and `POST <path>/export` (CSV). */
export const ATT_REPORTS = Object.freeze({
  employees: '/employees',
  absences: '/absences',
  timesheet: '/timesheet',
  alerts: '/alerts',
  leaveRequests: '/leave-requests',
  dailyAttendance: '/daily-attendance',
})

const KNOWN_REPORTS = new Set(Object.values(ATT_REPORTS))
const reportPath = (path) => {
  if (!KNOWN_REPORTS.has(path)) throw new TypeError('Unknown Attendance report')
  return `${ATT_BASE}${path}`
}

/** Only filters with a value are sent (standalone compactFilters). */
export const compactFilters = (filters = {}) =>
  Object.fromEntries(
    Object.entries(filters).filter(
      ([, value]) => value !== undefined && value !== null && value !== '',
    ),
  )

export function createAttendanceService(client = apiClient) {
  return Object.freeze({
    /** Paged rows: body `{ page, limit, search?, filters }` → `{ items, pagination, … }`. */
    list: (path, body, signal) =>
      client.post(`${reportPath(path)}/list`, body, { signal }).then((r) => r.data),
    /** Every matching row as CSV (the server applies the same filters, no paging). */
    exportCsv: (path, body) =>
      client.post(`${reportPath(path)}/export`, body, { responseType: 'blob' }).then((r) => r.data),
    dashboard: (signal) => client.get(`${ATT_BASE}/dashboard`, { signal }).then((r) => r.data),
    /** Leave Requests opening period: `{ fromDate, toDate }` (latest processed period). */
    leaveRequestDefaults: (signal) =>
      client.get(`${ATT_BASE}/leave-requests/defaults`, { signal }).then((r) => r.data),
    /** Manager View: the signed-in line manager's team (403 for anyone without a team). */
    managerView: (signal) => client.get(`${ATT_BASE}/manager`, { signal }).then((r) => r.data),
    shiftChoices: (signal) =>
      client.get(`${ATT_BASE}/shifts/choices`, { signal }).then((r) => r.data),
  })
}

export const attendanceService = createAttendanceService()
