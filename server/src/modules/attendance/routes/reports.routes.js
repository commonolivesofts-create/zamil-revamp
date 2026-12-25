// Read-only list reports: POST /employees|/absences|/timesheet + /list and /export
// (CI3 employee_details, absence, report/timesheet). Export headers and value formats are CI3's.
import { PERMISSIONS } from '../attendance.constants.js';
import { dash, dMY, oracleDate } from '../attendance.format.js';
import { absenceFilters, employeeFilters, timesheetFilters } from '../attendance.validation.js';
import { registerReportRoutes } from './report.js';

// CI3 exported `SELECT d.*` with the raw column names. The headers and formats are kept; the
// salary, document and other HR columns of XX_DIGI_EMP_MASTER are left out (parity report, D8).
export const EMPLOYEE_EXPORT = Object.freeze({
  filePrefix: 'employee_data',
  emptyMessage: 'No employee data found to export.',
  columns: [
    { label: 'USER_ID', value: (r) => r.userId },
    { label: 'EMPLOYEE_NUMBER', value: (r) => r.employeeNumber },
    { label: 'FULL_NAME', value: (r) => r.fullName },
    { label: 'EMAIL_ADDRESS', value: (r) => r.email },
    { label: 'JOB_TITLE', value: (r) => r.jobTitle },
    { label: 'DEPARTMENT', value: (r) => r.department },
    { label: 'JOINING_DATE', value: (r) => oracleDate(r.joiningDate) },
  ],
});

/** CI3 export: the nine selected columns with their raw names and stored values. */
export const ABSENCE_EXPORT = Object.freeze({
  filePrefix: 'absence_data',
  emptyMessage: 'No absence data found to export.',
  columns: [
    { label: 'EMP_NO', value: (r) => r.empNo },
    { label: 'DEPARTMENT_NAME', value: (r) => r.departmentName },
    { label: 'EMP_NAME', value: (r) => r.empName },
    { label: 'POSITION', value: (r) => r.position },
    { label: 'LEAVE_START_DATE', value: (r) => r.leaveStartDate },
    { label: 'LEAVE_END_DATE', value: (r) => r.leaveEndDate },
    { label: 'TOTAL_DAYS', value: (r) => r.totalDays },
    { label: 'LEAVE_TYPE', value: (r) => r.leaveType },
    { label: 'APPROVAL_STATUS', value: (r) => r.approvalStatus },
  ],
});

/** CI3 export_timesheet: 13 readable columns, date as d M Y ('-' when missing). */
export const TIMESHEET_EXPORT = Object.freeze({
  filePrefix: 'timesheet_data',
  emptyMessage: 'No timesheet data found to export.',
  columns: [
    { label: 'Employee Number', value: (r) => r.empNo },
    { label: 'Employee Name', value: (r) => r.empName },
    { label: 'Shift', value: (r) => r.shift },
    { label: 'Attendance Date', value: (r) => dash(dMY(r.attDate)) },
    { label: 'Check In', value: (r) => r.checkIn },
    { label: 'Punch In', value: (r) => r.punchIn },
    { label: 'Check Out', value: (r) => r.checkOut },
    { label: 'Punch Out', value: (r) => r.punchOut },
    { label: 'Total Minutes', value: (r) => r.totalMinutes },
    { label: 'Early', value: (r) => r.early },
    { label: 'Late', value: (r) => r.late },
    { label: 'Overtime', value: (r) => r.overtime },
    { label: 'Absence', value: (r) => r.absence },
  ],
});

/**
 * @param {object} deps
 * @param {import('express').Router} deps.router
 * @param {Function} deps.authorize
 * @param {{ employees: object, absences: object, timesheet: object }} deps.repositories
 */
export function registerListReportRoutes({ router, authorize, repositories }) {
  registerReportRoutes({
    router,
    authorize,
    path: '/employees',
    permissions: {
      view: PERMISSIONS.EMPLOYEE_DETAILS_VIEW,
      export: PERMISSIONS.EMPLOYEE_DETAILS_EXPORT,
    },
    filters: employeeFilters,
    repository: repositories.employees,
    csv: EMPLOYEE_EXPORT,
  });
  registerReportRoutes({
    router,
    authorize,
    path: '/absences',
    permissions: { view: PERMISSIONS.ABSENCES_VIEW, export: PERMISSIONS.ABSENCES_EXPORT },
    filters: absenceFilters,
    repository: repositories.absences,
    csv: ABSENCE_EXPORT,
  });
  registerReportRoutes({
    router,
    authorize,
    path: '/timesheet',
    permissions: { view: PERMISSIONS.TIMESHEET_VIEW, export: PERMISSIONS.TIMESHEET_EXPORT },
    filters: timesheetFilters,
    repository: repositories.timesheet,
    csv: TIMESHEET_EXPORT,
  });
}
