// Old CI3 attendance URLs (routes.php entries and auto-routed controllers), kept working inside the
// Zamil app under the attendance root: /hr/attendance/<ci3 path> → the in-app page. Same table as
// the standalone app's CI3_ALIASES (attendance/apps/web/src/app/router.tsx); like there, the
// redirect drops the query string (CI3 parameters mean nothing to the new pages).
// Each alias carries the routeId of its destination, so the router's implementedOnly filter and
// AppRouteAccess apply: aliases exist only while the destination's switch is on, and a user
// without the destination's permission gets the same denied page as on the page itself.
// Aliases whose CI3 path equals the new one (/absence, /timesheet) need no entry.
import { ATT_PATHS, ATT_ROOT } from './attendancePaths.js'

const alias = (ci3Path, to, routeId) => Object.freeze({ ci3Path, to, routeId })

/** @type {ReadonlyArray<{ ci3Path: string, to: string, routeId: string }>} */
export const ATT_CI3_ALIASES = Object.freeze([
  alias('/dashboard', ATT_PATHS.dashboard, 'att-dashboard'),
  alias('/employee_details', ATT_PATHS.employees, 'att-employee-details'),
  alias('/attendance_card', ATT_PATHS.attendanceCard, 'att-attendance-card'),
  alias('/processattendance', ATT_PATHS.attendanceCard, 'att-attendance-card'),
  alias('/payroll_file', ATT_PATHS.payrollFile, 'att-payroll-file'),
  alias('/alerts_exceptions', ATT_PATHS.alerts, 'att-alerts'),
  alias('/daily_attendance', ATT_PATHS.dailyAttendance, 'att-daily-attendance'),
  alias('/leave_request', ATT_PATHS.leaveRequests, 'att-leave-requests'),
  alias('/shift_details', ATT_PATHS.subShifts, 'att-sub-shifts'),
  alias('/shift-details/create', ATT_PATHS.subShiftsManage, 'att-shift-week-manage'),
  alias('/shifts/create', ATT_PATHS.shifts, 'att-shifts'),
  alias('/timetable/create', ATT_PATHS.timetable, 'att-timetable'),
  alias('/function_feature', ATT_PATHS.functionFeature, 'att-function-feature'),
  // These two follow VITE_FEATURE_ATTENDANCE_CONTRACTORS, like the pages they open.
  alias('/contractor/form', ATT_PATHS.contractors, 'att-contractors'),
  alias('/contractor/employees/form', ATT_PATHS.contractorEmployees, 'att-contractor-employees'),
  // Read-only report: follows VITE_FEATURE_ATTENDANCE_MODULE, not the contractors switch.
  alias('/contractor/summary_index', ATT_PATHS.contractorSummary, 'att-contractor-summary'),
])

/**
 * Router entries (relative paths, as in app/router.jsx) for the aliases.
 * @param {(to: string) => unknown} redirectTo element for a redirect to `to`
 */
export function attendanceLegacyRoutes(redirectTo) {
  return ATT_CI3_ALIASES.map(({ ci3Path, to, routeId }) => ({
    path: `${ATT_ROOT}${ci3Path}`.slice(1),
    handle: { routeId },
    element: redirectTo(to),
  }))
}
