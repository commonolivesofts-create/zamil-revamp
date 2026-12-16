// Routes are derived from the navigation config: rebuilt pages load lazily, the others show the
// planned-phase notice. Every route sits behind single sign-on (AuthGate) inside the shell.
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { createBrowserRouter, Navigate } from 'react-router';
import { NotFound } from '../features/planned/NotFound';
import { PlannedPage } from '../features/planned/PlannedPage';
import { AppShell } from '../shell/AppShell';
import { AuthGate } from './AuthGate';
import { ALL_NAV_ITEMS } from './navigation';
import { PageGuard } from './PageGuard';

const ShiftWeekPage = lazy(() => import('../features/setup/ShiftWeekPage'));
const loadDashboard = () => import('../features/dashboard/DashboardPage');
// The dashboard is the landing page: fetch its chunk now, in parallel with AuthGate's /me call,
// instead of after sign-in resolves.
if (typeof window !== 'undefined' && window.location.pathname === '/') void loadDashboard();

const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  'employee-details': lazy(() => import('../features/employees/EmployeeDetailsPage')),
  absence: lazy(() => import('../features/absences/AbsencePage')),
  'function-feature': lazy(() => import('../features/functionFeature/FunctionFeaturePage')),
  shifts: lazy(() => import('../features/setup/ShiftsPage')),
  'shift-details': lazy(() => import('../features/setup/SubShiftsPage')),
  timetable: lazy(() => import('../features/setup/TimetablePage')),
  occasion: lazy(() => import('../features/setup/OccasionsPage')),
  'attendance-card': lazy(() => import('../features/attendanceCard/AttendanceCardPage')),
  interface: lazy(() => import('../features/attendanceCard/InterfacePage')),
  dashboard: lazy(loadDashboard),
  timesheet: lazy(() => import('../features/timesheet/TimesheetPage')),
  'payroll-file': lazy(() => import('../features/payrollFile/PayrollFilePage')),
  'alerts-exceptions': lazy(() => import('../features/alerts/AlertsPage')),
  'daily-attendance': lazy(() => import('../features/dailyAttendance/DailyAttendancePage')),
  'leave-requests': lazy(() => import('../features/leaveRequests/LeaveRequestsPage')),
  manager: lazy(() => import('../features/manager/ManagerPage')),
  contractor: lazy(() => import('../features/contractors/ContractorsPage')),
  'contractor-employees': lazy(() => import('../features/contractors/ContractorEmployeesPage')),
  'contractor-summary': lazy(() => import('../features/contractors/ContractorSummaryPage')),
};

/** Old CI3 page URLs (routes.php entries and CodeIgniter auto-routed controllers) → new paths. */
const CI3_ALIASES: Record<string, string> = {
  '/dashboard': '/',
  '/employee_details': '/report/employee-details',
  '/absence': '/report/absence',
  '/attendance_card': '/report/attendance-card',
  '/processattendance': '/report/attendance-card',
  '/timesheet': '/report/timesheet',
  '/payroll_file': '/report/payroll-file',
  '/alerts_exceptions': '/alerts-exceptions',
  '/daily_attendance': '/daily-attendance',
  '/leave_request': '/leave-requests',
  '/shift_details': '/shift-details',
  '/shift-details/create': '/shift-details/manage',
  '/shifts/create': '/shifts',
  '/timetable/create': '/timetable',
  '/contractor/form': '/contractor',
  '/contractor/employees/form': '/contractor/employees',
  '/contractor/summary_index': '/report/contractor-summary',
  '/function_feature': '/function-feature',
};

/** The weekly sub-shift editor belongs to the Sub Shifts page and needs its permission. */
const SHIFT_DETAILS = ALL_NAV_ITEMS.find((item) => item.id === 'shift-details')!;

export const router = createBrowserRouter([
  {
    element: (
      <AuthGate>
        <AppShell />
      </AuthGate>
    ),
    children: [
      ...ALL_NAV_ITEMS.map((item) => {
        const Page = PAGES[item.id];
        return {
          path: item.path,
          element: (
            <PageGuard item={item}>{Page ? <Page /> : <PlannedPage item={item} />}</PageGuard>
          ),
        };
      }),
      {
        path: '/shift-details/manage',
        element: (
          <PageGuard item={SHIFT_DETAILS}>
            <ShiftWeekPage />
          </PageGuard>
        ),
      },
      {
        path: '/shift-details/:uuid',
        element: (
          <PageGuard item={SHIFT_DETAILS}>
            <ShiftWeekPage />
          </PageGuard>
        ),
      },
      // CI3 aliases (explicit and auto-routed controller URLs), so old bookmarks keep working.
      ...Object.entries(CI3_ALIASES).map(([path, to]) => ({
        path,
        element: <Navigate to={to} replace />,
      })),
      { path: '*', element: <NotFound /> },
    ],
  },
]);
