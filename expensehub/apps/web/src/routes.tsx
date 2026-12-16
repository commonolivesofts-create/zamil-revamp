// UI-UX §4 routes. Every signed-in route sits in the app shell behind <RequireAuth>; role-only
// pages also check the nav model (the API checks again on every request).
import { lazy, type ComponentType } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { RequireAuth, RequireNav } from './components/auth/RequireAuth';
import { AppShell } from './components/shell/AppShell';
import { LoginPage } from './features/auth/LoginPage';
import { ResetPage } from './features/auth/ResetPage';
import { NotFoundPage } from './features/errors/NotFoundPage';
import { HomePage } from './features/home/HomePage';
import { SetupLayout } from './features/setup/SetupLayout';

/**
 * Pages load on first visit, so the first screen downloads only the shell, sign-in and home page.
 * AppShell's <Suspense> shows a skeleton while a page's chunk arrives.
 */
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(async () => ({ default: (await load())[name] }));
}

const ApprovalsPage = page(() => import('./features/approvals/ApprovalsPage'), 'ApprovalsPage');
const AuditQueuePage = page(() => import('./features/audit/AuditQueuePage'), 'AuditQueuePage');
const AuditWorkspacePage = page(
  () => import('./features/audit/AuditWorkspacePage'),
  'AuditWorkspacePage',
);
const ExpenseEntryPage = page(
  () => import('./features/expenses/ExpenseEntryPage'),
  'ExpenseEntryPage',
);
const ExpensesPage = page(() => import('./features/expenses/ExpensesPage'), 'ExpensesPage');
const IntegrationsPage = page(
  () => import('./features/integrations/IntegrationsPage'),
  'IntegrationsPage',
);
const ApprovalRulesPage = page(
  () => import('./features/setup/ApprovalRulesPage'),
  'ApprovalRulesPage',
);
const AuditRulesPage = page(() => import('./features/setup/AuditRulesPage'), 'AuditRulesPage');
const ExpenseTypesPage = page(
  () => import('./features/setup/ExpenseTypesPage'),
  'ExpenseTypesPage',
);
const HistoryPage = page(() => import('./features/setup/HistoryPage'), 'HistoryPage');
const OptionsPage = page(() => import('./features/setup/OptionsPage'), 'OptionsPage');
const PayablesPage = page(() => import('./features/payables/PayablesPage'), 'PayablesPage');
const QuickPaysPage = page(() => import('./features/payables/QuickPaysPage'), 'QuickPaysPage');
const ClaimStatusPage = page(() => import('./features/reports/ClaimStatusPage'), 'ClaimStatusPage');
const ReportsPage = page(() => import('./features/reports/ReportsPage'), 'ReportsPage');
const PrerequisitesPage = page(
  () => import('./features/setup/PrerequisitesPage'),
  'PrerequisitesPage',
);
const RolesPage = page(() => import('./features/setup/RolesPage'), 'RolesPage');
const StatusPage = page(() => import('./features/system/StatusPage'), 'StatusPage');

// D-33: the dev Mail page exists only in dev builds.
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: '/dev/mail',
        lazy: async () => ({ Component: (await import('./features/dev/MailPage')).MailPage }),
      },
    ]
  : [];

export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/reset', element: <ResetPage /> },
  ...devRoutes,
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'expenses', element: <ExpensesPage /> },
          { path: 'expenses/new', element: <ExpenseEntryPage /> },
          { path: 'expenses/:id', element: <ExpenseEntryPage /> },
          { path: 'reports', element: <ReportsPage /> },
          { path: 'reports/:id', element: <ReportsPage /> },
          { path: 'status', element: <ClaimStatusPage /> },
          {
            path: 'approvals',
            element: (
              <RequireNav id="approvals">
                <ApprovalsPage />
              </RequireNav>
            ),
          },
          {
            path: 'audit',
            element: (
              <RequireNav id="audit">
                <AuditQueuePage />
              </RequireNav>
            ),
          },
          // Not nav-guarded: under D-34 an auditor may be a supervisor without the Accountant
          // role; the API allows only the open audit step's assignee to act.
          { path: 'audit/:id', element: <AuditWorkspacePage /> },
          {
            path: 'finance/payables',
            element: (
              <RequireNav id="payables">
                <PayablesPage />
              </RequireNav>
            ),
          },
          {
            path: 'finance/quick-pays',
            element: (
              <RequireNav id="quickPays">
                <QuickPaysPage />
              </RequireNav>
            ),
          },
          // D-36: the dev Fusion simulator lives in the app shell, dev builds only.
          ...(import.meta.env.DEV
            ? [
                {
                  path: 'dev/fusion',
                  lazy: async () => ({
                    Component: (await import('./features/dev/FusionSimulatorPage'))
                      .FusionSimulatorPage,
                  }),
                },
              ]
            : []),
          {
            path: 'setup',
            element: (
              <RequireNav id="setup">
                <SetupLayout />
              </RequireNav>
            ),
            children: [
              { index: true, element: <Navigate to="expense-types" replace /> },
              { path: 'expense-types', element: <ExpenseTypesPage /> },
              { path: 'approval-rules', element: <ApprovalRulesPage /> },
              { path: 'audit-rules', element: <AuditRulesPage /> },
              { path: 'options', element: <OptionsPage /> },
              { path: 'roles', element: <RolesPage /> },
              { path: 'history', element: <HistoryPage /> },
            ],
          },
          {
            path: 'admin/prerequisites',
            element: (
              <RequireNav id="prerequisites">
                <PrerequisitesPage />
              </RequireNav>
            ),
          },
          {
            path: 'admin/integrations',
            element: (
              <RequireNav id="integrations">
                <IntegrationsPage />
              </RequireNav>
            ),
          },
          {
            path: 'system/status',
            element: (
              <RequireNav id="systemStatus">
                <StatusPage />
              </RequireNav>
            ),
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
