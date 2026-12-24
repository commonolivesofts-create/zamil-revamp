// Contractors API on /api/v1/attendance, through the shared apiClient (session, CSRF token,
// timeouts, error handling). Paths and bodies are the standalone app's
// (attendance/apps/api/src/modules/contractors). Every method resolves to the response `data`.
import { apiClient } from '@/services/api/apiClient.js'
import { ATT_BASE } from './attendanceService.js'

/** The contractor lists: `POST <path>/list` and `POST <path>/export` (CSV). */
export const ATT_CONTRACTOR_REPORTS = Object.freeze({
  contractors: '/contractors',
  employees: '/contractor-employees',
})

const KNOWN = new Set(Object.values(ATT_CONTRACTOR_REPORTS))
const reportPath = (path) => {
  if (!KNOWN.has(path)) throw new TypeError('Unknown Attendance contractor list')
  return `${ATT_BASE}${path}`
}
const seg = (value) => encodeURIComponent(String(value ?? ''))

export function createAttendanceContractorService(client = apiClient) {
  const data = (promise) => promise.then((r) => r.data)
  return Object.freeze({
    list: (path, body, signal) => data(client.post(`${reportPath(path)}/list`, body, { signal })),
    exportCsv: (path, body) =>
      data(client.post(`${reportPath(path)}/export`, body, { responseType: 'blob' })),

    createContractor: (body) => data(client.post(`${ATT_BASE}/contractors`, body)),
    updateContractor: (id, body) => data(client.put(`${ATT_BASE}/contractors/${seg(id)}`, body)),
    deleteContractor: (id) => data(client.delete(`${ATT_BASE}/contractors/${seg(id)}`)),

    /**
     * Employee form lists: `{ departments, contractors: [{ conNumber, conName, status, rate }],
     * jobs, bosses, productionDepartments, unavailable }`.
     */
    employeeOptions: (signal) =>
      data(client.get(`${ATT_BASE}/contractor-employees/options`, { signal })),
    createEmployee: (body) => data(client.post(`${ATT_BASE}/contractor-employees`, body)),
    updateEmployee: (id, body) =>
      data(client.put(`${ATT_BASE}/contractor-employees/${seg(id)}`, body)),
    deleteEmployee: (id) => data(client.delete(`${ATT_BASE}/contractor-employees/${seg(id)}`)),
  })
}

export const attendanceContractorService = createAttendanceContractorService()
