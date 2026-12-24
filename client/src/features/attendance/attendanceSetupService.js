// Attendance setup data API (Shifts, Sub Shifts, Timetable, Occasions) on /api/v1/attendance,
// through the shared apiClient (session, CSRF token, timeouts, error handling). Paths and bodies
// are the standalone app's (attendance/apps/api/src/modules/{shifts,timetables,occasions}).
// Every method resolves to the response `data`. Path segments are encoded; the server checks them.
import { apiClient } from '@/services/api/apiClient.js'
import { ATT_BASE } from './attendanceService.js'

/** The setup lists: `POST <path>/list`, and `POST <path>/export` (CSV) except Sub Shifts. */
export const ATT_SETUP_REPORTS = Object.freeze({
  shifts: '/shifts',
  shiftWeeks: '/shift-details',
  timetables: '/timetables',
  occasions: '/occasions',
})

const KNOWN = new Set(Object.values(ATT_SETUP_REPORTS))
const reportPath = (path) => {
  if (!KNOWN.has(path)) throw new TypeError('Unknown Attendance setup list')
  return `${ATT_BASE}${path}`
}
const seg = (value) => encodeURIComponent(String(value ?? ''))

export function createAttendanceSetupService(client = apiClient) {
  const data = (promise) => promise.then((r) => r.data)
  return Object.freeze({
    list: (path, body, signal) => data(client.post(`${reportPath(path)}/list`, body, { signal })),
    exportCsv: (path, body) =>
      data(client.post(`${reportPath(path)}/export`, body, { responseType: 'blob' })),

    /** Every shift for dropdowns (inactive included, as in CI3): `[{ id, uuid, name, status }]`. */
    shiftChoices: (signal) => data(client.get(`${ATT_BASE}/shifts/choices`, { signal })),
    createShift: (body) => data(client.post(`${ATT_BASE}/shifts`, body)),
    updateShift: (uuid, body) => data(client.put(`${ATT_BASE}/shifts/${seg(uuid)}`, body)),
    deleteShift: (uuid) => data(client.delete(`${ATT_BASE}/shifts/${seg(uuid)}`)),

    /** The weekly editor: `{ shift, days[7], hasExistingDetails }`. */
    shiftWeek: (uuid, signal) =>
      data(client.get(`${ATT_BASE}/shift-details/${seg(uuid)}`, { signal })),
    saveShiftWeek: (uuid, days) =>
      data(client.put(`${ATT_BASE}/shift-details/${seg(uuid)}`, { days })),

    /** Timetable form name lookup (CI3 get_employee_by_number). */
    lookupEmployee: (empNo, signal) =>
      data(client.get(`${ATT_BASE}/timetables/employee/${seg(empNo)}`, { signal })),
    createTimetable: (body) => data(client.post(`${ATT_BASE}/timetables`, body)),
    updateTimetable: (uuid, body) => data(client.put(`${ATT_BASE}/timetables/${seg(uuid)}`, body)),
    deleteTimetable: (uuid) => data(client.delete(`${ATT_BASE}/timetables/${seg(uuid)}`)),

    createOccasion: (body) => data(client.post(`${ATT_BASE}/occasions`, body)),
    updateOccasion: (id, body) => data(client.put(`${ATT_BASE}/occasions/${seg(id)}`, body)),
    deleteOccasion: (id) => data(client.delete(`${ATT_BASE}/occasions/${seg(id)}`)),
  })
}

export const attendanceSetupService = createAttendanceSetupService()
