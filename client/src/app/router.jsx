import AccountLockoutsPage from '../pages/AccountLockoutsPage.jsx'
import AuditDashboardPage from '../pages/AuditDashboardPage.jsx'
import { createBrowserRouter, Navigate } from 'react-router'
import {
  AppRouteAccess,
  GuestOnlyRoute,
  MfaChallengeRoute,
  ProtectedRoute,
  RootRedirect,
  TemplateDemoRoute,
} from '@/routes/RouteGuards.jsx'
import { orvexaDemoRoutes } from '@/config/orvexaRoutes.js'
import { implementedRoutes } from '@/config/appNavigation.js'
import {
  AdminLayout,
  AuthLayout,
  DashboardPage,
  PendingWorklistPage,
  DemoPage,
  LoginPage,
  ForgotPage,
  MfaChallengePage,
  MfaEnrollmentPage,
  MfaReplacementPage,
  PasswordSetupPage,
  PasswordResetPage,
  OfferAcceptPage,
  MfaRecoveryPage,
  ChangePasswordPage,
  UserAccountsPage,
  UserAccountDetailPage,
  RolesPage,
  RolePermissionsPage,
  UserRolesPage,
  UserRoleAssignmentsPage,
  PermissionCatalogPage,
  PermissionOverridesPage,
  UserOverridesPage,
  RecruitmentDashboardPage,
  TalentDashboardPage,
  RequisitionPage,
  RequisitionReportPage,
  InterviewPage,
  InterviewReportPage,
  InterviewSuggestionsPage,
  InterviewComparisonPage,
  OfferPage,
  OfferReportPage,
  OrientationPage,
  OrientationReportPage,
  OrientationActivitiesPage,
  ProbationPage,
  ProbationReportPage,
  EmployeeReportPage,
  RecordChangePage,
  RecordChangeRequestsPage,
  TransferPage,
  TransferReportPage,
  AppraisalPage,
  AppraisalReportPage,
  RewardPage,
  ThDashboardPage,
  AttDashboardPage,
  AttEmployeesPage,
  AttAbsencePage,
  AttTimesheetPage,
  AttAttendanceCardPage,
  AttPayrollFilePage,
  AttInterfacePage,
  AttFunctionFeaturePage,
  AttAlertsPage,
  AttLeaveRequestsPage,
  AttManagerPage,
  AttDailyAttendancePage,
  AttShiftsPage,
  AttSubShiftsPage,
  AttShiftWeekPage,
  AttTimetablePage,
  AttOccasionsPage,
  AttContractorsPage,
  AttContractorEmployeesPage,
  AttContractorSummaryPage,
  ThCatalogPage,
  ThCalendarPage,
  ThRequestsPage,
  ThNewRequestPage,
  ThRequestDetailPage,
  ThSkillsPage,
  ThAssessmentsPage,
  ThApprovalsPage,
  ThTeamPage,
  ThJsmPage,
  ThAttendancePage,
  ThExamsPage,
  ThSessionsPage,
  ThSetupPage,
  ThReportsPage,
  ThAuditPage,
  RewardReportPage,
  QualityDashboardPage,
  ToolTrialConsumptionPage,
  ToolTrialPage,
  ToolTrialReportPage,
  TrialPage,
  TrialReportPage,
  TrialConsumptionPage,
  ValidationPage,
  ValidationReportPage,
  ValidationConsumptionPage,
  IdeaPage,
  IdeaReportPage,
  ClearancePage,
  ClearanceReportPage,
  CharterPage,
  CharterReportPage,
  SurveyFormPage,
  SurveyReportPage,
  SurveyResponsesPage,
  SurveyCategoryReportPage,
  SalaryCertificatePage,
  MaterialDisposalReportPage,
  MaterialDisposalRecordPage,
  MaterialRecycleReportPage,
  MaterialRecycleRecordPage,
  OvertimeRequisitionReportPage,
  OvertimeRequisitionRecordPage,
  OvertimeRegisterPage,
  SalaryCertificateReportPage,
  BusinessVisaPage,
  BusinessVisaReportPage,
  WarningLetterPage,
  WarningLetterReportPage,
  TouristVisaPage,
  TouristVisaReportPage,
  BusinessVisaLetterPage,
  BusinessVisaLetterReportPage,
  WorkflowOverviewPage,
  FormRegistryPage,
  FormRegistrationPage,
  FormRecordPage,
  DataSourceRegistryPage,
  SourceVersionListPage,
  SourceVersionEditorPage,
  Wf2OverviewPage,
  Wf2NotificationsPage,
  Wf2FormsPage,
  Wf2FormPage,
  Wf2MappingPage,
  Wf2WorkflowsPage,
  Wf2WorkflowPage,
  Wf2TemplatesPage,
  Wf2TemplatePage,
  Wf2MyDelegationsPage,
  Wf2DelegationsPage,
  Wf2ProblemsPage,
  Wf2EmailsPage,
  Wf2MonitorPage,
  Wf2WorklistPage,
  Wf2RequestPage,
  DeniedPage,
  NotFoundPage,
  RouterShell,
  RouteErrorBoundary,
  RouteContentErrorBoundary,
  EhHomePage,
  EhExpensesPage,
  EhExpenseEntryPage,
  EhReportsPage,
  EhReportPage,
  EhStatusPage,
  EhApprovalsPage,
  EhAuditPage,
  EhAuditReportPage,
  EhPayablesPage,
  EhQuickPaysPage,
  EhReadinessPage,
  EhExpenseTypesPage,
  EhOptionsPage,
  EhAuditRulesPage,
  EhSetupHistoryPage,
  EhIntegrationsPage,
  EhMailPage,
  EhFusionPage,
} from '@/routes/RouteComponents.jsx'
import { LegacyEmployeeServicesRedirect } from '@/routes/LegacyEmployeeServicesRedirect.jsx'
import { attendanceLegacyRoutes } from '@/features/attendance/attendanceLegacyAliases.js'
import { expenseHubLegacyRoutes } from '@/features/expense-hub/expenseHubLegacyRoutes.js'

// Centralized route table. Application pages are declared in
// config/appNavigation.js and guarded by AppRouteAccess. Template demo entries
// are generated from the original navigation data and render only in the
// development preview.
// Only implemented pages are routed: a page whose registry entry is switched
// off (`enabledBy`) is left out of this build's route table.
const implementedRouteIds = new Set(implementedRoutes.map((route) => route.id))
const implementedOnly = (routes) =>
  routes.filter((route) => implementedRouteIds.has(route.handle.routeId))

export const router = createBrowserRouter([
  {
    element: <RouterShell />,
    errorElement: <RouteErrorBoundary />,
    children: [
      { index: true, element: <RootRedirect /> },
      {
        element: <GuestOnlyRoute />,
        children: [
          {
            element: <AuthLayout />,
            children: [
              { path: 'login', element: <LoginPage /> },
              { path: 'forgot-password', element: <ForgotPage /> },
            ],
          },
        ],
      },
      // Pages opened from e-mailed links: authorized by the link token, not by a
      // session, so they are reachable with or without one.
      {
        element: <AuthLayout />,
        children: [
          { path: 'password/setup', element: <PasswordSetupPage /> },
          { path: 'password/reset', element: <PasswordResetPage /> },
          { path: 'mfa/recovery', element: <MfaRecoveryPage /> },
          // Candidate accepts an employment offer from the e-mailed link.
          { path: 'offer/accept', element: <OfferAcceptPage /> },
        ],
      },
      {
        element: <MfaChallengeRoute />,
        children: [
          {
            element: <AuthLayout />,
            children: [
              { path: 'mfa/verify', element: <MfaChallengePage /> },
              { path: 'mfa/enroll', element: <MfaEnrollmentPage /> },
            ],
          },
        ],
      },
      {
        element: <ProtectedRoute />,
        children: [
          {
            element: <AdminLayout />,
            children: [
              {
                path: 'security/lockouts',
                errorElement: <RouteContentErrorBoundary />,
                element: <AccountLockoutsPage />,
              },
              {
                path: 'security/audit',
                errorElement: <RouteContentErrorBoundary />,
                element: <AuditDashboardPage />,
              },
              {
                // Each application page names its entry in config/appNavigation.js;
                // AppRouteAccess applies that entry's permission requirements.
                element: <AppRouteAccess />,
                errorElement: <RouteContentErrorBoundary />,
                children: implementedOnly([
                  {
                    path: 'dashboard',
                    handle: { routeId: 'dashboard' },
                    element: <DashboardPage />,
                  },
                  {
                    path: 'worklist/pending',
                    handle: { routeId: 'pending-worklist' },
                    element: <PendingWorklistPage />,
                  },
                  {
                    path: 'account/authenticator',
                    handle: { routeId: 'account-authenticator' },
                    element: <MfaReplacementPage />,
                  },
                  {
                    path: 'account/password',
                    handle: { routeId: 'account-password' },
                    element: <ChangePasswordPage />,
                  },
                  {
                    path: 'security/users',
                    handle: { routeId: 'user-accounts' },
                    element: <UserAccountsPage />,
                  },
                  {
                    path: 'security/users/:userId',
                    handle: { routeId: 'user-account' },
                    element: <UserAccountDetailPage />,
                  },
                  { path: 'security/roles', handle: { routeId: 'roles' }, element: <RolesPage /> },
                  {
                    path: 'security/role-permissions',
                    handle: { routeId: 'role-permissions' },
                    element: <RolePermissionsPage />,
                  },
                  {
                    path: 'security/user-roles',
                    handle: { routeId: 'user-roles' },
                    element: <UserRolesPage />,
                  },
                  {
                    path: 'security/user-roles/:userId',
                    handle: { routeId: 'user-role-assignments' },
                    element: <UserRoleAssignmentsPage />,
                  },
                  {
                    path: 'security/permission-catalog',
                    handle: { routeId: 'permission-catalog' },
                    element: <PermissionCatalogPage />,
                  },
                  {
                    path: 'security/permission-overrides',
                    handle: { routeId: 'permission-overrides' },
                    element: <PermissionOverridesPage />,
                  },
                  {
                    path: 'security/permission-overrides/:userId',
                    handle: { routeId: 'user-permission-overrides' },
                    element: <UserOverridesPage />,
                  },
                  {
                    path: 'hr/recruitment/dashboard',
                    handle: { routeId: 'hr-recruitment-dashboard' },
                    element: <RecruitmentDashboardPage />,
                  },
                  {
                    path: 'hr/talent-management/dashboard',
                    handle: { routeId: 'hr-talent-dashboard' },
                    element: <TalentDashboardPage />,
                  },
                  {
                    path: 'hr/recruitment/requisition',
                    handle: { routeId: 'hr-requisition' },
                    element: <RequisitionPage />,
                  },
                  {
                    path: 'hr/recruitment/requisition/report',
                    handle: { routeId: 'hr-requisition-report' },
                    element: <RequisitionReportPage />,
                  },
                  {
                    path: 'hr/recruitment/requisition/:requisitionId',
                    handle: { routeId: 'hr-requisition-record' },
                    element: <RequisitionPage />,
                  },
                  {
                    path: 'hr/recruitment/interview',
                    handle: { routeId: 'hr-interview' },
                    element: <InterviewPage />,
                  },
                  {
                    path: 'hr/recruitment/interview/report',
                    handle: { routeId: 'hr-interview-report' },
                    element: <InterviewReportPage />,
                  },
                  {
                    path: 'hr/recruitment/interview/suggestions',
                    handle: { routeId: 'hr-interview-suggestions' },
                    element: <InterviewSuggestionsPage />,
                  },
                  {
                    path: 'hr/recruitment/interview/compare',
                    handle: { routeId: 'hr-interview-compare' },
                    element: <InterviewComparisonPage />,
                  },
                  {
                    path: 'hr/recruitment/interview/:assessmentId',
                    handle: { routeId: 'hr-interview-record' },
                    element: <InterviewPage />,
                  },
                  {
                    path: 'hr/recruitment/offer',
                    handle: { routeId: 'hr-offer' },
                    element: <OfferPage />,
                  },
                  {
                    path: 'hr/recruitment/offer/report',
                    handle: { routeId: 'hr-offer-report' },
                    element: <OfferReportPage />,
                  },
                  {
                    path: 'hr/recruitment/offer/:offerId',
                    handle: { routeId: 'hr-offer-record' },
                    element: <OfferPage />,
                  },
                  {
                    path: 'hr/recruitment/orientation',
                    handle: { routeId: 'hr-orientation' },
                    element: <OrientationPage />,
                  },
                  {
                    path: 'hr/recruitment/orientation/report',
                    handle: { routeId: 'hr-orientation-report' },
                    element: <OrientationReportPage />,
                  },
                  {
                    path: 'hr/recruitment/orientation/activities',
                    handle: { routeId: 'hr-orientation-activities' },
                    element: <OrientationActivitiesPage />,
                  },
                  {
                    path: 'hr/recruitment/orientation/:scheduleId',
                    handle: { routeId: 'hr-orientation-record' },
                    element: <OrientationPage />,
                  },
                  {
                    path: 'hr/recruitment/probation-evaluation',
                    handle: { routeId: 'hr-probation' },
                    element: <ProbationPage />,
                  },
                  {
                    path: 'hr/recruitment/probation-evaluation/report',
                    handle: { routeId: 'hr-probation-report' },
                    element: <ProbationReportPage />,
                  },
                  {
                    path: 'hr/recruitment/probation-evaluation/:evaluationId',
                    handle: { routeId: 'hr-probation-record' },
                    element: <ProbationPage />,
                  },
                  {
                    path: 'hr/reports/employee',
                    handle: { routeId: 'hr-employee-report' },
                    element: <EmployeeReportPage />,
                  },
                  {
                    path: 'hr/employee-services/record-change',
                    handle: { routeId: 'hr-record-change' },
                    element: <RecordChangePage />,
                  },
                  {
                    path: 'hr/employee-services/record-change/requests',
                    handle: { routeId: 'hr-record-change-requests' },
                    element: <RecordChangeRequestsPage />,
                  },
                  {
                    path: 'hr/employee-services/record-change/:requestId',
                    handle: { routeId: 'hr-record-change-record' },
                    element: <RecordChangePage />,
                  },
                  {
                    path: 'hr/talent-management/transfer',
                    handle: { routeId: 'hr-transfer' },
                    element: <TransferPage />,
                  },
                  {
                    path: 'hr/talent-management/transfer/report',
                    handle: { routeId: 'hr-transfer-report' },
                    element: <TransferReportPage />,
                  },
                  {
                    path: 'hr/talent-management/transfer/:transferId',
                    handle: { routeId: 'hr-transfer-record' },
                    element: <TransferPage />,
                  },
                  {
                    path: 'hr/performance/appraisal',
                    handle: { routeId: 'hr-appraisal' },
                    element: <AppraisalPage />,
                  },
                  {
                    path: 'hr/performance/appraisal/report',
                    handle: { routeId: 'hr-appraisal-report' },
                    element: <AppraisalReportPage />,
                  },
                  {
                    path: 'hr/performance/appraisal/:appraisalId',
                    handle: { routeId: 'hr-appraisal-record' },
                    element: <AppraisalPage />,
                  },
                  {
                    path: 'hr/talent-management/reward-nomination',
                    handle: { routeId: 'hr-reward' },
                    element: <RewardPage />,
                  },
                  {
                    path: 'hr/talent-management/reward-nomination/report',
                    handle: { routeId: 'hr-reward-report' },
                    element: <RewardReportPage />,
                  },
                  {
                    path: 'hr/talent-management/reward-nomination/:nominationId',
                    handle: { routeId: 'hr-reward-record' },
                    element: <RewardPage />,
                  },
                  {
                    path: 'hr/attendance',
                    handle: { routeId: 'att-dashboard' },
                    element: <AttDashboardPage />,
                  },
                  {
                    path: 'hr/attendance/employee-details',
                    handle: { routeId: 'att-employee-details' },
                    element: <AttEmployeesPage />,
                  },
                  {
                    path: 'hr/attendance/absence',
                    handle: { routeId: 'att-absence' },
                    element: <AttAbsencePage />,
                  },
                  {
                    path: 'hr/attendance/timesheet',
                    handle: { routeId: 'att-timesheet' },
                    element: <AttTimesheetPage />,
                  },
                  {
                    path: 'hr/attendance/alerts-exceptions',
                    handle: { routeId: 'att-alerts' },
                    element: <AttAlertsPage />,
                  },
                  {
                    path: 'hr/attendance/leave-requests',
                    handle: { routeId: 'att-leave-requests' },
                    element: <AttLeaveRequestsPage />,
                  },
                  {
                    path: 'hr/attendance/manager',
                    handle: { routeId: 'att-manager' },
                    element: <AttManagerPage />,
                  },
                  {
                    path: 'hr/attendance/daily-attendance',
                    handle: { routeId: 'att-daily-attendance' },
                    element: <AttDailyAttendancePage />,
                  },
                  {
                    path: 'hr/attendance/attendance-card',
                    handle: { routeId: 'att-attendance-card' },
                    element: <AttAttendanceCardPage />,
                  },
                  {
                    path: 'hr/attendance/payroll-file',
                    handle: { routeId: 'att-payroll-file' },
                    element: <AttPayrollFilePage />,
                  },
                  {
                    path: 'hr/attendance/interface',
                    handle: { routeId: 'att-interface' },
                    element: <AttInterfacePage />,
                  },
                  {
                    path: 'hr/attendance/function-feature',
                    handle: { routeId: 'att-function-feature' },
                    element: <AttFunctionFeaturePage />,
                  },
                  {
                    path: 'hr/attendance/shifts',
                    handle: { routeId: 'att-shifts' },
                    element: <AttShiftsPage />,
                  },
                  {
                    path: 'hr/attendance/shift-details',
                    handle: { routeId: 'att-sub-shifts' },
                    element: <AttSubShiftsPage />,
                  },
                  {
                    path: 'hr/attendance/shift-details/manage',
                    handle: { routeId: 'att-shift-week-manage' },
                    element: <AttShiftWeekPage />,
                  },
                  {
                    path: 'hr/attendance/shift-details/:uuid',
                    handle: { routeId: 'att-shift-week' },
                    element: <AttShiftWeekPage />,
                  },
                  {
                    path: 'hr/attendance/timetable',
                    handle: { routeId: 'att-timetable' },
                    element: <AttTimetablePage />,
                  },
                  {
                    path: 'hr/attendance/occasions',
                    handle: { routeId: 'att-occasions' },
                    element: <AttOccasionsPage />,
                  },
                  {
                    path: 'hr/attendance/contractors',
                    handle: { routeId: 'att-contractors' },
                    element: <AttContractorsPage />,
                  },
                  {
                    path: 'hr/attendance/contractors/employees',
                    handle: { routeId: 'att-contractor-employees' },
                    element: <AttContractorEmployeesPage />,
                  },
                  {
                    path: 'hr/attendance/contractors/summary',
                    handle: { routeId: 'att-contractor-summary' },
                    element: <AttContractorSummaryPage />,
                  },
                  // Old CI3 attendance URLs under /hr/attendance (same flag and permission as
                  // the page each one opens).
                  ...attendanceLegacyRoutes((to) => <Navigate to={to} replace />),
                  {
                    path: 'hr/expense-hub',
                    handle: { routeId: 'eh-home' },
                    element: <EhHomePage />,
                  },
                  {
                    path: 'hr/expense-hub/expenses',
                    handle: { routeId: 'eh-expenses' },
                    element: <EhExpensesPage />,
                  },
                  {
                    path: 'hr/expense-hub/expenses/new',
                    handle: { routeId: 'eh-expense-new' },
                    element: <EhExpenseEntryPage />,
                  },
                  {
                    path: 'hr/expense-hub/expenses/:expenseId',
                    handle: { routeId: 'eh-expense' },
                    element: <EhExpenseEntryPage />,
                  },
                  {
                    path: 'hr/expense-hub/reports',
                    handle: { routeId: 'eh-reports' },
                    element: <EhReportsPage />,
                  },
                  {
                    path: 'hr/expense-hub/reports/:reportId',
                    handle: { routeId: 'eh-report' },
                    element: <EhReportPage />,
                  },
                  {
                    path: 'hr/expense-hub/status',
                    handle: { routeId: 'eh-status' },
                    element: <EhStatusPage />,
                  },
                  {
                    path: 'hr/expense-hub/approvals',
                    handle: { routeId: 'eh-approvals' },
                    element: <EhApprovalsPage />,
                  },
                  {
                    path: 'hr/expense-hub/audit',
                    handle: { routeId: 'eh-audit' },
                    element: <EhAuditPage />,
                  },
                  {
                    path: 'hr/expense-hub/audit/:reportId',
                    handle: { routeId: 'eh-audit-report' },
                    element: <EhAuditReportPage />,
                  },
                  {
                    path: 'hr/expense-hub/payables',
                    handle: { routeId: 'eh-payables' },
                    element: <EhPayablesPage />,
                  },
                  {
                    path: 'hr/expense-hub/quick-pays',
                    handle: { routeId: 'eh-quick-pays' },
                    element: <EhQuickPaysPage />,
                  },
                  {
                    path: 'hr/expense-hub/readiness',
                    handle: { routeId: 'eh-readiness' },
                    element: <EhReadinessPage />,
                  },
                  {
                    path: 'hr/expense-hub/setup/expense-types',
                    handle: { routeId: 'eh-setup-types' },
                    element: <EhExpenseTypesPage />,
                  },
                  {
                    path: 'hr/expense-hub/setup/options',
                    handle: { routeId: 'eh-setup-options' },
                    element: <EhOptionsPage />,
                  },
                  {
                    path: 'hr/expense-hub/setup/audit-rules',
                    handle: { routeId: 'eh-setup-audit-rules' },
                    element: <EhAuditRulesPage />,
                  },
                  {
                    path: 'hr/expense-hub/setup/history',
                    handle: { routeId: 'eh-setup-history' },
                    element: <EhSetupHistoryPage />,
                  },
                  {
                    path: 'hr/expense-hub/integrations',
                    handle: { routeId: 'eh-integrations' },
                    element: <EhIntegrationsPage />,
                  },
                  {
                    path: 'hr/expense-hub/dev/mail',
                    handle: { routeId: 'eh-dev-mail' },
                    element: <EhMailPage />,
                  },
                  {
                    path: 'hr/expense-hub/dev/fusion',
                    handle: { routeId: 'eh-dev-fusion' },
                    element: <EhFusionPage />,
                  },
                  // Pages that moved to Workflow Manager V2 and Security Administration.
                  ...expenseHubLegacyRoutes((to) => <Navigate to={to} replace />),
                  {
                    path: 'hr/training-hub',
                    handle: { routeId: 'th-dashboard' },
                    element: <ThDashboardPage />,
                  },
                  {
                    path: 'hr/training-hub/catalog',
                    handle: { routeId: 'th-catalog' },
                    element: <ThCatalogPage />,
                  },
                  {
                    path: 'hr/training-hub/calendar',
                    handle: { routeId: 'th-calendar' },
                    element: <ThCalendarPage />,
                  },
                  {
                    path: 'hr/training-hub/requests',
                    handle: { routeId: 'th-requests' },
                    element: <ThRequestsPage />,
                  },
                  {
                    path: 'hr/training-hub/requests/new',
                    handle: { routeId: 'th-request-new' },
                    element: <ThNewRequestPage />,
                  },
                  {
                    path: 'hr/training-hub/requests/:requestId',
                    handle: { routeId: 'th-request' },
                    element: <ThRequestDetailPage />,
                  },
                  {
                    path: 'hr/training-hub/skills',
                    handle: { routeId: 'th-skills' },
                    element: <ThSkillsPage />,
                  },
                  {
                    path: 'hr/training-hub/assessments',
                    handle: { routeId: 'th-assessments' },
                    element: <ThAssessmentsPage />,
                  },
                  {
                    path: 'hr/training-hub/approvals',
                    handle: { routeId: 'th-approvals' },
                    element: <ThApprovalsPage />,
                  },
                  {
                    path: 'hr/training-hub/team',
                    handle: { routeId: 'th-team' },
                    element: <ThTeamPage />,
                  },
                  {
                    path: 'hr/training-hub/jsm',
                    handle: { routeId: 'th-jsm' },
                    element: <ThJsmPage />,
                  },
                  {
                    path: 'hr/training-hub/attendance',
                    handle: { routeId: 'th-attendance' },
                    element: <ThAttendancePage />,
                  },
                  {
                    path: 'hr/training-hub/exams',
                    handle: { routeId: 'th-exams' },
                    element: <ThExamsPage />,
                  },
                  {
                    path: 'hr/training-hub/sessions',
                    handle: { routeId: 'th-sessions' },
                    element: <ThSessionsPage />,
                  },
                  {
                    path: 'hr/training-hub/setup',
                    handle: { routeId: 'th-setup' },
                    element: <ThSetupPage />,
                  },
                  {
                    path: 'hr/training-hub/reports',
                    handle: { routeId: 'th-reports' },
                    element: <ThReportsPage />,
                  },
                  {
                    path: 'hr/training-hub/audit',
                    handle: { routeId: 'th-audit' },
                    element: <ThAuditPage />,
                  },
                  {
                    path: 'quality-technical/dashboard',
                    handle: { routeId: 'qt-dashboard' },
                    element: <QualityDashboardPage />,
                  },
                  {
                    path: 'quality-technical/tool-trial',
                    handle: { routeId: 'qt-tool-trial' },
                    element: <ToolTrialPage />,
                  },
                  {
                    path: 'quality-technical/tool-trial/report',
                    handle: { routeId: 'qt-tool-trial-report' },
                    element: <ToolTrialReportPage />,
                  },
                  {
                    path: 'quality-technical/tool-trial/:recordId',
                    handle: { routeId: 'qt-tool-trial-record' },
                    element: <ToolTrialPage />,
                  },
                  {
                    path: 'quality-technical/tool-trial/:recordId/consumption',
                    handle: { routeId: 'qt-tool-trial-consumption' },
                    element: <ToolTrialConsumptionPage />,
                  },
                  {
                    path: 'quality-technical/trial',
                    handle: { routeId: 'qt-trial' },
                    element: <TrialPage />,
                  },
                  {
                    path: 'quality-technical/trial/report',
                    handle: { routeId: 'qt-trial-report' },
                    element: <TrialReportPage />,
                  },
                  {
                    path: 'quality-technical/trial/:recordId',
                    handle: { routeId: 'qt-trial-record' },
                    element: <TrialPage />,
                  },
                  {
                    path: 'quality-technical/trial/:recordId/consumption',
                    handle: { routeId: 'qt-trial-consumption' },
                    element: <TrialConsumptionPage />,
                  },
                  {
                    path: 'quality-technical/validation',
                    handle: { routeId: 'qt-validation' },
                    element: <ValidationPage />,
                  },
                  {
                    path: 'quality-technical/validation/report',
                    handle: { routeId: 'qt-validation-report' },
                    element: <ValidationReportPage />,
                  },
                  {
                    path: 'quality-technical/validation/:recordId',
                    handle: { routeId: 'qt-validation-record' },
                    element: <ValidationPage />,
                  },
                  {
                    path: 'quality-technical/validation/:recordId/consumption',
                    handle: { routeId: 'qt-validation-consumption' },
                    element: <ValidationConsumptionPage />,
                  },
                  {
                    path: 'hr/employee-services/ideas',
                    handle: { routeId: 'hr-idea' },
                    element: <IdeaPage />,
                  },
                  {
                    path: 'hr/employee-services/ideas/report',
                    handle: { routeId: 'hr-idea-report' },
                    element: <IdeaReportPage />,
                  },
                  {
                    path: 'hr/employee-services/ideas/:ideaId',
                    handle: { routeId: 'hr-idea-record' },
                    element: <IdeaPage />,
                  },
                  {
                    path: 'hr/talent-management/record-change',
                    handle: { routeId: 'hr-record-change' },
                    element: (
                      <LegacyEmployeeServicesRedirect to="/hr/employee-services/record-change" />
                    ),
                  },
                  {
                    path: 'hr/talent-management/record-change/requests',
                    handle: { routeId: 'hr-record-change-requests' },
                    element: (
                      <LegacyEmployeeServicesRedirect to="/hr/employee-services/record-change/requests" />
                    ),
                  },
                  {
                    path: 'hr/talent-management/record-change/:requestId',
                    handle: { routeId: 'hr-record-change-record' },
                    element: (
                      <LegacyEmployeeServicesRedirect
                        to="/hr/employee-services/record-change"
                        param="requestId"
                      />
                    ),
                  },
                  {
                    path: 'hr/talent-management/ideas',
                    handle: { routeId: 'hr-idea' },
                    element: <LegacyEmployeeServicesRedirect to="/hr/employee-services/ideas" />,
                  },
                  {
                    path: 'hr/talent-management/ideas/report',
                    handle: { routeId: 'hr-idea-report' },
                    element: (
                      <LegacyEmployeeServicesRedirect to="/hr/employee-services/ideas/report" />
                    ),
                  },
                  {
                    path: 'hr/talent-management/ideas/:ideaId',
                    handle: { routeId: 'hr-idea-record' },
                    element: (
                      <LegacyEmployeeServicesRedirect
                        to="/hr/employee-services/ideas"
                        param="ideaId"
                      />
                    ),
                  },
                  {
                    path: 'hr/talent-management/clearance',
                    handle: { routeId: 'hr-clearance' },
                    element: <ClearancePage />,
                  },
                  {
                    path: 'hr/talent-management/clearance/report',
                    handle: { routeId: 'hr-clearance-report' },
                    element: <ClearanceReportPage />,
                  },
                  {
                    path: 'hr/talent-management/clearance/:clearanceId',
                    handle: { routeId: 'hr-clearance-record' },
                    element: <ClearancePage />,
                  },
                  {
                    path: 'hr/talent-management/project-charter',
                    handle: { routeId: 'hr-charter' },
                    element: <CharterPage />,
                  },
                  {
                    path: 'hr/talent-management/project-charter/report',
                    handle: { routeId: 'hr-charter-report' },
                    element: <CharterReportPage />,
                  },
                  {
                    path: 'hr/talent-management/project-charter/:charterId',
                    handle: { routeId: 'hr-charter-record' },
                    element: <CharterPage />,
                  },
                  {
                    path: 'hr/employee-services/survey',
                    handle: { routeId: 'hr-survey-form' },
                    element: <SurveyFormPage />,
                  },
                  {
                    path: 'hr/reports/survey',
                    handle: { routeId: 'hr-survey-report' },
                    element: <SurveyReportPage />,
                  },
                  {
                    path: 'hr/reports/survey/responses',
                    handle: { routeId: 'hr-survey-responses' },
                    element: <SurveyResponsesPage />,
                  },
                  {
                    path: 'hr/reports/survey/categories',
                    handle: { routeId: 'hr-survey-categories' },
                    element: <SurveyCategoryReportPage />,
                  },
                  {
                    path: 'hr/talent-management/salary-certificate',
                    handle: { routeId: 'hr-salary-certificate' },
                    element: <SalaryCertificatePage />,
                  },
                  {
                    path: 'production-planning/material-disposal',
                    handle: { routeId: 'material-disposal' },
                    element: <MaterialDisposalRecordPage />,
                  },
                  {
                    path: 'production-planning/material-disposal/report',
                    handle: { routeId: 'material-disposal-report' },
                    element: <MaterialDisposalReportPage />,
                  },
                  {
                    path: 'production-planning/material-disposal/:headerId',
                    handle: { routeId: 'material-disposal-record' },
                    element: <MaterialDisposalRecordPage />,
                  },
                  {
                    path: 'production-planning/material-recycle',
                    handle: { routeId: 'material-recycle' },
                    element: <MaterialRecycleRecordPage />,
                  },
                  {
                    path: 'production-planning/material-recycle/report',
                    handle: { routeId: 'material-recycle-report' },
                    element: <MaterialRecycleReportPage />,
                  },
                  {
                    path: 'production-planning/material-recycle/:headerId',
                    handle: { routeId: 'material-recycle-record' },
                    element: <MaterialRecycleRecordPage />,
                  },
                  {
                    path: 'production-planning/overtime-requisition',
                    handle: { routeId: 'overtime-requisition' },
                    element: <OvertimeRequisitionRecordPage />,
                  },
                  {
                    path: 'production-planning/overtime-requisition/report',
                    handle: { routeId: 'overtime-requisition-report' },
                    element: <OvertimeRequisitionReportPage />,
                  },
                  {
                    path: 'production-planning/overtime-requisition/:headerId',
                    handle: { routeId: 'overtime-requisition-record' },
                    element: <OvertimeRequisitionRecordPage />,
                  },
                  {
                    path: 'production-planning/overtime-register',
                    handle: { routeId: 'overtime-register' },
                    element: <OvertimeRegisterPage />,
                  },
                  {
                    path: 'hr/talent-management/salary-certificate/report',
                    handle: { routeId: 'hr-salary-certificate-report' },
                    element: <SalaryCertificateReportPage />,
                  },
                  {
                    path: 'hr/talent-management/salary-certificate/:certificateId',
                    handle: { routeId: 'hr-salary-certificate-record' },
                    element: <SalaryCertificatePage />,
                  },
                  {
                    path: 'hr/letters/business-visa',
                    handle: { routeId: 'hr-business-visa' },
                    element: <BusinessVisaPage />,
                  },
                  {
                    path: 'hr/letters/business-visa/report',
                    handle: { routeId: 'hr-business-visa-report' },
                    element: <BusinessVisaReportPage />,
                  },
                  {
                    path: 'hr/letters/business-visa/:requestId',
                    handle: { routeId: 'hr-business-visa-record' },
                    element: <BusinessVisaPage />,
                  },
                  {
                    path: 'hr/letters/warning-letter',
                    handle: { routeId: 'hr-warning-letter' },
                    element: <WarningLetterPage />,
                  },
                  {
                    path: 'hr/letters/warning-letter/report',
                    handle: { routeId: 'hr-warning-letter-report' },
                    element: <WarningLetterReportPage />,
                  },
                  {
                    path: 'hr/letters/warning-letter/:letterId',
                    handle: { routeId: 'hr-warning-letter-record' },
                    element: <WarningLetterPage />,
                  },
                  {
                    path: 'hr/letters/tourist-visa',
                    handle: { routeId: 'hr-tourist-visa' },
                    element: <TouristVisaPage />,
                  },
                  {
                    path: 'hr/letters/tourist-visa/report',
                    handle: { routeId: 'hr-tourist-visa-report' },
                    element: <TouristVisaReportPage />,
                  },
                  {
                    path: 'hr/letters/tourist-visa/:letterId',
                    handle: { routeId: 'hr-tourist-visa-record' },
                    element: <TouristVisaPage />,
                  },
                  {
                    path: 'hr/letters/business-visa-letter',
                    handle: { routeId: 'hr-business-visa-letter' },
                    element: <BusinessVisaLetterPage />,
                  },
                  {
                    path: 'hr/letters/business-visa-letter/report',
                    handle: { routeId: 'hr-business-visa-letter-report' },
                    element: <BusinessVisaLetterReportPage />,
                  },
                  {
                    path: 'hr/letters/business-visa-letter/:letterId',
                    handle: { routeId: 'hr-business-visa-letter-record' },
                    element: <BusinessVisaLetterPage />,
                  },
                  {
                    path: 'workflow-manager',
                    handle: { routeId: 'workflow-manager' },
                    element: <WorkflowOverviewPage />,
                  },
                  {
                    path: 'workflow-manager/forms',
                    handle: { routeId: 'workflow-forms' },
                    element: <FormRegistryPage />,
                  },
                  {
                    path: 'workflow-manager/forms/new',
                    handle: { routeId: 'workflow-form-new' },
                    element: <FormRegistrationPage />,
                  },
                  {
                    path: 'workflow-manager/forms/:formId',
                    handle: { routeId: 'workflow-form' },
                    element: <FormRecordPage />,
                  },
                  {
                    path: 'workflow-manager/data-sources',
                    handle: { routeId: 'workflow-data-sources' },
                    element: <DataSourceRegistryPage />,
                  },
                  {
                    path: 'workflow-manager/data-sources/:sourceId/mapping-versions',
                    handle: { routeId: 'workflow-source-versions' },
                    element: <SourceVersionListPage />,
                  },
                  {
                    path: 'workflow-manager/data-sources/:sourceId/mapping-versions/new',
                    handle: { routeId: 'workflow-source-version-new' },
                    element: <SourceVersionEditorPage />,
                  },
                  {
                    path: 'workflow-manager/data-sources/:sourceId/mapping-versions/:versionId',
                    handle: { routeId: 'workflow-source-version' },
                    element: <SourceVersionEditorPage />,
                  },
                  {
                    path: 'workflow-manager-v2',
                    handle: { routeId: 'wf2-overview' },
                    element: <Wf2OverviewPage />,
                  },
                  {
                    path: 'notifications',
                    handle: { routeId: 'notifications' },
                    element: <Wf2NotificationsPage />,
                  },
                  {
                    path: 'workflow-manager-v2/forms',
                    handle: { routeId: 'wf2-forms' },
                    element: <Wf2FormsPage />,
                  },
                  {
                    path: 'workflow-manager-v2/forms/new',
                    handle: { routeId: 'wf2-form-new' },
                    element: <Wf2FormPage />,
                  },
                  {
                    path: 'workflow-manager-v2/forms/:formId',
                    handle: { routeId: 'wf2-form' },
                    element: <Wf2FormPage />,
                  },
                  {
                    path: 'workflow-manager-v2/forms/:formId/mapping',
                    handle: { routeId: 'wf2-form-mapping' },
                    element: <Wf2MappingPage />,
                  },
                  {
                    path: 'workflow-manager-v2/workflows',
                    handle: { routeId: 'wf2-workflows' },
                    element: <Wf2WorkflowsPage />,
                  },
                  {
                    path: 'workflow-manager-v2/workflows/:workflowId',
                    handle: { routeId: 'wf2-workflow' },
                    element: <Wf2WorkflowPage />,
                  },
                  {
                    path: 'workflow-manager-v2/templates',
                    handle: { routeId: 'wf2-templates' },
                    element: <Wf2TemplatesPage />,
                  },
                  {
                    path: 'workflow-manager-v2/templates/:templateId',
                    handle: { routeId: 'wf2-template' },
                    element: <Wf2TemplatePage />,
                  },
                  {
                    path: 'workflow-manager-v2/my-delegations',
                    handle: { routeId: 'wf2-my-delegations' },
                    element: <Wf2MyDelegationsPage />,
                  },
                  {
                    path: 'workflow-manager-v2/delegations',
                    handle: { routeId: 'wf2-delegations' },
                    element: <Wf2DelegationsPage />,
                  },
                  {
                    path: 'workflow-manager-v2/problems',
                    handle: { routeId: 'wf2-problems' },
                    element: <Wf2ProblemsPage />,
                  },
                  {
                    path: 'workflow-manager-v2/emails',
                    handle: { routeId: 'wf2-emails' },
                    element: <Wf2EmailsPage />,
                  },
                  {
                    path: 'workflow-manager-v2/monitor',
                    handle: { routeId: 'wf2-monitor' },
                    element: <Wf2MonitorPage />,
                  },
                  {
                    path: 'workflow-manager-v2/worklist',
                    handle: { routeId: 'wf2-worklist' },
                    element: <Wf2WorklistPage />,
                  },
                  {
                    path: 'workflow-manager-v2/requests/:instanceId',
                    handle: { routeId: 'wf2-request' },
                    element: <Wf2RequestPage />,
                  },
                ]),
              },
              {
                element: <TemplateDemoRoute />,
                children: orvexaDemoRoutes.map(({ path }) => ({
                  path: path.slice(1),
                  element: <DemoPage />,
                })),
              },
            ],
          },
        ],
      },
      { path: '403', element: <DeniedPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
