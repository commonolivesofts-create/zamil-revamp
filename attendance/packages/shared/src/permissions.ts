// ATTENDANCE permission keys, granted in Security Administration (Zamil RBAC). The catalogue is
// registered from client/src/config/registry/modules/attendance.module.js; keep the two in step
// (packages/shared/src/shared.test.ts checks this list against that file).
//
// Every page except the Manager View shows organisation-wide data, so each one needs its own
// permission. The Manager View is limited to the signed-in manager's own team (from the HCM
// hierarchy), so ATTENDANCE.HUB:VIEW is enough for it.

const key = <R extends string, A extends string>(resource: R, action: A) =>
  `ATTENDANCE.${resource}:${action}` as const;

export const PERMISSIONS = {
  HUB_VIEW: key('HUB', 'VIEW'),
  DASHBOARD_VIEW: key('DASHBOARD', 'VIEW'),
  LEAVE_REQUESTS_VIEW: key('LEAVE_REQUESTS', 'VIEW'),
  SHIFTS_VIEW: key('SHIFTS', 'VIEW'),
  SHIFTS_MANAGE: key('SHIFTS', 'MANAGE'),
  // Registered for the merged module (main server); the standalone app does not check it.
  SHIFTS_EXPORT: key('SHIFTS', 'EXPORT'),
  TIMETABLES_VIEW: key('TIMETABLES', 'VIEW'),
  TIMETABLES_MANAGE: key('TIMETABLES', 'MANAGE'),
  // Registered for the merged module (main server); the standalone app does not check it.
  TIMETABLES_EXPORT: key('TIMETABLES', 'EXPORT'),
  OCCASIONS_VIEW: key('OCCASIONS', 'VIEW'),
  OCCASIONS_MANAGE: key('OCCASIONS', 'MANAGE'),
  // Registered for the merged module (main server); the standalone app does not check it.
  OCCASIONS_EXPORT: key('OCCASIONS', 'EXPORT'),
  DAILY_ATTENDANCE_VIEW: key('DAILY_ATTENDANCE', 'VIEW'),
  DAILY_ATTENDANCE_EXPORT: key('DAILY_ATTENDANCE', 'EXPORT'),
  ALERTS_VIEW: key('ALERTS', 'VIEW'),
  ALERTS_EXPORT: key('ALERTS', 'EXPORT'),
  EMPLOYEE_DETAILS_VIEW: key('EMPLOYEE_DETAILS', 'VIEW'),
  EMPLOYEE_DETAILS_EXPORT: key('EMPLOYEE_DETAILS', 'EXPORT'),
  ABSENCES_VIEW: key('ABSENCES', 'VIEW'),
  ABSENCES_EXPORT: key('ABSENCES', 'EXPORT'),
  ATTENDANCE_CARD_VIEW: key('ATTENDANCE_CARD', 'VIEW'),
  ATTENDANCE_CARD_EXPORT: key('ATTENDANCE_CARD', 'EXPORT'),
  ATTENDANCE_CARD_UPLOAD: key('ATTENDANCE_CARD', 'UPLOAD'),
  TIMESHEET_VIEW: key('TIMESHEET', 'VIEW'),
  TIMESHEET_EXPORT: key('TIMESHEET', 'EXPORT'),
  PAYROLL_FILE_VIEW: key('PAYROLL_FILE', 'VIEW'),
  PAYROLL_FILE_EXPORT: key('PAYROLL_FILE', 'EXPORT'),
  PAYROLL_FILE_ADJUST: key('PAYROLL_FILE', 'ADJUST'),
  PROCESSING_RUN: key('PROCESSING', 'RUN'),
  CONTRACTORS_VIEW: key('CONTRACTORS', 'VIEW'),
  CONTRACTORS_MANAGE: key('CONTRACTORS', 'MANAGE'),
  CONTRACTORS_EXPORT: key('CONTRACTORS', 'EXPORT'),
  CONTRACTOR_SUMMARY_VIEW: key('CONTRACTOR_SUMMARY', 'VIEW'),
  CONTRACTOR_SUMMARY_EXPORT: key('CONTRACTOR_SUMMARY', 'EXPORT'),
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/** Reason sent with a 403 when the caller lacks a function permission. */
export const MISSING_PERMISSION = 'MISSING_PERMISSION';

/** Deny by default: true only when every key is held. */
export function hasAll(held: readonly string[] | undefined, required: readonly string[]): boolean {
  if (!held) return false;
  return required.every((p) => held.includes(p));
}

/** True when at least one key is held. */
export function hasAny(held: readonly string[] | undefined, options: readonly string[]): boolean {
  if (!held) return false;
  return options.some((p) => held.includes(p));
}
