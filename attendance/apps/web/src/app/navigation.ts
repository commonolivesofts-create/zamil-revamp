// The attendance menu, kept in the CI3 groups (views/includes/__sidebar.php) and paths so users
// find everything where they expect it. `phase` is the README phase that rebuilds the page;
// pages not rebuilt yet open a "planned" notice instead of fake data. `permission` lists the
// Security Administration permissions that open the page (any one is enough); none means every
// user of the attendance system (ATTENDANCE.HUB:VIEW).
import { hasAny, PERMISSIONS as P, type Permission } from '@attendance/shared';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: string;
  phase: number;
  permission?: readonly Permission[];
}

export interface NavSection {
  id: string;
  label: string;
  icon: string;
  items: readonly NavItem[];
}

export const NAVIGATION: readonly NavSection[] = [
  {
    id: 'main',
    label: 'Main',
    icon: 'layout-dashboard',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        path: '/',
        icon: 'layout-dashboard',
        phase: 6,
        permission: [P.DASHBOARD_VIEW],
      },
      { id: 'manager', label: 'Manager View', path: '/manager', icon: 'users-round', phase: 7 },
      {
        id: 'leave-requests',
        label: 'Leave & Requests',
        path: '/leave-requests',
        icon: 'calendar-check',
        phase: 7,
        permission: [P.LEAVE_REQUESTS_VIEW],
      },
      {
        id: 'shifts',
        label: 'Shifts',
        path: '/shifts',
        icon: 'clock',
        phase: 3,
        permission: [P.SHIFTS_VIEW],
      },
      {
        id: 'shift-details',
        label: 'Sub Shifts',
        path: '/shift-details',
        icon: 'calendar-range',
        phase: 3,
        permission: [P.SHIFTS_VIEW],
      },
      {
        id: 'timetable',
        label: 'TimeTable',
        path: '/timetable',
        icon: 'calendar-clock',
        phase: 3,
        permission: [P.TIMETABLES_VIEW],
      },
      {
        id: 'occasion',
        label: 'Occasion',
        path: '/occasion',
        icon: 'party-popper',
        phase: 3,
        permission: [P.OCCASIONS_VIEW],
      },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: 'chart-column',
    items: [
      {
        id: 'daily-attendance',
        label: 'Daily Attendance',
        path: '/daily-attendance',
        icon: 'fingerprint',
        phase: 7,
        permission: [P.DAILY_ATTENDANCE_VIEW],
      },
      {
        id: 'alerts-exceptions',
        label: 'Alerts & Exceptions',
        path: '/alerts-exceptions',
        icon: 'triangle-alert',
        phase: 6,
        permission: [P.ALERTS_VIEW],
      },
      {
        id: 'employee-details',
        label: 'Employee Details',
        path: '/report/employee-details',
        icon: 'id-card',
        phase: 2,
        permission: [P.EMPLOYEE_DETAILS_VIEW],
      },
      {
        id: 'absence',
        label: 'Absence',
        path: '/report/absence',
        icon: 'calendar-x',
        phase: 2,
        permission: [P.ABSENCES_VIEW],
      },
      {
        id: 'attendance-card',
        label: 'Attendance Card',
        path: '/report/attendance-card',
        icon: 'contact-round',
        phase: 4,
        permission: [P.ATTENDANCE_CARD_VIEW],
      },
      {
        id: 'timesheet',
        label: 'Timesheet',
        path: '/report/timesheet',
        icon: 'sheet',
        phase: 6,
        permission: [P.TIMESHEET_VIEW],
      },
      {
        id: 'payroll-file',
        label: 'Payroll File',
        path: '/report/payroll-file',
        icon: 'banknote',
        phase: 6,
        permission: [P.PAYROLL_FILE_VIEW],
      },
    ],
  },
  {
    id: 'contractors',
    label: 'Contractors',
    icon: 'hard-hat',
    items: [
      {
        id: 'contractor',
        label: 'Contractors',
        path: '/contractor',
        icon: 'building',
        phase: 8,
        permission: [P.CONTRACTORS_VIEW],
      },
      {
        id: 'contractor-employees',
        label: 'Contractor Employees',
        path: '/contractor/employees',
        icon: 'users',
        phase: 8,
        permission: [P.CONTRACTORS_VIEW],
      },
      {
        id: 'contractor-summary',
        label: 'Contractor Summary',
        path: '/report/contractor-summary',
        icon: 'clipboard-list',
        phase: 8,
        permission: [P.CONTRACTOR_SUMMARY_VIEW],
      },
    ],
  },
  {
    id: 'interface',
    label: 'Interface & Jobs',
    icon: 'arrow-left-right',
    items: [
      {
        id: 'interface',
        label: 'Attendance Interface',
        path: '/interface',
        icon: 'upload',
        phase: 4,
        permission: [P.ATTENDANCE_CARD_UPLOAD, P.PROCESSING_RUN],
      },
    ],
  },
  {
    id: 'planning',
    label: 'Planning',
    icon: 'list-checks',
    items: [
      {
        id: 'function-feature',
        label: 'Function & Feature',
        path: '/function-feature',
        icon: 'list-checks',
        phase: 2,
      },
    ],
  },
];

/** Pages rebuilt so far (README phase table). */
export const BUILT_PAGES = new Set([
  'employee-details',
  'absence',
  'function-feature',
  'shifts',
  'shift-details',
  'timetable',
  'occasion',
  'attendance-card',
  'interface',
  'dashboard',
  'timesheet',
  'payroll-file',
  'alerts-exceptions',
  'daily-attendance',
  'leave-requests',
  'manager',
  'contractor',
  'contractor-employees',
  'contractor-summary',
]);

export const ALL_NAV_ITEMS: readonly NavItem[] = NAVIGATION.flatMap((section) => section.items);

/** May the holder of these permissions open the page? */
export const navAllowed = (item: NavItem, permissions: readonly string[]): boolean =>
  !item.permission || hasAny(permissions, item.permission);

/** The menu without the pages the user may not open (and without sections left empty). */
export function allowedNavigation(permissions: readonly string[]): NavSection[] {
  return NAVIGATION.map((section) => ({
    ...section,
    items: section.items.filter((item) => navAllowed(item, permissions)),
  })).filter((section) => section.items.length > 0);
}

export function findNavItem(pathname: string): NavItem | undefined {
  return ALL_NAV_ITEMS.find((item) => item.path === pathname);
}

export function sectionOf(pathname: string): NavSection | undefined {
  // Sub-pages (e.g. /shift-details/<uuid>) belong to their parent menu item.
  return NAVIGATION.find((section) =>
    section.items.some(
      (item) =>
        item.path === pathname || (item.path !== '/' && pathname.startsWith(`${item.path}/`)),
    ),
  );
}
