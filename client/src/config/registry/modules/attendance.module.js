// Attendance System: the React + Node app in attendance/ (http://localhost:7388/ in development),
// on the same sign-in. Security Administration decides who may open it: the hub's backend reads
// the caller's ATTENDANCE permissions from GET /api/v1/access-control/me/hub-context
// (packages/hub-kit) and refuses everyone without ATTENDANCE.HUB:VIEW. Each page that shows
// organisation-wide data needs its own permission below; the Manager View (own team only) needs
// HUB:VIEW alone. Keep in step with attendance/packages/shared/src/permissions.ts (a test checks).
// Register with `npm run db:rbac-register -- --target=TEST --module=ATTENDANCE`
// (docs/server/rbac-hubs.md). The frozen CI3 app (zamil-attendance/) remains a fallback URL.
import { defineModule } from '../defineModule.js'

// The standalone app's links: hidden while the merged module below is switched on, so the sidebar
// never shows both.
const REPLACED_BY = Object.freeze({ env: 'VITE_FEATURE_ATTENDANCE_MODULE' })

// The merged module (Phase 2 of the Attendance merge): the same pages as React routes in this
// app, on /api/v1/attendance. Switched by VITE_FEATURE_ATTENDANCE_MODULE; at cutover also unset
// VITE_EXTERNAL_ATTENDANCE_SYSTEM so the standalone app's links disappear.
const page = (entry) => ({
  group: 'human-resources',
  subgroup: 'hr-attendance',
  enabledBy: { env: 'VITE_FEATURE_ATTENDANCE_MODULE' },
  ...entry,
})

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
          replacedBy: REPLACED_BY,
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
          replacedBy: REPLACED_BY,
        },
      ],
    },
    {
      code: 'DASHBOARD',
      name: 'Dashboard',
      description: 'Organisation-wide attendance overview.',
      actions: ['VIEW'],
      navigation: [
        page({
          id: 'att-dashboard',
          path: '/hr/attendance',
          title: 'Attendance dashboard',
          icon: 'layout-dashboard',
          order: 600,
          exact: true,
        }),
      ],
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
      description:
        'Shift setup. MANAGE adds, changes and deletes shifts and their weekly details; EXPORT downloads the list.',
      actions: ['VIEW', 'MANAGE', 'EXPORT'],
    },
    {
      code: 'TIMETABLES',
      name: 'Timetables',
      description:
        'Employee timetables. MANAGE adds, changes and deletes them; EXPORT downloads the list.',
      actions: ['VIEW', 'MANAGE', 'EXPORT'],
    },
    {
      code: 'OCCASIONS',
      name: 'Occasions',
      description:
        'Public holidays and occasions. MANAGE adds, changes and deletes them; EXPORT downloads the list.',
      actions: ['VIEW', 'MANAGE', 'EXPORT'],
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
      navigation: [
        page({
          id: 'att-alerts',
          path: '/hr/attendance/alerts-exceptions',
          title: 'Alerts & exceptions',
          icon: 'triangle-alert',
          order: 604,
        }),
      ],
    },
    {
      code: 'EMPLOYEE_DETAILS',
      name: 'Employee Details report',
      description: 'The employee master list.',
      actions: ['VIEW', 'EXPORT'],
      navigation: [
        page({
          id: 'att-employee-details',
          path: '/hr/attendance/employee-details',
          title: 'Employee details',
          icon: 'id-card',
          order: 601,
        }),
      ],
    },
    {
      code: 'ABSENCES',
      name: 'Absence report',
      description: 'Absences of every employee.',
      actions: ['VIEW', 'EXPORT'],
      navigation: [
        page({
          id: 'att-absence',
          path: '/hr/attendance/absence',
          title: 'Absence',
          icon: 'calendar-x',
          order: 602,
        }),
      ],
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
      navigation: [
        page({
          id: 'att-timesheet',
          path: '/hr/attendance/timesheet',
          title: 'Timesheet',
          icon: 'clock',
          order: 603,
        }),
      ],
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
