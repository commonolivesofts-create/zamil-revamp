// Attendance System: the React + Node app in attendance/ (http://localhost:7388/ in development),
// on the same sign-in. Security Administration decides who may open it: the hub's backend reads
// the caller's ATTENDANCE permissions from GET /api/v1/access-control/me/hub-context
// (packages/hub-kit) and refuses everyone without ATTENDANCE.HUB:VIEW. Each page that shows
// organisation-wide data needs its own permission below; the Manager View (own team only) needs
// HUB:VIEW alone. Keep in step with attendance/packages/shared/src/permissions.ts (a test checks).
// Register with `npm run db:rbac-register -- --target=TEST --module=ATTENDANCE`
// (docs/server/rbac-hubs.md). The frozen CI3 app (zamil-attendance/) remains a fallback URL.
import { defineModule } from '../defineModule.js'

export default defineModule({
  code: 'ATTENDANCE',
  name: 'Attendance System',
  description: 'Daily attendance, timesheets, shifts, leave, contractors and the payroll file.',
  displayOrder: 0,
  resources: [
    {
      code: 'HUB',
      name: 'Attendance System access',
      description:
        'Open the Attendance System. Every other Attendance permission also needs this one.',
      actions: ['VIEW'],
      navigation: [
        {
          id: 'attendance-system',
          type: 'external',
          href: { env: 'VITE_EXTERNAL_ATTENDANCE_SYSTEM' },
          title: 'Attendance System',
          icon: 'calendar-clock',
          group: 'human-resources',
          order: 998,
        },
        {
          id: 'attendance-contractor-registration',
          type: 'external',
          href: { env: 'VITE_EXTERNAL_ATTENDANCE_SYSTEM', path: '/contractor' },
          title: 'Contractor Registration',
          icon: 'user-plus',
          group: 'human-resources',
          subgroup: 'hr-employee-services',
          order: 145,
        },
      ],
    },
    {
      code: 'DASHBOARD',
      name: 'Dashboard',
      description: 'Organisation-wide attendance overview.',
      actions: ['VIEW'],
    },
    {
      code: 'LEAVE_REQUESTS',
      name: 'Leave & Requests',
      description: 'Leave requests of every employee.',
      actions: ['VIEW'],
    },
    {
      code: 'SHIFTS',
      name: 'Shifts and sub shifts',
      description: 'Shift setup. MANAGE adds, changes and deletes shifts and their weekly details.',
      actions: ['VIEW', 'MANAGE'],
    },
    {
      code: 'TIMETABLES',
      name: 'Timetables',
      description: 'Employee timetables. MANAGE adds, changes and deletes them.',
      actions: ['VIEW', 'MANAGE'],
    },
    {
      code: 'OCCASIONS',
      name: 'Occasions',
      description: 'Public holidays and occasions. MANAGE adds, changes and deletes them.',
      actions: ['VIEW', 'MANAGE'],
    },
    {
      code: 'DAILY_ATTENDANCE',
      name: 'Daily Attendance report',
      description: 'Punches of every employee for a day (EBS).',
      actions: ['VIEW', 'EXPORT'],
    },
    {
      code: 'ALERTS',
      name: 'Alerts & Exceptions report',
      description: 'Late, early, absent and overtime exceptions.',
      actions: ['VIEW', 'EXPORT'],
    },
    {
      code: 'EMPLOYEE_DETAILS',
      name: 'Employee Details report',
      description: 'The employee master list.',
      actions: ['VIEW', 'EXPORT'],
    },
    {
      code: 'ABSENCES',
      name: 'Absence report',
      description: 'Absences of every employee.',
      actions: ['VIEW', 'EXPORT'],
    },
    {
      code: 'ATTENDANCE_CARD',
      name: 'Attendance Card',
      description: 'Attendance card report. UPLOAD imports punch files (Attendance Interface).',
      actions: ['VIEW', 'EXPORT', 'UPLOAD'],
    },
    {
      code: 'TIMESHEET',
      name: 'Timesheet report',
      description: 'Processed attendance sheet.',
      actions: ['VIEW', 'EXPORT'],
    },
    {
      code: 'PAYROLL_FILE',
      name: 'Payroll File',
      description: 'Payroll figures. ADJUST saves payroll adjustments.',
      actions: ['VIEW', 'EXPORT', 'ADJUST'],
    },
    {
      code: 'PROCESSING',
      name: 'Attendance processing',
      description: 'Run attendance processing for departments or employees.',
      actions: ['RUN'],
    },
    {
      code: 'CONTRACTORS',
      name: 'Contractors and contractor employees',
      description: 'MANAGE adds, changes and deletes contractors and their employees.',
      actions: ['VIEW', 'MANAGE', 'EXPORT'],
    },
    {
      code: 'CONTRACTOR_SUMMARY',
      name: 'Contractor Summary report',
      description: 'Contractor attendance summary.',
      actions: ['VIEW', 'EXPORT'],
    },
  ],
})
