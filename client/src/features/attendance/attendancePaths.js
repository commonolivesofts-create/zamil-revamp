// Attendance routes inside the Zamil app (merged module, VITE_FEATURE_ATTENDANCE_MODULE).
export const ATT_ROOT = '/hr/attendance'

export const ATT_PATHS = Object.freeze({
  dashboard: ATT_ROOT,
  employees: `${ATT_ROOT}/employee-details`,
  absence: `${ATT_ROOT}/absence`,
  timesheet: `${ATT_ROOT}/timesheet`,
  alerts: `${ATT_ROOT}/alerts-exceptions`,
  leaveRequests: `${ATT_ROOT}/leave-requests`,
  manager: `${ATT_ROOT}/manager`,
  dailyAttendance: `${ATT_ROOT}/daily-attendance`,
  shifts: `${ATT_ROOT}/shifts`,
  subShifts: `${ATT_ROOT}/shift-details`,
  subShiftsManage: `${ATT_ROOT}/shift-details/manage`,
  timetable: `${ATT_ROOT}/timetable`,
  occasions: `${ATT_ROOT}/occasions`,
  contractors: `${ATT_ROOT}/contractors`,
  contractorEmployees: `${ATT_ROOT}/contractors/employees`,
  contractorSummary: `${ATT_ROOT}/contractors/summary`,
  attendanceCard: `${ATT_ROOT}/attendance-card`,
  payrollFile: `${ATT_ROOT}/payroll-file`,
  interface: `${ATT_ROOT}/interface`,
  functionFeature: `${ATT_ROOT}/function-feature`,
})
