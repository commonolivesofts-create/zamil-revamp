// Attendance Card, processing and Payroll File API on /api/v1/attendance through the shared
// apiClient (session, CSRF token, error handling). Paths and bodies are the standalone app's
// (attendance/apps/api/src/modules/{attendanceCard,processing,payrollFile}). Every method resolves
// to the response `data`. The upload and the processing run get longer timeouts: a month of
// punches or a whole department takes longer than the default 15 s.
import { apiClient } from '@/services/api/apiClient.js'
import { ATT_BASE } from './attendanceService.js'

export const ATT_OPS_REPORTS = Object.freeze({
  attendanceCard: '/attendance-card',
  payroll: '/payroll-file',
})

export { ALL, UPLOAD_MAX_BYTES } from './attOps.js'
export const UPLOAD_ACCEPT = '.csv,.xlsx'

const UPLOAD_TIMEOUT_MS = 120_000
const PROCESS_TIMEOUT_MS = 15 * 60_000

const KNOWN = new Set(Object.values(ATT_OPS_REPORTS))
const reportPath = (path) => {
  if (!KNOWN.has(path)) throw new TypeError('Unknown Attendance list')
  return `${ATT_BASE}${path}`
}

export function createAttendanceOpsService(client = apiClient) {
  const data = (promise) => promise.then((r) => r.data)
  return Object.freeze({
    list: (path, body, signal) => data(client.post(`${reportPath(path)}/list`, body, { signal })),
    exportCsv: (path, body) =>
      data(client.post(`${reportPath(path)}/export`, body, { responseType: 'blob' })),

    /** Attendance file: `mode` 'preview' validates only; 'import' writes the valid rows. */
    uploadCard: (file, mode) => {
      const form = new FormData()
      form.append('mode', mode === 'import' ? 'import' : 'preview')
      form.append('file', file)
      return data(
        client.post(`${ATT_BASE}/attendance-card/upload`, form, { timeout: UPLOAD_TIMEOUT_MS }),
      )
    },

    departments: (signal) =>
      data(client.get(`${ATT_BASE}/processing/departments`, { signal })).then(
        (d) => d?.departments ?? [],
      ),
    employees: (department, signal) =>
      data(
        client.get(
          `${ATT_BASE}/processing/employees?department=${encodeURIComponent(department)}`,
          { signal },
        ),
      ).then((d) => d?.employees ?? []),
    /** `{ department, employeeNumber, fromDate, toDate }` → `{ message, summary }`. */
    runProcessing: (body) =>
      data(client.post(`${ATT_BASE}/processing/run`, body, { timeout: PROCESS_TIMEOUT_MS })),

    saveAdjustment: (body) => data(client.post(`${ATT_BASE}/payroll-file/adjustment`, body)),
  })
}

export const attendanceOpsService = createAttendanceOpsService()
