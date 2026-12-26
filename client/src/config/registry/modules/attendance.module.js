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
// Contractors have their own switch (decision D5): the in-app pages write the ADW-owned contractor
// tables, which go live only after their DDL and the one-time copy from EBS
// (server/database-changes/20261224_attendance_contractors_adw). Until then (production; TEST is
// done) the standalone app's Contractor Registration link stays, even with the rest of the module switched on.
const CONTRACTORS_SWITCH = Object.freeze({ env: 'VITE_FEATURE_ATTENDANCE_CONTRACTORS' })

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
          replacedBy: CONTRACTORS_SWITCH,
        },
        // Manager View: HUB:VIEW plus "manages someone" (checked by the server, 403 otherwise).
        page({
          id: 'att-manager',
          path: '/hr/attendance/manager',
          title: 'Manager View',
          icon: 'users-round',
          order: 607,
        }),
        // Function & Feature: static roadmap catalogue (CI3 /function_feature), HUB:VIEW only.
        page({
          id: 'att-function-feature',
          path: '/hr/attendance/function-feature',
          title: 'Function & Features',
          icon: 'layers',
          order: 633,
        }),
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
      navigation: [
        page({
          id: 'att-leave-requests',
          path: '/hr/attendance/leave-requests',
          title: 'Leave Requests',
          icon: 'calendar-check',
          order: 606,
        }),
      ],
    },
    {
      code: 'SHIFTS',
      name: 'Shifts and sub shifts',
      description: 'Shift setup. MANAGE adds, changes and deletes shifts and their weekly details.',
      actions: ['VIEW', 'MANAGE', 'EXPORT'],
      navigation: [
        page({
          id: 'att-shifts',
          path: '/hr/attendance/shifts',
          title: 'Shifts',
          icon: 'clock',
          order: 620,
        }),
        page({
          id: 'att-sub-shifts',
          path: '/hr/attendance/shift-details',
          title: 'Sub Shifts',
          icon: 'layers',
          order: 621,
          exact: true,
        }),
        page({
          id: 'att-shift-week-manage',
          path: '/hr/attendance/shift-details/manage',
          title: 'Manage sub shifts',
          icon: 'layers',
          order: 622,
          hidden: true,
        }),
        page({
          id: 'att-shift-week',
          path: '/hr/attendance/shift-details/:uuid',
          title: 'Shift weekly times',
          icon: 'layers',
          order: 623,
          hidden: true,
        }),
      ],
    },
    {
      code: 'TIMETABLES',
      name: 'Timetables',
      description: 'Employee timetables. MANAGE adds, changes and deletes them.',
      actions: ['VIEW', 'MANAGE', 'EXPORT'],
      navigation: [
        page({
          id: 'att-timetable',
          path: '/hr/attendance/timetable',
          title: 'Timetable',
          icon: 'calendar-range',
          order: 624,
        }),
      ],
    },
    {
      code: 'OCCASIONS',
      name: 'Occasions',
      description: 'Public holidays and occasions. MANAGE adds, changes and deletes them.',
      actions: ['VIEW', 'MANAGE', 'EXPORT'],
      navigation: [
        page({
          id: 'att-occasions',
          path: '/hr/attendance/occasions',
          title: 'Occasions',
          icon: 'party-popper',
          order: 625,
        }),
      ],
    },
    {
      code: 'DAILY_ATTENDANCE',
      name: 'Daily Attendance report',
      description: 'Punches of every employee for a day (EBS).',
      actions: ['VIEW', 'EXPORT'],
      navigation: [
        // Reads the ADW copy of the EBS biometric tables (D4-B); shows a "not available" notice
        // until that copy exists.
        page({
          id: 'att-daily-attendance',
          path: '/hr/attendance/daily-attendance',
          title: 'Daily Attendance',
          icon: 'fingerprint',
          order: 605,
        }),
      ],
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
      navigation: [
        page({
          id: 'att-attendance-card',
          path: '/hr/attendance/attendance-card',
          title: 'Attendance Card',
          icon: 'id-card',
          order: 630,
        }),
        // CI3 showed Interface for UPLOAD or PROCESSING:RUN; the registry has no "any of", so the
        // page needs UPLOAD and PROCESSING:RUN alone runs from the Attendance Card button.
        page({
          id: 'att-interface',
          path: '/hr/attendance/interface',
          title: 'Attendance Interface',
          icon: 'upload',
          order: 632,
          requiredAction: 'UPLOAD',
        }),
      ],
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
      navigation: [
        page({
          id: 'att-payroll-file',
          path: '/hr/attendance/payroll-file',
          title: 'Payroll File',
          icon: 'banknote',
          order: 631,
        }),
      ],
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
      navigation: [
        page({
          id: 'att-contractors',
          path: '/hr/attendance/contractors',
          title: 'Contractors',
          icon: 'hard-hat',
          order: 640,
          exact: true,
          enabledBy: CONTRACTORS_SWITCH,
        }),
        page({
          id: 'att-contractor-employees',
          path: '/hr/attendance/contractors/employees',
          title: 'Contractor Employees',
          icon: 'users',
          order: 641,
          enabledBy: CONTRACTORS_SWITCH,
        }),
      ],
    },
    {
      code: 'CONTRACTOR_SUMMARY',
      name: 'Contractor Summary report',
      description: 'Contractor attendance summary.',
      actions: ['VIEW', 'EXPORT'],
      navigation: [
        // Read only (contractor tables + the ADW copy of the EBS punches, D4-B), so it follows the
        // module's switch and not CONTRACTORS_SWITCH, which guards the pages that write.
        page({
          id: 'att-contractor-summary',
          path: '/hr/attendance/contractors/summary',
          title: 'Contractor Summary',
          icon: 'chart-column',
          order: 642,
        }),
      ],
    },
  ],
})
