// Attendance routes inside the Zamil app (merged module, VITE_FEATURE_ATTENDANCE_MODULE).
export const ATT_ROOT = '/hr/attendance'

export const ATT_PATHS = Object.freeze({
  dashboard: ATT_ROOT,
  employees: `${ATT_ROOT}/employee-details`,
  absence: `${ATT_ROOT}/absence`,
  timesheet: `${ATT_ROOT}/timesheet`,
  alerts: `${ATT_ROOT}/alerts-exceptions`,
})
