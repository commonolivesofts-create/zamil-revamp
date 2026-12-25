// ATTENDANCE permission keys, granted in Security Administration (central RBAC). The catalogue is
// registered from client/src/config/registry/modules/attendance.module.js; keep the two in step
// (tests/attendance-module.test.js checks). Ported from attendance/packages/shared permissions.ts,
// plus SHIFTS/TIMETABLES/OCCASIONS:EXPORT (their exports used the VIEW key in the standalone app).

export const MODULE_CODE = 'ATTENDANCE';

/**
 * @param {string} resource
 * @param {string} action
 * @returns {Readonly<{ resource: string, action: string, key: string }>}
 */
const permission = (resource, action) =>
  Object.freeze({
    resource: `${MODULE_CODE}.${resource}`,
    action,
    key: `${MODULE_CODE}.${resource}:${action}`,
  });

export const PERMISSIONS = Object.freeze({
  HUB_VIEW: permission('HUB', 'VIEW'),
  DASHBOARD_VIEW: permission('DASHBOARD', 'VIEW'),
  LEAVE_REQUESTS_VIEW: permission('LEAVE_REQUESTS', 'VIEW'),
  SHIFTS_VIEW: permission('SHIFTS', 'VIEW'),
  SHIFTS_MANAGE: permission('SHIFTS', 'MANAGE'),
  SHIFTS_EXPORT: permission('SHIFTS', 'EXPORT'),
  TIMETABLES_VIEW: permission('TIMETABLES', 'VIEW'),
  TIMETABLES_MANAGE: permission('TIMETABLES', 'MANAGE'),
  TIMETABLES_EXPORT: permission('TIMETABLES', 'EXPORT'),
  OCCASIONS_VIEW: permission('OCCASIONS', 'VIEW'),
  OCCASIONS_MANAGE: permission('OCCASIONS', 'MANAGE'),
  OCCASIONS_EXPORT: permission('OCCASIONS', 'EXPORT'),
  DAILY_ATTENDANCE_VIEW: permission('DAILY_ATTENDANCE', 'VIEW'),
  DAILY_ATTENDANCE_EXPORT: permission('DAILY_ATTENDANCE', 'EXPORT'),
  ALERTS_VIEW: permission('ALERTS', 'VIEW'),
  ALERTS_EXPORT: permission('ALERTS', 'EXPORT'),
  EMPLOYEE_DETAILS_VIEW: permission('EMPLOYEE_DETAILS', 'VIEW'),
  EMPLOYEE_DETAILS_EXPORT: permission('EMPLOYEE_DETAILS', 'EXPORT'),
  ABSENCES_VIEW: permission('ABSENCES', 'VIEW'),
  ABSENCES_EXPORT: permission('ABSENCES', 'EXPORT'),
  ATTENDANCE_CARD_VIEW: permission('ATTENDANCE_CARD', 'VIEW'),
  ATTENDANCE_CARD_EXPORT: permission('ATTENDANCE_CARD', 'EXPORT'),
  ATTENDANCE_CARD_UPLOAD: permission('ATTENDANCE_CARD', 'UPLOAD'),
  TIMESHEET_VIEW: permission('TIMESHEET', 'VIEW'),
  TIMESHEET_EXPORT: permission('TIMESHEET', 'EXPORT'),
  PAYROLL_FILE_VIEW: permission('PAYROLL_FILE', 'VIEW'),
  PAYROLL_FILE_EXPORT: permission('PAYROLL_FILE', 'EXPORT'),
  PAYROLL_FILE_ADJUST: permission('PAYROLL_FILE', 'ADJUST'),
  PROCESSING_RUN: permission('PROCESSING', 'RUN'),
  CONTRACTORS_VIEW: permission('CONTRACTORS', 'VIEW'),
  CONTRACTORS_MANAGE: permission('CONTRACTORS', 'MANAGE'),
  CONTRACTORS_EXPORT: permission('CONTRACTORS', 'EXPORT'),
  CONTRACTOR_SUMMARY_VIEW: permission('CONTRACTOR_SUMMARY', 'VIEW'),
  CONTRACTOR_SUMMARY_EXPORT: permission('CONTRACTOR_SUMMARY', 'EXPORT'),
});

/** List pages: CI3 default page size, and the request limits (as the standalone app). */
export const DEFAULT_PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 100;
export const MAX_PAGE = 100_000;

/** Alerts & Exceptions: CI3 page size and overtime threshold (minutes). */
export const ALERTS_PAGE_SIZE = 15;
export const ALERTS_OVERTIME_THRESHOLD = 120;
export const ALERT_TYPES = Object.freeze([
  'missing_punch',
  'same_punch',
  'missing_shift',
  'missing_occasion',
  'high_overtime',
  'missing_timetable',
]);
export const ALERT_SEVERITIES = Object.freeze(['high', 'medium', 'low']);

/** Dashboard figures are shared by every user for this long (the CI3 app writes the same tables). */
export const DASHBOARD_CACHE_TTL_MS = 60_000;
