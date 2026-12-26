import { lazy as reactLazy } from 'react'
import { Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router'
import GlobalErrorScreen from '@/components/feedback/GlobalErrorScreen.jsx'
import { findAppRoute } from '@/config/appNavigation.js'
import { orvexaDemoRoutes } from '@/config/orvexaRoutes.js'
import { templateDemosAvailable } from '@/config/authRouting.js'
import useAuth from '@/features/auth/useAuth.js'

// A lazy page that can also start its chunk download ahead of rendering
// (`Page.preload()`); App.jsx uses it to fetch the current URL's page while the
// session is still being restored. import() is cached, so a repeat call is free.
const lazy = (load) => Object.assign(reactLazy(load), { preload: load })

// React components live outside router.jsx so that Fast Refresh can safely
// distinguish component exports from the router configuration export.
// Keep the small shared layouts available before session restoration finishes;
// only feature pages need route chunks.
export { default as AdminLayout } from '@/layouts/AdminLayout.jsx'
export { default as AuthLayout } from '@/layouts/AuthLayout.jsx'
export const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage.jsx'))
export const PendingWorklistPage = lazy(() => import('@/features/worklist/PendingWorklistPage.jsx'))
export const DemoPage = lazy(() =>
  import('@/pages/PhasePages.jsx').then((mod) => ({ default: mod.DemoUnconvertedPage })),
)
export const LoginPage = lazy(() => import('@/pages/auth/LoginPage.jsx'))
export const ForgotPage = lazy(() => import('@/pages/auth/ForgotPasswordPage.jsx'))
export const MfaChallengePage = lazy(() => import('@/pages/auth/MfaChallengePage.jsx'))
export const MfaEnrollmentPage = lazy(() => import('@/pages/auth/MfaEnrollmentPage.jsx'))
export const MfaReplacementPage = lazy(() => import('@/pages/auth/MfaReplacementPage.jsx'))
export const PasswordSetupPage = lazy(() => import('@/pages/auth/PasswordSetupPage.jsx'))
export const PasswordResetPage = lazy(() => import('@/pages/auth/PasswordResetPage.jsx'))
export const OfferAcceptPage = lazy(() => import('@/pages/offer/OfferAcceptPage.jsx'))
export const MfaRecoveryPage = lazy(() => import('@/pages/auth/MfaRecoveryPage.jsx'))
export const ChangePasswordPage = lazy(() => import('@/pages/auth/ChangePasswordPage.jsx'))
// Security administration (Stage 3).
export const UserAccountsPage = lazy(
  () => import('@/features/security-administration/pages/UserAccountsPage.jsx'),
)
export const UserAccountDetailPage = lazy(
  () => import('@/features/security-administration/pages/UserAccountDetailPage.jsx'),
)
export const RolesPage = lazy(
  () => import('@/features/security-administration/pages/RolesPage.jsx'),
)
export const RolePermissionsPage = lazy(
  () => import('@/features/security-administration/pages/RolePermissionsPage.jsx'),
)
export const UserRolesPage = lazy(
  () => import('@/features/security-administration/pages/UserRolesPage.jsx'),
)
export const UserRoleAssignmentsPage = lazy(
  () => import('@/features/security-administration/pages/UserRoleAssignmentsPage.jsx'),
)
export const PermissionCatalogPage = lazy(
  () => import('@/features/security-administration/pages/PermissionCatalogPage.jsx'),
)
export const PermissionOverridesPage = lazy(
  () => import('@/features/security-administration/pages/PermissionOverridesPage.jsx'),
)
export const UserOverridesPage = lazy(
  () => import('@/features/security-administration/pages/UserOverridesPage.jsx'),
)
// HR recruitment forms and employee reports.
export const RecruitmentDashboardPage = lazy(
  () => import('@/features/hr/recruitment/recruitment-dashboard/RecruitmentDashboardPage.jsx'),
)
// Talent Management overview (appraisals, nominations and TrainingHub figures).
export const TalentDashboardPage = lazy(
  () => import('@/features/hr/talent-management/talent-dashboard/TalentDashboardPage.jsx'),
)
export const RequisitionPage = lazy(
  () => import('@/features/hr/recruitment/personnel-requisition/RequisitionPage.jsx'),
)
export const RequisitionReportPage = lazy(
  () => import('@/features/hr/recruitment/personnel-requisition/RequisitionReportPage.jsx'),
)
export const InterviewPage = lazy(
  () => import('@/features/hr/recruitment/interview-assessment/InterviewPage.jsx'),
)
export const InterviewReportPage = lazy(
  () => import('@/features/hr/recruitment/interview-assessment/InterviewReportPage.jsx'),
)
export const InterviewSuggestionsPage = lazy(
  () => import('@/features/hr/recruitment/interview-assessment/HiringSuggestionsPage.jsx'),
)
export const InterviewComparisonPage = lazy(
  () => import('@/features/hr/recruitment/interview-assessment/InterviewComparisonPage.jsx'),
)
export const OfferPage = lazy(
  () => import('@/features/hr/recruitment/employment-offer/OfferPage.jsx'),
)
export const OfferReportPage = lazy(
  () => import('@/features/hr/recruitment/employment-offer/OfferReportPage.jsx'),
)
export const OrientationPage = lazy(
  () => import('@/features/hr/recruitment/orientation-training/OrientationPage.jsx'),
)
export const OrientationReportPage = lazy(
  () => import('@/features/hr/recruitment/orientation-training/OrientationReportPage.jsx'),
)
export const OrientationActivitiesPage = lazy(
  () => import('@/features/hr/recruitment/orientation-training/OrientationActivitiesPage.jsx'),
)
export const ProbationPage = lazy(
  () => import('@/features/hr/recruitment/probation-evaluation/ProbationPage.jsx'),
)
export const ProbationReportPage = lazy(
  () => import('@/features/hr/recruitment/probation-evaluation/ProbationReportPage.jsx'),
)
export const EmployeeReportPage = lazy(
  () => import('@/features/hr/reports/employee-report/EmployeeReportPage.jsx'),
)

// HR employee services.
export const RecordChangePage = lazy(
  () => import('@/features/hr/employee-services/personal-status-change/RecordChangePage.jsx'),
)
export const RecordChangeRequestsPage = lazy(
  () =>
    import('@/features/hr/employee-services/personal-status-change/RecordChangeRequestsPage.jsx'),
)
export const TransferPage = lazy(
  () => import('@/features/hr/employee-services/transfer-request/TransferPage.jsx'),
)
export const TransferReportPage = lazy(
  () => import('@/features/hr/employee-services/transfer-request/TransferReportPage.jsx'),
)
export const AppraisalPage = lazy(
  () => import('@/features/hr/talent-management/performance-appraisal/AppraisalPage.jsx'),
)
export const AppraisalReportPage = lazy(
  () => import('@/features/hr/talent-management/performance-appraisal/AppraisalReportPage.jsx'),
)
export const RewardPage = lazy(
  () => import('@/features/hr/talent-management/reward-nomination/RewardPage.jsx'),
)
export const RewardReportPage = lazy(
  () => import('@/features/hr/talent-management/reward-nomination/RewardReportPage.jsx'),
)
export const QualityDashboardPage = lazy(
  () => import('@/features/quality-technical/dashboard/QualityDashboardPage.jsx'),
)
export const ToolTrialPage = lazy(
  () => import('@/features/quality-technical/new-tool-trial/ToolTrialPage.jsx'),
)
export const ToolTrialReportPage = lazy(
  () => import('@/features/quality-technical/new-tool-trial/ToolTrialReportPage.jsx'),
)
export const ToolTrialConsumptionPage = lazy(
  () => import('@/features/quality-technical/new-tool-trial/ToolTrialConsumptionPage.jsx'),
)
export const TrialPage = lazy(
  () => import('@/features/quality-technical/trial-request/TrialPage.jsx'),
)
export const TrialReportPage = lazy(
  () => import('@/features/quality-technical/trial-request/TrialReportPage.jsx'),
)
export const TrialConsumptionPage = lazy(
  () => import('@/features/quality-technical/trial-request/TrialConsumptionPage.jsx'),
)
export const ValidationPage = lazy(
  () => import('@/features/quality-technical/validation-request/ValidationPage.jsx'),
)
export const ValidationReportPage = lazy(
  () => import('@/features/quality-technical/validation-request/ValidationReportPage.jsx'),
)
export const ValidationConsumptionPage = lazy(
  () => import('@/features/quality-technical/validation-request/ValidationConsumptionPage.jsx'),
)
export const IdeaPage = lazy(
  () => import('@/features/hr/employee-services/share-an-idea/IdeaPage.jsx'),
)
export const IdeaReportPage = lazy(
  () => import('@/features/hr/employee-services/share-an-idea/IdeaReportPage.jsx'),
)
export const ClearancePage = lazy(
  () => import('@/features/hr/employee-services/employee-clearance/ClearancePage.jsx'),
)
export const ClearanceReportPage = lazy(
  () => import('@/features/hr/employee-services/employee-clearance/ClearanceReportPage.jsx'),
)
export const CharterPage = lazy(
  () => import('@/features/hr/employee-services/project-charter/CharterPage.jsx'),
)
export const CharterReportPage = lazy(
  () => import('@/features/hr/employee-services/project-charter/CharterReportPage.jsx'),
)
export const SurveyFormPage = lazy(
  () => import('@/features/hr/employee-services/employee-survey/SurveyFormPage.jsx'),
)
export const SurveyReportPage = lazy(
  () => import('@/features/hr/reports/survey-report/SurveyReportPage.jsx'),
)
export const SurveyCategoryReportPage = lazy(
  () => import('@/features/hr/reports/survey-report/SurveyCategoryReportPage.jsx'),
)
export const SurveyResponsesPage = lazy(
  () => import('@/features/hr/reports/survey-report/SurveyResponsesPage.jsx'),
)
export const SalaryCertificatePage = lazy(
  () => import('@/features/hr/letters/salary-certificate/SalaryCertificatePage.jsx'),
)
export const MaterialDisposalRecordPage = lazy(
  () => import('@/features/production-planning/MaterialDisposalRecordPage.jsx'),
)
export const MaterialDisposalReportPage = lazy(
  () => import('@/features/production-planning/MaterialDisposalReportPage.jsx'),
)
export const MaterialRecycleRecordPage = lazy(
  () => import('@/features/production-planning/MaterialRecycleRecordPage.jsx'),
)
export const MaterialRecycleReportPage = lazy(
  () => import('@/features/production-planning/MaterialRecycleReportPage.jsx'),
)
export const OvertimeRequisitionRecordPage = lazy(
  () => import('@/features/production-planning/overtime/OvertimeRecordPage.jsx'),
)
export const OvertimeRequisitionReportPage = lazy(
  () => import('@/features/production-planning/overtime/OvertimeReportPage.jsx'),
)
export const OvertimeRegisterPage = lazy(
  () => import('@/features/production-planning/OvertimeRegisterPage.jsx'),
)
export const SalaryCertificateReportPage = lazy(
  () => import('@/features/hr/letters/salary-certificate/SalaryCertificateReportPage.jsx'),
)
export const BusinessVisaPage = lazy(
  () => import('@/features/hr/letters/business-visa-request/BusinessVisaPage.jsx'),
)
export const BusinessVisaReportPage = lazy(
  () => import('@/features/hr/letters/business-visa-request/BusinessVisaReportPage.jsx'),
)
export const WarningLetterPage = lazy(
  () => import('@/features/hr/letters/warning-letter/WarningLetterPage.jsx'),
)
export const WarningLetterReportPage = lazy(
  () => import('@/features/hr/letters/warning-letter/WarningLetterReportPage.jsx'),
)
export const TouristVisaPage = lazy(
  () => import('@/features/hr/letters/tourist-visa-letter/TouristVisaPage.jsx'),
)
export const TouristVisaReportPage = lazy(
  () => import('@/features/hr/letters/tourist-visa-letter/TouristVisaReportPage.jsx'),
)
export const BusinessVisaLetterPage = lazy(
  () => import('@/features/hr/letters/business-visa-letter/BusinessVisaLetterPage.jsx'),
)
export const BusinessVisaLetterReportPage = lazy(
  () => import('@/features/hr/letters/business-visa-letter/BusinessVisaLetterReportPage.jsx'),
)
export const WorkflowOverviewPage = lazy(
  () => import('@/features/workflow-manager/pages/WorkflowOverviewPage.jsx'),
)
export const FormRegistryPage = lazy(
  () => import('@/features/workflow-manager/pages/FormRegistryPage.jsx'),
)
export const FormRegistrationPage = lazy(
  () => import('@/features/workflow-manager/pages/FormRegistrationPage.jsx'),
)
export const FormRecordPage = lazy(
  () => import('@/features/workflow-manager/pages/FormRecordPage.jsx'),
)
export const DataSourceRegistryPage = lazy(
  () => import('@/features/workflow-manager/pages/DataSourceRegistryPage.jsx'),
)
export const SourceVersionListPage = lazy(
  () => import('@/features/workflow-manager/pages/SourceVersionListPage.jsx'),
)
export const SourceVersionEditorPage = lazy(
  () => import('@/features/workflow-manager/pages/SourceVersionEditorPage.jsx'),
)
// Workflow Manager V2 (separate workstream; see docs/workflow-manager-v2/).
export const Wf2OverviewPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2OverviewPage.jsx'),
)
export const Wf2NotificationsPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2NotificationsPage.jsx'),
)
export const Wf2FormsPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2FormsPage.jsx'),
)
export const Wf2FormPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2FormPage.jsx'),
)
export const Wf2WorkflowsPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2WorkflowsPage.jsx'),
)
export const Wf2WorkflowPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2WorkflowPage.jsx'),
)
export const Wf2TemplatesPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2TemplatesPage.jsx'),
)
export const Wf2TemplatePage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2TemplatePage.jsx'),
)
export const Wf2MyDelegationsPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2MyDelegationsPage.jsx'),
)
export const Wf2DelegationsPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2DelegationsPage.jsx'),
)
export const Wf2ProblemsPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2ProblemsPage.jsx'),
)
export const Wf2WorklistPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2WorklistPage.jsx'),
)
export const Wf2RequestPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2RequestPage.jsx'),
)
export const Wf2EmailsPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2EmailsPage.jsx'),
)
export const Wf2MonitorPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2MonitorPage.jsx'),
)
export const Wf2MappingPage = lazy(
  () => import('@/features/workflow-manager-v2/pages/Wf2MappingPage.jsx'),
)
export const DeniedPage = lazy(() =>
  import('@/pages/PhasePages.jsx').then((mod) => ({ default: mod.AccessDeniedPage })),
)
export const AccessUnavailablePage = lazy(() =>
  import('@/pages/PhasePages.jsx').then((mod) => ({ default: mod.AccessUnavailablePage })),
)
export const NotFoundPage = lazy(() =>
  import('@/pages/PhasePages.jsx').then((mod) => ({ default: mod.NotFoundPage })),
)

function RouteAnnouncement() {
  const { pathname } = useLocation()
  const { status } = useAuth()
  const labels = {
    '/': 'Redirecting',
    '/login': 'Sign in',
    '/forgot-password': 'Reset your password',
    '/password/setup': 'Set up your password',
    '/password/reset': 'Choose a new password',
    '/mfa/recovery': 'Recover your authenticator',
    '/mfa/verify': 'Verify your sign-in',
    '/mfa/enroll': 'Set up your authenticator',
    '/403': 'Access denied',
  }
  // Application pages are named by the shared navigation configuration.
  const match = findAppRoute(pathname)
  const appRoute = match?.implemented ? match : null
  const demo = orvexaDemoRoutes.find((item) => item.path === pathname)
  const demoName = demo && templateDemosAvailable(status) ? demo.label : null
  const pageName = labels[pathname] || appRoute?.label || demoName || 'Page not found'
  return (
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      Page: {pageName}
    </p>
  )
}

export function RouterShell() {
  return (
    <>
      <Outlet />
      <RouteAnnouncement />
      <ScrollRestoration />
    </>
  )
}

export function RouteErrorBoundary() {
  const location = useLocation()
  const navigate = useNavigate()
  const retry = () =>
    navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: { ...location.state, __routeRetry: Date.now() },
    })
  return <GlobalErrorScreen inline onRetry={retry} />
}

export function RouteContentErrorBoundary() {
  const location = useLocation()
  const navigate = useNavigate()
  const retry = () => {
    navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: { ...location.state, __routeRetry: Date.now() },
    })
  }
  return <GlobalErrorScreen inline onRetry={retry} />
}
// Attendance (merged module; routes exist only while VITE_FEATURE_ATTENDANCE_MODULE is on).
export const AttDashboardPage = lazy(
  () => import('@/features/attendance/pages/AttDashboardPage.jsx'),
)
export const AttEmployeesPage = lazy(
  () => import('@/features/attendance/pages/AttEmployeesPage.jsx'),
)
export const AttAbsencePage = lazy(() => import('@/features/attendance/pages/AttAbsencePage.jsx'))
export const AttTimesheetPage = lazy(
  () => import('@/features/attendance/pages/AttTimesheetPage.jsx'),
)
export const AttAlertsPage = lazy(() => import('@/features/attendance/pages/AttAlertsPage.jsx'))
export const AttLeaveRequestsPage = lazy(
  () => import('@/features/attendance/pages/AttLeaveRequestsPage.jsx'),
)
export const AttManagerPage = lazy(() => import('@/features/attendance/pages/AttManagerPage.jsx'))
export const AttDailyAttendancePage = lazy(
  () => import('@/features/attendance/pages/AttDailyAttendancePage.jsx'),
)
export const AttAttendanceCardPage = lazy(
  () => import('@/features/attendance/pages/AttAttendanceCardPage.jsx'),
)
export const AttPayrollFilePage = lazy(
  () => import('@/features/attendance/pages/AttPayrollFilePage.jsx'),
)
export const AttInterfacePage = lazy(
  () => import('@/features/attendance/pages/AttInterfacePage.jsx'),
)
export const AttFunctionFeaturePage = lazy(
  () => import('@/features/attendance/pages/AttFunctionFeaturePage.jsx'),
)
export const AttShiftsPage = lazy(() => import('@/features/attendance/pages/AttShiftsPage.jsx'))
export const AttSubShiftsPage = lazy(
  () => import('@/features/attendance/pages/AttSubShiftsPage.jsx'),
)
export const AttShiftWeekPage = lazy(
  () => import('@/features/attendance/pages/AttShiftWeekPage.jsx'),
)
export const AttTimetablePage = lazy(
  () => import('@/features/attendance/pages/AttTimetablePage.jsx'),
)
export const AttOccasionsPage = lazy(
  () => import('@/features/attendance/pages/AttOccasionsPage.jsx'),
)
export const AttContractorsPage = lazy(
  () => import('@/features/attendance/pages/AttContractorsPage.jsx'),
)
export const AttContractorEmployeesPage = lazy(
  () => import('@/features/attendance/pages/AttContractorEmployeesPage.jsx'),
)
export const AttContractorSummaryPage = lazy(
  () => import('@/features/attendance/pages/AttContractorSummaryPage.jsx'),
)
// Training Hub (merged module; routes exist only while VITE_FEATURE_TRAINING_HUB_MODULE is on).
export const ThDashboardPage = lazy(
  () => import('@/features/training-hub/pages/ThDashboardPage.jsx'),
)
export const ThCatalogPage = lazy(() => import('@/features/training-hub/pages/ThCatalogPage.jsx'))
export const ThCalendarPage = lazy(() => import('@/features/training-hub/pages/ThCalendarPage.jsx'))
export const ThRequestsPage = lazy(() => import('@/features/training-hub/pages/ThRequestsPage.jsx'))
export const ThNewRequestPage = lazy(
  () => import('@/features/training-hub/pages/ThNewRequestPage.jsx'),
)
export const ThRequestDetailPage = lazy(
  () => import('@/features/training-hub/pages/ThRequestDetailPage.jsx'),
)
export const ThSkillsPage = lazy(() => import('@/features/training-hub/pages/ThSkillsPage.jsx'))
export const ThAssessmentsPage = lazy(
  () => import('@/features/training-hub/pages/ThAssessmentsPage.jsx'),
)
export const ThApprovalsPage = lazy(
  () => import('@/features/training-hub/pages/ThApprovalsPage.jsx'),
)
export const ThTeamPage = lazy(() => import('@/features/training-hub/pages/ThTeamPage.jsx'))
export const ThJsmPage = lazy(() => import('@/features/training-hub/pages/ThJsmPage.jsx'))
export const ThAttendancePage = lazy(
  () => import('@/features/training-hub/pages/ThAttendancePage.jsx'),
)
export const ThExamsPage = lazy(() => import('@/features/training-hub/pages/ThExamsPage.jsx'))
export const ThSessionsPage = lazy(() => import('@/features/training-hub/pages/ThSessionsPage.jsx'))
export const ThSetupPage = lazy(() => import('@/features/training-hub/pages/ThSetupPage.jsx'))
export const ThReportsPage = lazy(() => import('@/features/training-hub/pages/ThReportsPage.jsx'))
export const ThAuditPage = lazy(() => import('@/features/training-hub/pages/ThAuditPage.jsx'))
// Expense Hub (merged module; routes exist only while VITE_FEATURE_EXPENSE_HUB_MODULE is on).
export const EhHomePage = lazy(() => import('@/features/expense-hub/pages/EhHomePage.jsx'))
export const EhExpensesPage = lazy(() => import('@/features/expense-hub/pages/EhExpensesPage.jsx'))
export const EhExpenseEntryPage = lazy(
  () => import('@/features/expense-hub/pages/EhExpenseEntryPage.jsx'),
)
export const EhReportsPage = lazy(() => import('@/features/expense-hub/pages/EhReportsPage.jsx'))
export const EhReportPage = lazy(() => import('@/features/expense-hub/pages/EhReportPage.jsx'))
export const EhStatusPage = lazy(() => import('@/features/expense-hub/pages/EhStatusPage.jsx'))
export const EhApprovalsPage = lazy(
  () => import('@/features/expense-hub/pages/EhApprovalsPage.jsx'),
)
export const EhAuditPage = lazy(() => import('@/features/expense-hub/pages/EhAuditPage.jsx'))
export const EhAuditReportPage = lazy(
  () => import('@/features/expense-hub/pages/EhAuditReportPage.jsx'),
)
export const EhPayablesPage = lazy(() => import('@/features/expense-hub/pages/EhPayablesPage.jsx'))
export const EhQuickPaysPage = lazy(
  () => import('@/features/expense-hub/pages/EhQuickPaysPage.jsx'),
)
export const EhReadinessPage = lazy(
  () => import('@/features/expense-hub/pages/EhReadinessPage.jsx'),
)
export const EhExpenseTypesPage = lazy(
  () => import('@/features/expense-hub/pages/setup/EhExpenseTypesPage.jsx'),
)
export const EhOptionsPage = lazy(
  () => import('@/features/expense-hub/pages/setup/EhOptionsPage.jsx'),
)
export const EhAuditRulesPage = lazy(
  () => import('@/features/expense-hub/pages/setup/EhAuditRulesPage.jsx'),
)
export const EhSetupHistoryPage = lazy(
  () => import('@/features/expense-hub/pages/setup/EhSetupHistoryPage.jsx'),
)
export const EhIntegrationsPage = lazy(
  () => import('@/features/expense-hub/pages/EhIntegrationsPage.jsx'),
)
export const EhMailPage = lazy(() => import('@/features/expense-hub/pages/dev/EhMailPage.jsx'))
export const EhFusionPage = lazy(() => import('@/features/expense-hub/pages/dev/EhFusionPage.jsx'))
