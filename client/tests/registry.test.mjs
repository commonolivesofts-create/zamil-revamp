// Phase 2A: developer-controlled module/resource registry. The derived
// navigation must stay identical to the pre-registry configuration; definitions
// are validated; external destinations are safe; the example is isolated.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { STANDARD_ACTIONS, isStandardAction } from '../src/config/registry/actions.js'
import {
  RegistryError,
  buildRegistry,
  defineModule,
  validateExternalUrl,
} from '../src/config/registry/defineModule.js'
import { NAVIGATION_GROUPS, registeredModules, registry } from '../src/config/registry/index.js'
import { EXAMPLE_GROUPS, EXAMPLE_MODULES } from '../src/config/registry/module-registry.example.js'
import { resolveExternalHref } from '../src/config/externalDestinations.js'
import {
  PERMISSIONS,
  appRoutes,
  authorizedNavigation,
  findAppRoute,
  implementedRoutes,
  navigationEntries,
  navigationSections,
  paletteCommands,
  resolveNavigationEntries,
  routeAccess,
} from '../src/config/appNavigation.js'
import { SECURITY_ACTIONS } from '../src/features/security-administration/securityActions.js'
import {
  SECURITY_MODULE,
  SECURITY_RESOURCES,
} from '../../server/src/modules/access-control/securityCatalog.js'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const plain = (value) => JSON.parse(JSON.stringify(value))
const SA = 'SECURITY_ADMINISTRATION'

// ---------------------------------------------------------------- unchanged navigation

// The exact navigation before the registry (pre-Phase 2A appNavigation.js), in order.
const PRE_REGISTRY_ROUTES = [
  {
    id: 'dashboard',
    path: '/dashboard',
    label: 'Dashboard',
    icon: 'layout-dashboard',
    section: 'workspace',
    implemented: true,
  },
  {
    id: 'pending-worklist',
    path: '/worklist/pending',
    label: 'Pending Worklist',
    icon: 'list-checks',
    section: 'workspace',
    implemented: true,
  },
  {
    id: 'user-accounts',
    path: '/security/users',
    label: 'User accounts',
    icon: 'users',
    section: 'security',
    permission: `${SA}.USER_ACCOUNTS:VIEW`,
    requiresMfa: true,
    implemented: true,
  },
  {
    id: 'user-account',
    path: '/security/users/:userId',
    label: 'User account',
    icon: 'user-round',
    section: 'security',
    permission: `${SA}.USER_ACCOUNTS:VIEW`,
    requiresMfa: true,
    implemented: true,
    nav: false,
  },
  {
    id: 'roles',
    path: '/security/roles',
    label: 'Roles',
    icon: 'user-cog',
    section: 'security',
    permission: `${SA}.ROLES:VIEW`,
    requiresMfa: true,
    implemented: true,
  },
  {
    id: 'user-roles',
    path: '/security/user-roles',
    label: 'User roles',
    icon: 'user-check',
    section: 'security',
    permission: `${SA}.USER_ROLES:VIEW`,
    alsoRequires: [`${SA}.USER_ACCOUNTS:VIEW`],
    requiresMfa: true,
    implemented: true,
  },
  {
    id: 'user-role-assignments',
    path: '/security/user-roles/:userId',
    label: 'User roles',
    icon: 'user-check',
    section: 'security',
    permission: `${SA}.USER_ROLES:VIEW`,
    requiresMfa: true,
    implemented: true,
    nav: false,
  },
  {
    id: 'role-permissions',
    path: '/security/role-permissions',
    label: 'Role permissions',
    icon: 'key-round',
    section: 'security',
    permission: `${SA}.ROLE_PERMISSIONS:VIEW`,
    alsoRequires: [`${SA}.ROLES:VIEW`],
    requiresMfa: true,
    implemented: true,
  },
  {
    id: 'permission-catalog',
    path: '/security/permission-catalog',
    label: 'Permission catalog',
    icon: 'list-tree',
    section: 'security',
    permission: `${SA}.PERMISSION_CATALOG:VIEW`,
    requiresMfa: true,
    implemented: true,
  },
  {
    id: 'permission-overrides',
    path: '/security/permission-overrides',
    label: 'Permission overrides',
    icon: 'shield-half',
    section: 'security',
    permission: `${SA}.USER_PERMISSION_OVERRIDES:VIEW`,
    alsoRequires: [`${SA}.USER_ACCOUNTS:VIEW`],
    requiresMfa: true,
    implemented: true,
  },
  {
    id: 'user-permission-overrides',
    path: '/security/permission-overrides/:userId',
    label: 'Permission overrides',
    icon: 'shield-half',
    section: 'security',
    permission: `${SA}.USER_PERMISSION_OVERRIDES:VIEW`,
    requiresMfa: true,
    implemented: true,
    nav: false,
  },
  {
    id: 'security-audit',
    path: '/security/audit',
    label: 'Security audit',
    icon: 'file-search',
    section: 'security',
    permission: `${SA}.SECURITY_AUDIT:VIEW`,
    requiresMfa: true,
    implemented: false,
  },
  {
    id: 'account-password',
    path: '/account/password',
    label: 'Password',
    icon: 'key-round',
    section: 'account',
    implemented: true,
  },
  {
    id: 'account-authenticator',
    path: '/account/authenticator',
    label: 'Authenticator app',
    icon: 'smartphone',
    section: 'account',
    implemented: true,
  },
]

// HR forms use backend-owned resource permissions; the employee report
// remains session-only. All are switched by VITE_FEATURE_HR_RECRUITMENT.
const HR = 'human-resources'
const EMPLOYEE_SERVICES = 'hr-employee-services'
const TALENT_MANAGEMENT = 'hr-talent-management'
const REQ = 'HR.REQUISITIONS'
const INTERVIEW = 'HR.INTERVIEW_ASSESSMENTS'
const OFFER = 'HR.EMPLOYMENT_OFFERS'
const PROBATION = 'HR.PROBATION_EVALUATIONS'
const PERSONNEL_RECORD_CHANGES = 'HR.PERSONNEL_RECORD_CHANGES'
const TRANSFER_REQUESTS = 'HR.TRANSFER_REQUESTS'
const ARABIC_SALARY_CERTIFICATES = 'HR.SALARY_CERTIFICATES_AR'
const ENGLISH_SALARY_CERTIFICATES = 'HR.SALARY_CERTIFICATES'
const BUSINESS_VISA_LETTERS = 'HR.BUSINESS_VISA_LETTERS'
const TOURIST_VISA_LETTERS = 'HR.TOURIST_VISA_LETTERS'
const WARNING_LETTERS = 'HR.WARNING_LETTERS'
const HR_SWITCH = { env: 'VITE_FEATURE_HR_RECRUITMENT' }
const ES_SWITCH = { env: 'VITE_FEATURE_HR_EMPLOYEE_SERVICES' }
const HR_RECRUITMENT_ROUTES = [
  {
    id: 'hr-recruitment-dashboard',
    path: '/hr/recruitment/dashboard',
    label: 'Recruitment dashboard',
    icon: 'layout-dashboard',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${REQ}:VIEW`,
    requiresMfa: false,
    implemented: false,
    enabledBy: HR_SWITCH,
  },
  {
    id: 'hr-requisition',
    path: '/hr/recruitment/requisition',
    label: 'Personnel requisition',
    icon: 'clipboard-list',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${REQ}:VIEW`,
    requiresMfa: false,
    implemented: true,
  },
  {
    id: 'hr-requisition-report',
    path: '/hr/recruitment/requisition/report',
    label: 'Requisition report',
    icon: 'chart-column',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${REQ}:VIEW`,
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'hr-requisition-record',
    path: '/hr/recruitment/requisition/:requisitionId',
    label: 'Personnel requisition',
    icon: 'clipboard-list',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${REQ}:VIEW`,
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'hr-interview',
    path: '/hr/recruitment/interview',
    label: 'Interview assessment',
    icon: 'messages-square',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${INTERVIEW}:VIEW`,
    requiresMfa: false,
    implemented: true,
  },
  {
    id: 'hr-interview-report',
    path: '/hr/recruitment/interview/report',
    label: 'Assessment report',
    icon: 'chart-column',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${INTERVIEW}:VIEW`,
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'hr-interview-record',
    path: '/hr/recruitment/interview/:assessmentId',
    label: 'Interview assessment',
    icon: 'messages-square',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${INTERVIEW}:VIEW`,
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'hr-interview-compare',
    path: '/hr/recruitment/interview/compare',
    label: 'Candidate comparison',
    icon: 'columns-2',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${INTERVIEW}:VIEW`,
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'hr-interview-suggestions',
    path: '/hr/recruitment/interview/suggestions',
    label: 'Hiring suggestions',
    icon: 'badge-check',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${INTERVIEW}:VIEW`,
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'hr-offer',
    path: '/hr/recruitment/offer',
    label: 'Employment offer',
    icon: 'file-signature',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${OFFER}:VIEW`,
    requiresMfa: false,
    implemented: true,
  },
  {
    id: 'hr-offer-report',
    path: '/hr/recruitment/offer/report',
    label: 'Offer report',
    icon: 'chart-column',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${OFFER}:VIEW`,
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'hr-offer-record',
    path: '/hr/recruitment/offer/:offerId',
    label: 'Employment offer',
    icon: 'file-signature',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${OFFER}:VIEW`,
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'hr-orientation',
    path: '/hr/recruitment/orientation',
    label: 'Orientation training',
    icon: 'calendar-clock',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: 'HR.ORIENTATION_TRAININGS:VIEW',
    requiresMfa: false,
    implemented: false,
    enabledBy: HR_SWITCH,
  },
  {
    id: 'hr-orientation-report',
    path: '/hr/recruitment/orientation/report',
    label: 'Orientation report',
    icon: 'chart-column',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: 'HR.ORIENTATION_TRAININGS:VIEW',
    requiresMfa: false,
    implemented: false,
    enabledBy: HR_SWITCH,
    nav: false,
  },
  {
    id: 'hr-orientation-record',
    path: '/hr/recruitment/orientation/:scheduleId',
    label: 'Orientation training',
    icon: 'calendar-clock',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: 'HR.ORIENTATION_TRAININGS:VIEW',
    requiresMfa: false,
    implemented: false,
    enabledBy: HR_SWITCH,
    nav: false,
  },
  {
    id: 'hr-probation',
    path: '/hr/recruitment/probation-evaluation',
    label: 'Probation evaluation',
    icon: 'clipboard-check',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${PROBATION}:VIEW`,
    requiresMfa: false,
    implemented: false,
    enabledBy: HR_SWITCH,
  },
  {
    id: 'hr-probation-report',
    path: '/hr/recruitment/probation-evaluation/report',
    label: 'Probation evaluation report',
    icon: 'chart-column',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${PROBATION}:VIEW`,
    requiresMfa: false,
    implemented: false,
    enabledBy: HR_SWITCH,
    nav: false,
  },
  {
    id: 'hr-probation-record',
    path: '/hr/recruitment/probation-evaluation/:evaluationId',
    label: 'Probation evaluation',
    icon: 'clipboard-check',
    section: HR,
    subgroup: 'hr-recruitment',
    permission: `${PROBATION}:VIEW`,
    requiresMfa: false,
    implemented: false,
    enabledBy: HR_SWITCH,
    nav: false,
  },
  {
    id: 'hr-employee-report',
    path: '/hr/reports/employee',
    label: 'Employee report',
    icon: 'users',
    section: HR,
    subgroup: 'hr-reports',
    permission: 'HR.EMPLOYEE_REPORT:VIEW',
    requiresMfa: false,
    implemented: false,
    enabledBy: HR_SWITCH,
  },
  {
    id: 'hr-survey-report',
    path: '/hr/reports/survey',
    label: 'Survey report',
    icon: 'chart-bar',
    section: HR,
    subgroup: 'hr-reports',
    permission: 'HR.SURVEY_REPORTS:VIEW',
    requiresMfa: false,
    implemented: false,
    enabledBy: { env: 'VITE_FEATURE_HR_SURVEY_REPORT' },
  },
  {
    id: 'hr-survey-responses',
    path: '/hr/reports/survey/responses',
    label: 'Survey responses',
    icon: 'table',
    section: HR,
    subgroup: 'hr-reports',
    permission: 'HR.SURVEY_REPORTS:VIEW',
    requiresMfa: false,
    implemented: false,
    enabledBy: { env: 'VITE_FEATURE_HR_SURVEY_REPORT' },
    nav: false,
  },
  {
    id: 'hr-survey-categories',
    path: '/hr/reports/survey/categories',
    label: 'Survey category report',
    icon: 'layers',
    section: HR,
    subgroup: 'hr-reports',
    permission: 'HR.SURVEY_REPORTS:VIEW',
    requiresMfa: false,
    implemented: false,
    enabledBy: { env: 'VITE_FEATURE_HR_SURVEY_REPORT' },
    nav: false,
  },
  {
    id: 'hr-record-change',
    path: '/hr/employee-services/record-change',
    label: 'Personnel Record Change',
    icon: 'user-pen',
    section: HR,
    subgroup: EMPLOYEE_SERVICES,
    permission: `${PERSONNEL_RECORD_CHANGES}:VIEW`,
    requiresMfa: false,
    implemented: false,
    enabledBy: ES_SWITCH,
  },
  {
    id: 'hr-record-change-requests',
    path: '/hr/employee-services/record-change/requests',
    label: 'Personal status report',
    icon: 'layers',
    section: HR,
    subgroup: EMPLOYEE_SERVICES,
    permission: `${PERSONNEL_RECORD_CHANGES}:VIEW`,
    requiresMfa: false,
    implemented: false,
    enabledBy: ES_SWITCH,
    nav: false,
  },
  {
    id: 'hr-record-change-record',
    path: '/hr/employee-services/record-change/:requestId',
    label: 'Personnel Record Change',
    icon: 'user-pen',
    section: HR,
    subgroup: EMPLOYEE_SERVICES,
    permission: `${PERSONNEL_RECORD_CHANGES}:VIEW`,
    requiresMfa: false,
    implemented: false,
    enabledBy: ES_SWITCH,
    nav: false,
  },
  {
    id: 'hr-transfer',
    path: '/hr/talent-management/transfer',
    label: 'Transfer request',
    icon: 'arrow-left-right',
    section: HR,
    subgroup: TALENT_MANAGEMENT,
    permission: `${TRANSFER_REQUESTS}:VIEW`,
    requiresMfa: false,
    implemented: false,
    enabledBy: ES_SWITCH,
  },
  {
    id: 'hr-transfer-report',
    path: '/hr/talent-management/transfer/report',
    label: 'Transfer report',
    icon: 'chart-column',
    section: HR,
    subgroup: TALENT_MANAGEMENT,
    permission: `${TRANSFER_REQUESTS}:VIEW`,
    requiresMfa: false,
    implemented: false,
    enabledBy: ES_SWITCH,
    nav: false,
  },
  {
    id: 'hr-transfer-record',
    path: '/hr/talent-management/transfer/:transferId',
    label: 'Transfer request',
    icon: 'arrow-left-right',
    section: HR,
    subgroup: TALENT_MANAGEMENT,
    permission: `${TRANSFER_REQUESTS}:VIEW`,
    requiresMfa: false,
    implemented: false,
    enabledBy: ES_SWITCH,
    nav: false,
  },
]
// Performance appraisal remains in the session-only HR_EMPLOYEE_SERVICES module.
const HR_EMPLOYEE_SERVICES_ROUTES = [
  {
    id: 'hr-appraisal',
    path: '/hr/performance/appraisal',
    label: 'Performance appraisal',
    icon: 'star',
    section: HR,
    subgroup: TALENT_MANAGEMENT,
    implemented: false,
    enabledBy: ES_SWITCH,
  },
  {
    id: 'hr-appraisal-report',
    path: '/hr/performance/appraisal/report',
    label: 'Appraisal report',
    icon: 'chart-column',
    section: HR,
    subgroup: TALENT_MANAGEMENT,
    implemented: false,
    enabledBy: ES_SWITCH,
    nav: false,
  },
  {
    id: 'hr-appraisal-record',
    path: '/hr/performance/appraisal/:appraisalId',
    label: 'Performance appraisal',
    icon: 'star',
    section: HR,
    subgroup: TALENT_MANAGEMENT,
    implemented: false,
    enabledBy: ES_SWITCH,
    nav: false,
  },
]
// Reward Nomination (1113) and Share an Idea (1097): one switch each; the
// report and record pages are reached from the form.
const ES = TALENT_MANAGEMENT
const formRoutes = (id, path, label, icon, resource, env, param, subgroup = ES) => {
  const base = {
    section: HR,
    subgroup,
    permission: `HR.${resource}:VIEW`,
    requiresMfa: false,
    implemented: false,
    enabledBy: { env },
  }
  return [
    { id, path, label, icon, ...base },
    {
      id: `${id}-report`,
      path: `${path}/report`,
      label: {
        'hr-reward': 'Reward nominations',
        'hr-idea': 'Idea report',
      }[id],
      icon: 'chart-column',
      ...base,
      nav: false,
    },
    { id: `${id}-record`, path: `${path}/:${param}`, label, icon, ...base, nav: false },
  ]
}
const HR_EMPLOYEE_SERVICES_FORM_ROUTES = [
  ...formRoutes(
    'hr-reward',
    '/hr/talent-management/reward-nomination',
    'Reward nomination',
    'trophy',
    'EMPLOYEE_OF_THE_MONTH',
    'VITE_FEATURE_HR_REWARD_NOMINATION',
    'nominationId',
  ),
  ...formRoutes(
    'hr-idea',
    '/hr/employee-services/ideas',
    'Share an idea',
    'lightbulb',
    'IDEAS',
    'VITE_FEATURE_HR_IDEAS',
    'ideaId',
    EMPLOYEE_SERVICES,
  ),
]
// Employee Clearance (1063): the HR.EMPLOYEE_CLEARANCE resource, as the backend guards it.
const CLEARANCE = {
  section: HR,
  subgroup: ES,
  permission: 'HR.EMPLOYEE_CLEARANCE:VIEW',
  requiresMfa: false,
  implemented: false,
  enabledBy: { env: 'VITE_FEATURE_HR_EMPLOYEE_CLEARANCE' },
}
const HR_EMPLOYEE_CLEARANCE_ROUTES = [
  {
    id: 'hr-clearance',
    path: '/hr/talent-management/clearance',
    label: 'Employee clearance',
    icon: 'door-open',
    ...CLEARANCE,
  },
  {
    id: 'hr-clearance-report',
    path: '/hr/talent-management/clearance/report',
    label: 'Employee clearance report',
    icon: 'chart-column',
    ...CLEARANCE,
    nav: false,
  },
  {
    id: 'hr-clearance-record',
    path: '/hr/talent-management/clearance/:clearanceId',
    label: 'Employee clearance',
    icon: 'door-open',
    ...CLEARANCE,
    nav: false,
  },
]
// Project Charter (ZPI.IMS.FM.13): the HR.PROJECT_CHARTERS resource, its own switch.
const CHARTER = {
  section: HR,
  subgroup: ES,
  permission: 'HR.PROJECT_CHARTERS:VIEW',
  requiresMfa: false,
  implemented: false,
  enabledBy: { env: 'VITE_FEATURE_HR_PROJECT_CHARTER' },
}
const HR_CHARTER_ROUTES = [
  {
    id: 'hr-charter',
    path: '/hr/talent-management/project-charter',
    label: 'Project charter',
    icon: 'file-text',
    ...CHARTER,
  },
  {
    id: 'hr-charter-report',
    path: '/hr/talent-management/project-charter/report',
    label: 'Project charter report',
    icon: 'chart-column',
    ...CHARTER,
    nav: false,
  },
  {
    id: 'hr-charter-record',
    path: '/hr/talent-management/project-charter/:charterId',
    label: 'Project charter',
    icon: 'file-text',
    ...CHARTER,
    nav: false,
  },
]
// Employee survey form: session-only (anonymous; no permission), behind the survey switch.
const HR_SURVEY_FORM_ROUTE = {
  id: 'hr-survey-form',
  path: '/hr/employee-services/survey',
  label: 'Employee survey',
  icon: 'clipboard-list',
  section: HR,
  subgroup: ES,
  implemented: false,
  enabledBy: { env: 'VITE_FEATURE_HR_SURVEY_REPORT' },
}
// Salary Certificate (English and Arabic in one form): the HR.SALARY_CERTIFICATES resource.
const SALARY = {
  section: HR,
  subgroup: 'hr-letters',
  permission: 'HR.SALARY_CERTIFICATES:VIEW',
  requiresMfa: false,
  implemented: false,
  enabledBy: { env: 'VITE_FEATURE_HR_SALARY_CERTIFICATE' },
}
const VISA = {
  section: HR,
  subgroup: 'hr-letters',
  permission: 'HR.BUSINESS_VISA_LETTERS:VIEW',
  requiresMfa: false,
  implemented: false,
  enabledBy: { env: 'VITE_FEATURE_HR_BUSINESS_VISA' },
}
const VISA_LETTER = { ...VISA, enabledBy: { env: 'VITE_FEATURE_HR_BUSINESS_VISA_LETTER' } }
const TOURIST = {
  section: HR,
  subgroup: 'hr-letters',
  permission: 'HR.TOURIST_VISA_LETTERS:VIEW',
  requiresMfa: false,
  implemented: false,
  enabledBy: { env: 'VITE_FEATURE_HR_TOURIST_VISA' },
}
const WARNING = {
  section: HR,
  subgroup: 'hr-letters',
  permission: 'HR.WARNING_LETTERS:VIEW',
  requiresMfa: false,
  implemented: false,
  enabledBy: { env: 'VITE_FEATURE_HR_WARNING_LETTER' },
}
const HR_SALARY_CERTIFICATE_ROUTES = [
  {
    id: 'hr-salary-certificate',
    path: '/hr/talent-management/salary-certificate',
    label: 'Salary certificate',
    icon: 'file-badge',
    ...SALARY,
  },
  {
    id: 'hr-salary-certificate-report',
    path: '/hr/talent-management/salary-certificate/report',
    label: 'Salary certificate report',
    icon: 'chart-column',
    ...SALARY,
    nav: false,
  },
  {
    id: 'hr-salary-certificate-record',
    path: '/hr/talent-management/salary-certificate/:certificateId',
    label: 'Salary certificate',
    icon: 'file-badge',
    ...SALARY,
    nav: false,
  },
  {
    id: 'hr-business-visa',
    path: '/hr/letters/business-visa',
    label: 'Business visa request',
    icon: 'plane',
    ...VISA,
  },
  {
    id: 'hr-business-visa-report',
    path: '/hr/letters/business-visa/report',
    label: 'Business visa report',
    icon: 'chart-column',
    ...VISA,
    nav: false,
  },
  {
    id: 'hr-business-visa-record',
    path: '/hr/letters/business-visa/:requestId',
    label: 'Business visa request',
    icon: 'plane',
    ...VISA,
    nav: false,
  },
  {
    id: 'hr-business-visa-letter',
    path: '/hr/letters/business-visa-letter',
    label: 'Business visa letter',
    icon: 'file-text',
    ...VISA_LETTER,
  },
  {
    id: 'hr-business-visa-letter-report',
    path: '/hr/letters/business-visa-letter/report',
    label: 'Business visa letter report',
    icon: 'chart-column',
    ...VISA_LETTER,
    nav: false,
  },
  {
    id: 'hr-business-visa-letter-record',
    path: '/hr/letters/business-visa-letter/:letterId',
    label: 'Business visa letter',
    icon: 'file-text',
    ...VISA_LETTER,
    nav: false,
  },
  {
    id: 'hr-tourist-visa',
    path: '/hr/letters/tourist-visa',
    label: 'Tourist visa letter',
    icon: 'luggage',
    ...TOURIST,
  },
  {
    id: 'hr-tourist-visa-report',
    path: '/hr/letters/tourist-visa/report',
    label: 'Tourist visa report',
    icon: 'chart-column',
    ...TOURIST,
    nav: false,
  },
  {
    id: 'hr-tourist-visa-record',
    path: '/hr/letters/tourist-visa/:letterId',
    label: 'Tourist visa letter',
    icon: 'luggage',
    ...TOURIST,
    nav: false,
  },
  {
    id: 'hr-warning-letter',
    path: '/hr/letters/warning-letter',
    label: 'Warning letter',
    icon: 'triangle-alert',
    ...WARNING,
  },
  {
    id: 'hr-warning-letter-report',
    path: '/hr/letters/warning-letter/report',
    label: 'Warning letter report',
    icon: 'chart-column',
    ...WARNING,
    nav: false,
  },
  {
    id: 'hr-warning-letter-record',
    path: '/hr/letters/warning-letter/:letterId',
    label: 'Warning letter',
    icon: 'triangle-alert',
    ...WARNING,
    nav: false,
  },
]
// Quality & Technical: one resource per form and one for the dashboard, behind their switch.
const qt = (resource) => ({
  section: 'quality-technical',
  permission: `QUALITY_TECHNICAL.${resource}:VIEW`,
  requiresMfa: false,
  implemented: false,
  enabledBy: { env: 'VITE_FEATURE_QUALITY_TECHNICAL' },
})
const QT_TOOL = qt('TOOL_TRIAL_REQUESTS')
const QT_TRIAL = qt('TRIAL_REQUESTS')
const QT_VALIDATION = qt('VALIDATION_REQUESTS')
const QUALITY_TECHNICAL_ROUTES = [
  {
    id: 'qt-dashboard',
    path: '/quality-technical/dashboard',
    label: 'Quality dashboard',
    icon: 'layout-dashboard',
    ...qt('DASHBOARD'),
  },
  {
    id: 'qt-tool-trial',
    path: '/quality-technical/tool-trial',
    label: 'New Tool Trial Request',
    icon: 'wrench',
    ...QT_TOOL,
  },
  {
    id: 'qt-tool-trial-report',
    path: '/quality-technical/tool-trial/report',
    label: 'New Tool Trial Request report',
    icon: 'chart-column',
    ...QT_TOOL,
    nav: false,
  },
  {
    id: 'qt-tool-trial-record',
    path: '/quality-technical/tool-trial/:recordId',
    label: 'New Tool Trial Request',
    icon: 'wrench',
    ...QT_TOOL,
    nav: false,
  },
  {
    id: 'qt-tool-trial-consumption',
    path: '/quality-technical/tool-trial/:recordId/consumption',
    label: 'Material consumption report',
    icon: 'package',
    ...QT_TOOL,
    nav: false,
  },
  {
    id: 'qt-trial',
    path: '/quality-technical/trial',
    label: 'Trial Request Form',
    icon: 'flask-conical',
    ...QT_TRIAL,
  },
  {
    id: 'qt-trial-report',
    path: '/quality-technical/trial/report',
    label: 'Trial Request Form report',
    icon: 'chart-column',
    ...QT_TRIAL,
    nav: false,
  },
  {
    id: 'qt-trial-record',
    path: '/quality-technical/trial/:recordId',
    label: 'Trial Request Form',
    icon: 'flask-conical',
    ...QT_TRIAL,
    nav: false,
  },
  {
    id: 'qt-trial-consumption',
    path: '/quality-technical/trial/:recordId/consumption',
    label: 'Material consumption report',
    icon: 'package',
    ...QT_TRIAL,
    nav: false,
  },
  {
    id: 'qt-validation',
    path: '/quality-technical/validation',
    label: 'Validation Request Form',
    icon: 'clipboard-check',
    ...QT_VALIDATION,
  },
  {
    id: 'qt-validation-report',
    path: '/quality-technical/validation/report',
    label: 'Validation Request Form report',
    icon: 'chart-column',
    ...QT_VALIDATION,
    nav: false,
  },
  {
    id: 'qt-validation-record',
    path: '/quality-technical/validation/:recordId',
    label: 'Validation Request Form',
    icon: 'clipboard-check',
    ...QT_VALIDATION,
    nav: false,
  },
  {
    id: 'qt-validation-consumption',
    path: '/quality-technical/validation/:recordId/consumption',
    label: 'Material consumption report',
    icon: 'package',
    ...QT_VALIDATION,
    nav: false,
  },
]
// Workflow Manager M1: backend WORKFLOW_MANAGER permissions, no MFA requirement, no switch.
const WF = 'WORKFLOW_MANAGER'
const wf = { section: 'workflow-manager' }
const WORKFLOW_MANAGER_ROUTES = [
  {
    id: 'workflow-manager',
    path: '/workflow-manager',
    label: 'Overview',
    icon: 'workflow',
    ...wf,
    permission: `${WF}.OVERVIEW:VIEW`,
    requiresMfa: false,
    implemented: true,
  },
  {
    id: 'workflow-forms',
    path: '/workflow-manager/forms',
    label: 'Form registry',
    icon: 'file-stack',
    ...wf,
    permission: `${WF}.FORM_REGISTRY:VIEW`,
    requiresMfa: false,
    implemented: true,
  },
  {
    id: 'workflow-form-new',
    path: '/workflow-manager/forms/new',
    label: 'Register form',
    icon: 'file-plus',
    ...wf,
    permission: `${WF}.FORM_REGISTRY:CREATE`,
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'workflow-form',
    path: '/workflow-manager/forms/:formId',
    label: 'Registered form',
    icon: 'file-text',
    ...wf,
    permission: `${WF}.FORM_REGISTRY:VIEW`,
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'workflow-data-sources',
    path: '/workflow-manager/data-sources',
    label: 'Data source registry',
    icon: 'database',
    ...wf,
    permission: `${WF}.DATA_SOURCE_REGISTRY:VIEW`,
    requiresMfa: false,
    implemented: true,
  },
  // M2-A source mapping: reached from the registry (no sidebar entry); also needs DATA_SOURCE_REGISTRY:VIEW.
  {
    id: 'workflow-source-versions',
    path: '/workflow-manager/data-sources/:sourceId/mapping-versions',
    label: 'Source versions',
    icon: 'layers',
    ...wf,
    permission: `${WF}.SOURCE_MAPPING:VIEW`,
    alsoRequires: [`${WF}.DATA_SOURCE_REGISTRY:VIEW`],
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'workflow-source-version-new',
    path: '/workflow-manager/data-sources/:sourceId/mapping-versions/new',
    label: 'New source version',
    icon: 'file-plus',
    ...wf,
    permission: `${WF}.SOURCE_MAPPING:CREATE`,
    alsoRequires: [`${WF}.DATA_SOURCE_REGISTRY:VIEW`],
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'workflow-source-version',
    path: '/workflow-manager/data-sources/:sourceId/mapping-versions/:versionId',
    label: 'Source version',
    icon: 'file-text',
    ...wf,
    permission: `${WF}.SOURCE_MAPPING:VIEW`,
    alsoRequires: [`${WF}.DATA_SOURCE_REGISTRY:VIEW`],
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
]
// Workflow Manager V2 (separate workstream): backend WORKFLOW_MANAGER_V2 permissions behind
// VITE_FEATURE_WORKFLOW_MANAGER_V2 (unset in these tests, so not implemented).
const WF2 = 'WORKFLOW_MANAGER_V2'
const wf2 = (id, path, label, icon, permission, nav, alsoRequires) => ({
  id,
  path,
  label,
  icon,
  section: 'workflow-manager-v2',
  permission: `${WF2}.${permission}`,
  ...(alsoRequires ? { alsoRequires: alsoRequires.map((p) => `${WF2}.${p}`) } : {}),
  requiresMfa: false,
  implemented: false,
  enabledBy: { env: 'VITE_FEATURE_WORKFLOW_MANAGER_V2' },
  ...(nav === false ? { nav } : {}),
})
const WORKFLOW_MANAGER_V2_ROUTES = [
  wf2('wf2-worklist', '/workflow-manager-v2/worklist', 'My approvals', 'inbox', 'WORKLIST:VIEW'),
  wf2(
    'wf2-request',
    '/workflow-manager-v2/requests/:instanceId',
    'Request',
    'file-check',
    'WORKLIST:VIEW',
    false,
  ),
  {
    ...wf2('wf2-overview', '/workflow-manager-v2', 'Overview', 'workflow', 'OVERVIEW:VIEW'),
    exact: true,
  },
  wf2('wf2-forms', '/workflow-manager-v2/forms', 'Forms', 'file-stack', 'FORMS:VIEW'),
  wf2(
    'wf2-form-new',
    '/workflow-manager-v2/forms/new',
    'Register form',
    'file-plus',
    'FORMS:CREATE',
    false,
  ),
  wf2('wf2-form', '/workflow-manager-v2/forms/:formId', 'Form', 'file-text', 'FORMS:VIEW', false),
  wf2(
    'wf2-form-mapping',
    '/workflow-manager-v2/forms/:formId/mapping',
    'Data mapping',
    'database',
    'MAPPINGS:VIEW',
    false,
    ['FORMS:VIEW'],
  ),
  wf2(
    'wf2-templates',
    '/workflow-manager-v2/templates',
    'Email templates',
    'mail',
    'TEMPLATES:VIEW',
  ),
  wf2(
    'wf2-template',
    '/workflow-manager-v2/templates/:templateId',
    'Email template',
    'mail',
    'TEMPLATES:VIEW',
    false,
  ),
  wf2(
    'wf2-workflows',
    '/workflow-manager-v2/workflows',
    'Workflows',
    'git-branch',
    'WORKFLOWS:VIEW',
  ),
  wf2(
    'wf2-workflow',
    '/workflow-manager-v2/workflows/:workflowId',
    'Workflow',
    'git-branch',
    'WORKFLOWS:VIEW',
    false,
  ),
  wf2(
    'wf2-my-delegations',
    '/workflow-manager-v2/my-delegations',
    'My delegations',
    'user-check',
    'MY_DELEGATIONS:VIEW',
  ),
  wf2(
    'wf2-delegations',
    '/workflow-manager-v2/delegations',
    'All delegations',
    'users',
    'DELEGATION_ADMIN:VIEW',
  ),
  wf2('wf2-monitor', '/workflow-manager-v2/monitor', 'Monitoring', 'activity', 'MONITOR:VIEW'),
  wf2(
    'wf2-problems',
    '/workflow-manager-v2/problems',
    'Runtime problems',
    'triangle-alert',
    'RECOVERY:MANAGE',
  ),
  wf2(
    'wf2-emails',
    '/workflow-manager-v2/emails',
    'Emails and reminders',
    'mail-check',
    'RECOVERY:MANAGE',
  ),
]
// Group order: workspace, human resources, workflow manager, security, account.
// The Talent Management overview, switched with Performance Appraisal (each
// area's figures follow that area's own access).
const TALENT_DASHBOARD_ROUTE = {
  id: 'hr-talent-dashboard',
  path: '/hr/talent-management/dashboard',
  label: 'Talent dashboard',
  icon: 'layout-dashboard',
  section: HR,
  subgroup: TALENT_MANAGEMENT,
  implemented: false,
  enabledBy: ES_SWITCH,
}
const NOTIFICATIONS_ROUTE = {
  id: 'notifications',
  path: '/notifications',
  label: 'Notifications',
  icon: 'bell',
  section: 'workspace',
  implemented: true,
  nav: false,
}
// Department heads view and manage assigned orientation activities under HR.ORIENTATION_ACTIVITIES.
const ORIENTATION_ACTIVITIES_ROUTE = {
  id: 'hr-orientation-activities',
  path: '/hr/recruitment/orientation/activities',
  label: 'Orientation activities',
  icon: 'clipboard-check',
  section: 'workspace',
  permission: 'HR.ORIENTATION_ACTIVITIES:VIEW',
  requiresMfa: false,
  implemented: false,
  enabledBy: HR_SWITCH,
}
// Training Hub merged module (TrainingHub merge, Phase 2): React routes on /api/v1/training-hub
// behind VITE_FEATURE_TRAINING_HUB_MODULE (unset in these tests, so not implemented).
const th = (
  id,
  path,
  label,
  icon,
  permission = 'HUB:VIEW',
  { anyOf, listedWhen, ...extra } = {},
) => ({
  id,
  path: `/hr/training-hub${path}`,
  label,
  icon,
  section: HR,
  subgroup: 'hr-training-hub',
  permission: `TRAINING_HUB.${permission}`,
  ...(anyOf && { anyOf }),
  ...(listedWhen && { listedWhen }),
  requiresMfa: false,
  implemented: false,
  enabledBy: { env: 'VITE_FEATURE_TRAINING_HUB_MODULE' },
  ...extra,
})
const thKeys = (...permissions) => permissions.map((key) => `TRAINING_HUB.${key}`)
const listed = (fact, ...permissions) => ({
  listedWhen: { anyOf: thKeys(...permissions), facts: [`trainingHub.${fact}`] },
})
const TRAINING_HUB_ROUTES = [
  th('th-dashboard', '', 'Training dashboard', 'layout-dashboard', 'HUB:VIEW', { exact: true }),
  th('th-catalog', '/catalog', 'Training catalog', 'book-open'),
  th('th-calendar', '/calendar', 'Training calendar', 'calendar-days'),
  th('th-requests', '/requests', 'My training requests', 'clipboard-list'),
  th('th-request-new', '/requests/new', 'New training request', 'file-plus', 'HUB:VIEW', {
    nav: false,
  }),
  th('th-request', '/requests/:requestId', 'Training request', 'clipboard-list', 'HUB:VIEW', {
    nav: false,
  }),
  th('th-skills', '/skills', 'My skills', 'gauge'),
  th('th-assessments', '/assessments', 'My assessments', 'clipboard-check'),
  th(
    'th-approvals',
    '/approvals',
    'Training approvals',
    'inbox',
    'HUB:VIEW',
    listed('approver', 'REQUESTS:VIEW', 'REQUESTS:MANAGE', 'DELEGATIONS:MANAGE'),
  ),
  th('th-team', '/team', 'Team skills', 'users', 'HUB:VIEW', listed('team', 'SKILLS:VIEW')),
  th(
    'th-jsm',
    '/jsm',
    'Job skill matrix',
    'grid-3x3',
    'HUB:VIEW',
    listed(
      'profileOwner',
      'POSITIONS:MANAGE',
      'POSITIONS:APPROVE',
      'SKILLS:VIEW',
      'SETUP:VIEW',
      'SETUP:MANAGE',
    ),
  ),
  th(
    'th-attendance',
    '/attendance',
    'Trainer: attendance',
    'user-check',
    'HUB:VIEW',
    listed('trainer', 'SESSIONS:MANAGE'),
  ),
  th(
    'th-exams',
    '/exams',
    'Trainer: exams',
    'list-checks',
    'HUB:VIEW',
    listed('trainer', 'SESSIONS:MANAGE'),
  ),
  th('th-sessions', '/sessions', 'Training sessions', 'presentation', 'SESSIONS:MANAGE'),
  // Any one of these opens Setup; its sections follow the permission held.
  th('th-setup', '/setup', 'Training setup', 'settings', 'HUB:VIEW', {
    anyOf: thKeys(
      'SETUP:VIEW',
      'SETUP:MANAGE',
      'DIRECTORY:VIEW',
      'INTEGRATION:VIEW',
      'INTEGRATION:RUN',
    ),
  }),
  th(
    'th-reports',
    '/reports',
    'Training reports',
    'chart-column',
    'HUB:VIEW',
    listed('team', 'REPORTS:VIEW'),
  ),
  th('th-audit', '/audit', 'Training audit log', 'scroll-text', 'AUDIT:VIEW'),
]
const PRODUCTION_PLANNING_ROUTES = [
  {
    id: 'material-disposal',
    path: '/production-planning/material-disposal',
    label: 'Material disposal request',
    icon: 'package',
    section: 'production-planning',
    permission: 'PRODUCTION_PLANNING.MATERIAL_DISPOSAL:VIEW',
    requiresMfa: false,
    implemented: true,
  },
  {
    id: 'material-disposal-report',
    path: '/production-planning/material-disposal/report',
    label: 'Material disposal report',
    icon: 'chart-column',
    section: 'production-planning',
    permission: 'PRODUCTION_PLANNING.MATERIAL_DISPOSAL:VIEW',
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'material-disposal-record',
    path: '/production-planning/material-disposal/:headerId',
    label: 'Material disposal request',
    icon: 'package',
    section: 'production-planning',
    permission: 'PRODUCTION_PLANNING.MATERIAL_DISPOSAL:VIEW',
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'material-recycle',
    path: '/production-planning/material-recycle',
    label: 'Material recycle request',
    icon: 'recycle',
    section: 'production-planning',
    permission: 'PRODUCTION_PLANNING.MATERIAL_RECYCLE:VIEW',
    requiresMfa: false,
    implemented: true,
  },
  {
    id: 'material-recycle-report',
    path: '/production-planning/material-recycle/report',
    label: 'Material recycle report',
    icon: 'chart-column',
    section: 'production-planning',
    permission: 'PRODUCTION_PLANNING.MATERIAL_RECYCLE:VIEW',
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'material-recycle-record',
    path: '/production-planning/material-recycle/:headerId',
    label: 'Material recycle request',
    icon: 'recycle',
    section: 'production-planning',
    permission: 'PRODUCTION_PLANNING.MATERIAL_RECYCLE:VIEW',
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'overtime-requisition',
    path: '/production-planning/overtime-requisition',
    label: 'Overtime requisition',
    icon: 'timer',
    section: 'production-planning',
    permission: 'PRODUCTION_PLANNING.OVERTIME_REQUISITION:VIEW',
    requiresMfa: false,
    implemented: true,
  },
  {
    id: 'overtime-requisition-report',
    path: '/production-planning/overtime-requisition/report',
    label: 'Overtime requisition report',
    icon: 'chart-column',
    section: 'production-planning',
    permission: 'PRODUCTION_PLANNING.OVERTIME_REQUISITION:VIEW',
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'overtime-requisition-record',
    path: '/production-planning/overtime-requisition/:headerId',
    label: 'Overtime requisition',
    icon: 'timer',
    section: 'production-planning',
    permission: 'PRODUCTION_PLANNING.OVERTIME_REQUISITION:VIEW',
    requiresMfa: false,
    implemented: true,
    nav: false,
  },
  {
    id: 'overtime-register',
    path: '/production-planning/overtime-register',
    label: 'Employee overtime register',
    icon: 'clock',
    section: 'production-planning',
    permission: 'PRODUCTION_PLANNING.OVERTIME_REGISTER:VIEW',
    requiresMfa: false,
    implemented: true,
  },
]

// Expense Hub merged module: React routes on /api/v1/expense-hub behind
// VITE_FEATURE_EXPENSE_HUB_MODULE (unset in these tests, so not implemented).
const eh = (id, path, label, icon, permission, extra = {}) => ({
  id,
  path: `/hr/expense-hub${path}`,
  label,
  icon,
  section: HR,
  subgroup: 'hr-expense-hub',
  permission: `EXPENSE_HUB.${permission}`,
  // Every function besides the own claims also needs hub access, which the server asks for first.
  ...(permission !== 'HUB:VIEW' && { alsoRequires: ['EXPENSE_HUB.HUB:VIEW'] }),
  requiresMfa: false,
  implemented: false,
  enabledBy: { env: 'VITE_FEATURE_EXPENSE_HUB_MODULE' },
  ...extra,
})
const EXPENSE_HUB_ROUTES = [
  eh('eh-home', '', 'Expense dashboard', 'layout-dashboard', 'HUB:VIEW', { exact: true }),
  eh('eh-expenses', '/expenses', 'My expenses', 'receipt', 'HUB:VIEW', { exact: true }),
  eh('eh-expense-new', '/expenses/new', 'New expense', 'circle-plus', 'HUB:VIEW'),
  eh('eh-expense', '/expenses/:expenseId', 'Expense', 'receipt', 'HUB:VIEW', { nav: false }),
  eh('eh-reports', '/reports', 'My expense reports', 'files', 'HUB:VIEW', { exact: true }),
  eh('eh-report', '/reports/:reportId', 'Expense report', 'file-text', 'HUB:VIEW', { nav: false }),
  eh('eh-status', '/status', 'Claim status', 'route', 'HUB:VIEW'),
  eh('eh-approvals', '/approvals', 'Claims to approve', 'clipboard-check', 'HUB:VIEW', {
    nav: false,
  }),
  eh('eh-audit', '/audit', 'Expense audit', 'shield-check', 'AUDIT:MANAGE', { exact: true }),
  eh('eh-audit-report', '/audit/:reportId', 'Audit a report', 'shield-check', 'AUDIT:MANAGE', {
    nav: false,
  }),
  eh('eh-payables', '/payables', 'Payables', 'landmark', 'PAYABLES:MANAGE'),
  eh('eh-quick-pays', '/quick-pays', 'Quick Pays', 'wallet', 'QUICK_PAYS:MANAGE'),
  eh('eh-readiness', '/readiness', 'Employee readiness', 'user-check', 'PREREQUISITES:VIEW'),
  eh('eh-setup-types', '/setup/expense-types', 'Expense types', 'list-checks', 'SETUP:VIEW'),
  eh('eh-setup-options', '/setup/options', 'Expense options', 'sliders-horizontal', 'SETUP:VIEW'),
  eh('eh-setup-audit-rules', '/setup/audit-rules', 'Audit rules', 'scan-search', 'SETUP:VIEW'),
  eh('eh-setup-history', '/setup/history', 'Setup history', 'history', 'SETUP:VIEW'),
  eh('eh-integrations', '/integrations', 'Fusion integrations', 'plug', 'INTEGRATIONS:VIEW'),
  eh('eh-dev-mail', '/dev/mail', 'Mail outbox', 'mail', 'INTEGRATIONS:RUN', { nav: false }),
  eh('eh-dev-fusion', '/dev/fusion', 'Fusion simulator', 'flask-conical', 'INTEGRATIONS:RUN', {
    nav: false,
  }),
]
// Attendance merged module (Attendance merge, Phase 2): React routes on /api/v1/attendance behind
// VITE_FEATURE_ATTENDANCE_MODULE (unset in these tests, so not implemented).
const att = (id, path, label, icon, permission, extra = {}) => ({
  id,
  path: `/hr/attendance${path}`,
  label,
  icon,
  section: HR,
  subgroup: 'hr-attendance',
  permission: `ATTENDANCE.${permission}`,
  requiresMfa: false,
  implemented: false,
  enabledBy: { env: 'VITE_FEATURE_ATTENDANCE_MODULE' },
  ...extra,
})
const ATTENDANCE_ROUTES = [
  att('att-dashboard', '', 'Attendance dashboard', 'layout-dashboard', 'DASHBOARD:VIEW', {
    exact: true,
  }),
  att(
    'att-employee-details',
    '/employee-details',
    'Employee details',
    'id-card',
    'EMPLOYEE_DETAILS:VIEW',
  ),
  att('att-absence', '/absence', 'Absence', 'calendar-x', 'ABSENCES:VIEW'),
  att('att-timesheet', '/timesheet', 'Timesheet', 'clock', 'TIMESHEET:VIEW'),
  att('att-alerts', '/alerts-exceptions', 'Alerts & exceptions', 'triangle-alert', 'ALERTS:VIEW'),
  att(
    'att-daily-attendance',
    '/daily-attendance',
    'Daily Attendance',
    'fingerprint',
    'DAILY_ATTENDANCE:VIEW',
  ),
  att(
    'att-leave-requests',
    '/leave-requests',
    'Leave Requests',
    'calendar-check',
    'LEAVE_REQUESTS:VIEW',
  ),
  att('att-manager', '/manager', 'Manager View', 'users-round', 'HUB:VIEW'),
  att('att-shifts', '/shifts', 'Shifts', 'clock', 'SHIFTS:VIEW'),
  att('att-sub-shifts', '/shift-details', 'Sub Shifts', 'layers', 'SHIFTS:VIEW', { exact: true }),
  att(
    'att-shift-week-manage',
    '/shift-details/manage',
    'Manage sub shifts',
    'layers',
    'SHIFTS:VIEW',
    { nav: false },
  ),
  att('att-shift-week', '/shift-details/:uuid', 'Shift weekly times', 'layers', 'SHIFTS:VIEW', {
    nav: false,
  }),
  att('att-timetable', '/timetable', 'Timetable', 'calendar-range', 'TIMETABLES:VIEW'),
  att('att-occasions', '/occasions', 'Occasions', 'party-popper', 'OCCASIONS:VIEW'),
  att(
    'att-attendance-card',
    '/attendance-card',
    'Attendance Card',
    'id-card',
    'ATTENDANCE_CARD:VIEW',
  ),
  att('att-payroll-file', '/payroll-file', 'Payroll File', 'banknote', 'PAYROLL_FILE:VIEW'),
  att('att-interface', '/interface', 'Attendance Interface', 'upload', 'ATTENDANCE_CARD:UPLOAD'),
  att('att-function-feature', '/function-feature', 'Function & Features', 'layers', 'HUB:VIEW'),
  // Contractors: own switch (decision D5, ADW-owned tables go live after their DDL and copy).
  att('att-contractors', '/contractors', 'Contractors', 'hard-hat', 'CONTRACTORS:VIEW', {
    exact: true,
    enabledBy: { env: 'VITE_FEATURE_ATTENDANCE_CONTRACTORS' },
  }),
  att(
    'att-contractor-employees',
    '/contractors/employees',
    'Contractor Employees',
    'users',
    'CONTRACTORS:VIEW',
    { enabledBy: { env: 'VITE_FEATURE_ATTENDANCE_CONTRACTORS' } },
  ),
  // Read only: the module's switch, not the contractors one.
  att(
    'att-contractor-summary',
    '/contractors/summary',
    'Contractor Summary',
    'chart-column',
    'CONTRACTOR_SUMMARY:VIEW',
  ),
]
const EXPECTED_ROUTES = [
  PRE_REGISTRY_ROUTES[0],
  NOTIFICATIONS_ROUTE,
  PRE_REGISTRY_ROUTES[1],
  ORIENTATION_ACTIVITIES_ROUTE,
  ...HR_RECRUITMENT_ROUTES,
  TALENT_DASHBOARD_ROUTE,
  ...HR_EMPLOYEE_SERVICES_ROUTES,
  ...HR_EMPLOYEE_SERVICES_FORM_ROUTES,
  ...HR_EMPLOYEE_CLEARANCE_ROUTES,
  ...HR_CHARTER_ROUTES,
  HR_SURVEY_FORM_ROUTE,
  ...HR_SALARY_CERTIFICATE_ROUTES,
  ...TRAINING_HUB_ROUTES,
  ...ATTENDANCE_ROUTES,
  ...EXPENSE_HUB_ROUTES,
  ...PRODUCTION_PLANNING_ROUTES,
  ...QUALITY_TECHNICAL_ROUTES,
  ...WORKFLOW_MANAGER_ROUTES,
  ...WORKFLOW_MANAGER_V2_ROUTES,
  ...PRE_REGISTRY_ROUTES.slice(2),
]
const withoutSubgroups = (routes) => routes.map(({ subgroup, ...route }) => route)
const CONTRACTOR_REGISTRATION_LINK = {
  id: 'attendance-contractor-registration',
  type: 'external',
  href: null,
  label: 'Contractor Registration',
  icon: 'user-plus',
  section: HR,
  implemented: false,
  permission: 'ATTENDANCE.HUB:VIEW',
  requiresMfa: false,
  // Replaced by the in-app Contractors pages, which have their own switch (D5).
  replacedBy: { env: 'VITE_FEATURE_ATTENDANCE_CONTRACTORS' },
}
// External hubs are navigation links only (no route); their address comes from the environment (unset in tests).
const EXTERNAL_HUBS = [
  CONTRACTOR_REGISTRATION_LINK,
  ...[
    ['training-hub-job-skill-matrix', 'Job skill matrix', 'grid-3x3'],
    ['training-hub-catalog', 'Training catalog', 'book-open'],
    ['training-hub-team-skills', 'Team skills', 'users'],
  ].map(([id, label, icon]) => ({
    id,
    type: 'external',
    href: null,
    label,
    icon,
    section: HR,
    implemented: false,
    permission: 'TRAINING_HUB.HUB:VIEW',
    requiresMfa: false,
    replacedBy: { env: 'VITE_FEATURE_TRAINING_HUB_MODULE' },
  })),
  {
    id: 'training-hub',
    type: 'external',
    href: null,
    label: 'Training Hub',
    icon: 'graduation-cap',
    section: HR,
    implemented: false,
    permission: 'TRAINING_HUB.HUB:VIEW',
    requiresMfa: false,
    replacedBy: { env: 'VITE_FEATURE_TRAINING_HUB_MODULE' },
  },
  {
    id: 'expense-hub',
    type: 'external',
    href: null,
    label: 'Expense Hub',
    icon: 'wallet-cards',
    section: HR,
    implemented: false,
    permission: 'EXPENSE_HUB.HUB:VIEW',
    requiresMfa: false,
    replacedBy: { env: 'VITE_FEATURE_EXPENSE_HUB_MODULE' },
  },
  {
    id: 'attendance-system',
    type: 'external',
    href: null,
    label: 'Attendance System',
    icon: 'calendar-clock',
    section: HR,
    implemented: false,
    permission: 'ATTENDANCE.HUB:VIEW',
    requiresMfa: false,
    replacedBy: { env: 'VITE_FEATURE_ATTENDANCE_MODULE' },
  },
]
const EXPECTED_NAVIGATION = [
  ...EXPECTED_ROUTES.slice(
    0,
    -(
      TRAINING_HUB_ROUTES.length +
      PRODUCTION_PLANNING_ROUTES.length +
      EXPENSE_HUB_ROUTES.length +
      ATTENDANCE_ROUTES.length +
      QUALITY_TECHNICAL_ROUTES.length +
      WORKFLOW_MANAGER_ROUTES.length +
      WORKFLOW_MANAGER_V2_ROUTES.length +
      PRE_REGISTRY_ROUTES.length -
      2
    ),
  ),
  // Sorted by order: the Talent Management hub links (300s), Training Hub pages (400s), then the
  // standalone hub links (500+).
  ...EXTERNAL_HUBS.slice(0, 3),
  ...TRAINING_HUB_ROUTES,
  ...PRODUCTION_PLANNING_ROUTES,
  ...EXTERNAL_HUBS.slice(3),
  ...ATTENDANCE_ROUTES,
  ...EXPENSE_HUB_ROUTES,
  ...QUALITY_TECHNICAL_ROUTES,
  ...WORKFLOW_MANAGER_ROUTES,
  ...WORKFLOW_MANAGER_V2_ROUTES,
  ...PRE_REGISTRY_ROUTES.slice(2),
]

test('the derived routes, sections and permission names match the active modules', () => {
  assert.deepEqual(withoutSubgroups(plain(appRoutes)), withoutSubgroups(EXPECTED_ROUTES))
  assert.deepEqual(
    withoutSubgroups(plain(navigationEntries)).sort((a, b) => a.id.localeCompare(b.id)),
    withoutSubgroups(EXPECTED_NAVIGATION).sort((a, b) => a.id.localeCompare(b.id)),
    'the external hubs are the only entries without a route',
  )
  assert.deepEqual(
    withoutSubgroups(plain(navigationEntries.filter((route) => route.type !== 'external'))),
    withoutSubgroups(EXPECTED_ROUTES),
    'internal navigation stays unchanged',
  )
  assert.deepEqual(
    plain(navigationEntries.filter((route) => route.type === 'external')).map(
      ({ id, href, implemented }) => ({ id, href, implemented }),
    ),
    [
      { id: 'attendance-contractor-registration', href: null, implemented: false },
      { id: 'training-hub-job-skill-matrix', href: null, implemented: false },
      { id: 'training-hub-catalog', href: null, implemented: false },
      { id: 'training-hub-team-skills', href: null, implemented: false },
      { id: 'training-hub', href: null, implemented: false },
      { id: 'expense-hub', href: null, implemented: false },
      { id: 'attendance-system', href: null, implemented: false },
    ],
    'only configured hub links are included, and unresolved links stay hidden',
  )
  for (const [index, route] of withoutSubgroups(appRoutes).entries()) {
    assert.deepEqual(
      Object.keys(route),
      Object.keys(withoutSubgroups(EXPECTED_ROUTES)[index]),
      `${route.id}: same fields, same order`,
    )
  }
  assert.deepEqual(plain(navigationSections), [
    { id: 'workspace', label: 'Workspace', icon: 'layout-dashboard', standalone: true },
    {
      id: HR,
      label: 'Human resources',
      icon: 'users-round',
      subgroups: [
        {
          id: 'hr-recruitment',
          label: 'Recruitment',
          icon: 'user-plus',
          description: 'From requisition to probation',
          order: 100,
        },
        {
          id: TALENT_MANAGEMENT,
          label: 'Talent Management',
          icon: 'layers',
          description: 'Performance, recognition and skills',
          order: 200,
        },
        {
          id: 'hr-training-hub',
          label: 'Training Hub',
          icon: 'graduation-cap',
          description: 'Training requests, skills and sessions',
          order: 250,
        },
        {
          id: 'hr-attendance',
          label: 'Attendance',
          icon: 'calendar-clock',
          description: 'Attendance overview, timesheets, absence and exceptions',
          order: 275,
        },
        {
          id: 'hr-expense-hub',
          label: 'Expense Hub',
          icon: 'wallet-cards',
          description: 'Expense claims, audit and payment',
          order: 285,
        },
        {
          id: EMPLOYEE_SERVICES,
          label: 'Employee Services',
          icon: 'briefcase-business',
          description:
            'Personal status, transfers, contractor registration, leave, ideas and clearance',
          order: 300,
        },
        {
          id: 'hr-letters',
          label: 'Letters',
          icon: 'mail',
          description: 'Salary certificates and letters',
          order: 400,
        },
        {
          id: 'hr-reports',
          label: 'Reports',
          icon: 'chart-column',
          description: 'HR reports',
          order: 500,
        },
      ],
    },
    {
      id: 'production-planning',
      label: 'Production & Planning',
      icon: 'factory',
      subgroups: [
        {
          id: 'production-planning-forms',
          label: 'Production & Planning',
          icon: 'factory',
          description: 'Material disposal and recycling, overtime requisitions and register',
          order: 100,
        },
      ],
    },
    { id: 'quality-technical', label: 'Quality & Technical', icon: 'flask-conical' },
    { id: 'finance', label: 'Finance', icon: 'wallet-cards' },
    { id: 'workflow-manager', label: 'Workflow Manager', icon: 'workflow' },
    {
      id: 'workflow-manager-v2',
      label: 'Workflow Manager V2',
      icon: 'git-branch',
      subgroups: [
        {
          id: 'wf2-work',
          label: 'My work',
          icon: 'inbox',
          description: 'Approvals, questions and delegations',
          order: 100,
        },
        {
          id: 'wf2-setup',
          label: 'Setup',
          icon: 'settings-2',
          description: 'Forms, workflows and emails',
          order: 200,
        },
        {
          id: 'wf2-admin',
          label: 'Administration',
          icon: 'shield-check',
          description: 'Monitoring, emails and problems',
          order: 300,
        },
      ],
    },
    {
      id: 'security',
      label: 'Security administration',
      icon: 'shield-check',
      subgroups: [
        {
          id: 'security-admin',
          label: 'Security administration',
          icon: 'shield-check',
          description: 'Accounts, roles and permissions',
        },
      ],
    },
    {
      id: 'account',
      label: 'My account',
      icon: 'user-round',
      subgroups: [
        {
          id: 'account-settings',
          label: 'My account',
          icon: 'user-round',
          description: 'Password and authentication',
        },
      ],
    },
  ])
  assert.deepEqual(plain(PERMISSIONS), {
    USER_ACCOUNTS_VIEW: `${SA}.USER_ACCOUNTS:VIEW`,
    ROLES_VIEW: `${SA}.ROLES:VIEW`,
    USER_ROLES_VIEW: `${SA}.USER_ROLES:VIEW`,
    ROLE_PERMISSIONS_VIEW: `${SA}.ROLE_PERMISSIONS:VIEW`,
    PERMISSION_CATALOG_VIEW: `${SA}.PERMISSION_CATALOG:VIEW`,
    USER_PERMISSION_OVERRIDES_VIEW: `${SA}.USER_PERMISSION_OVERRIDES:VIEW`,
    SECURITY_AUDIT_VIEW: `${SA}.SECURITY_AUDIT:VIEW`,
  })
  assert.ok(Object.isFrozen(appRoutes) && appRoutes.every(Object.isFrozen))
  assert.deepEqual(
    registeredModules.map((module) => module.code),
    [
      'COMMON',
      SA,
      'HR',
      'HR_EMPLOYEE_SERVICES',
      'QUALITY_TECHNICAL',
      WF,
      WF2,
      'TRAINING_HUB',
      'EXPENSE_HUB',
      'ATTENDANCE',
      'PRODUCTION_PLANNING',
    ],
  )
  assert.deepEqual(
    registry.permissions.filter((p) => p.moduleCode === SA).map((p) => p.key),
    SECURITY_RESOURCES.flatMap((r) => r.actions.map((a) => `${SA}.${r.code}:${a}`)),
  )
  assert.deepEqual(registeredModules.find((module) => module.code === 'COMMON').resources, [])
})

test('Expense Hub is listed in HR and keeps its configured external destination', () => {
  const expenseHub = registry.entries.find((entry) => entry.id === 'expense-hub')
  assert.equal(expenseHub.section, HR)
  assert.equal(expenseHub.type, 'external')
  assert.deepEqual(expenseHub.href, { env: 'VITE_EXTERNAL_EXPENSE_HUB' })
  assert.equal(
    appRoutes.some((route) => route.id === 'expense-hub'),
    false,
  )
  assert.equal(
    resolveExternalHref(expenseHub.href, {
      VITE_EXTERNAL_EXPENSE_HUB: 'https://expense.example.com/',
    }),
    'https://expense.example.com/',
  )
})

test('every implemented internal route has exactly one React Router entry with the same path, and back', async () => {
  const router = (await read('../src/app/router.jsx')).replace(/\s+/g, ' ')
  const routeMatches = [
    ...router.matchAll(
      /path: '([^']+)', handle: \{ routeId: '([^']+)' \}, element: \(?\s*<([A-Za-z][A-Za-z0-9]*)/g,
    ),
  ]
  const routerRoutes = routeMatches
    .filter(([, , , component]) => component !== 'LegacyEmployeeServicesRedirect')
    .map(([, path, id]) => ({ id, path: `/${path}` }))
  const legacyRedirects = routeMatches.filter(
    ([, , , component]) => component === 'LegacyEmployeeServicesRedirect',
  )
  // The source lists every page that is implemented with all feature switches
  // on; the router keeps only this build's implemented pages (implementedOnly).
  const allSwitchesOn = Object.fromEntries(
    registry.entries.filter((e) => e.enabledBy).map((e) => [e.enabledBy.env, 'true']),
  )
  const switchable = resolveNavigationEntries(registry.entries, allSwitchesOn).filter(
    (r) => r.type !== 'external' && r.implemented,
  )
  assert.deepEqual(
    routerRoutes.map((r) => `${r.id} ${r.path}`).sort(),
    switchable.map((r) => `${r.id} ${r.path}`).sort(),
  )
  assert.ok(implementedRoutes.every((r) => routerRoutes.some((line) => line.id === r.id)))
  assert.equal(
    legacyRedirects.length,
    6,
    'legacy Talent Management links redirect to Employee Services',
  )
  assert.match(router, /children: implementedOnly\(\[/)
  assert.ok(
    !routerRoutes.some((r) => r.id === 'security-audit'),
    'unimplemented pages are never routed',
  )
})

test('Security Administration equals the complete backend catalogue: 8 resources, 23 permissions', () => {
  const module = registeredModules.find((item) => item.code === SA)
  assert.equal(module.name, SECURITY_MODULE.name)
  assert.equal(module.description, SECURITY_MODULE.description)
  assert.equal(module.displayOrder, SECURITY_MODULE.displayOrder)
  assert.deepEqual(
    module.resources.map(({ code, name, actions }) => ({ code, name, actions: [...actions] })),
    SECURITY_RESOURCES.map(({ code, name, actions }) => ({ code, name, actions: [...actions] })),
  )
  const backend = SECURITY_RESOURCES.flatMap((r) => r.actions.map((a) => `${SA}.${r.code}:${a}`))
  const registered = registry.permissions.filter((p) => p.moduleCode === SA).map((p) => p.key)
  assert.equal(module.resources.length, 8)
  assert.equal(registered.length, 23)
  assert.deepEqual(registered, backend)
  assert.deepEqual(registered, backend)
  assert.deepEqual(
    registeredModules.find((item) => item.code === 'COMMON').resources,
    [],
    'the common module adds no permissions',
  )
  for (const [resource, actions] of [
    [REQ, ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'MANAGE_ATTACHMENTS']],
    [INTERVIEW, ['VIEW', 'CREATE', 'UPDATE', 'DELETE']],
    [OFFER, ['VIEW', 'CREATE', 'UPDATE', 'DELETE']],
    ['HR.ORIENTATION_ACTIVITIES', ['VIEW', 'COMPLETE', 'SCHEDULE', 'ASSIGN']],
  ]) {
    assert.deepEqual(
      registry.permissions
        .filter((permission) => permission.key.startsWith(`${resource}:`))
        .map((permission) => permission.key),
      actions.map((action) => `${resource}:${action}`),
    )
  }
  assert.deepEqual(
    registry.permissions
      .filter((permission) => permission.key.startsWith(`${ARABIC_SALARY_CERTIFICATES}:`))
      .map((permission) => permission.key),
    [
      `${ARABIC_SALARY_CERTIFICATES}:VIEW`,
      `${ARABIC_SALARY_CERTIFICATES}:CREATE`,
      `${ARABIC_SALARY_CERTIFICATES}:UPDATE`,
      `${ARABIC_SALARY_CERTIFICATES}:DELETE`,
    ],
  )
  assert.deepEqual(
    registry.permissions
      .filter((permission) => permission.key.startsWith(`${ENGLISH_SALARY_CERTIFICATES}:`))
      .map((permission) => permission.key),
    [
      `${ENGLISH_SALARY_CERTIFICATES}:VIEW`,
      `${ENGLISH_SALARY_CERTIFICATES}:CREATE`,
      `${ENGLISH_SALARY_CERTIFICATES}:UPDATE`,
      `${ENGLISH_SALARY_CERTIFICATES}:DELETE`,
    ],
  )
  assert.deepEqual(
    registry.permissions
      .filter((permission) => permission.key.startsWith(`${BUSINESS_VISA_LETTERS}:`))
      .map((permission) => permission.key),
    [
      `${BUSINESS_VISA_LETTERS}:VIEW`,
      `${BUSINESS_VISA_LETTERS}:CREATE`,
      `${BUSINESS_VISA_LETTERS}:UPDATE`,
      `${BUSINESS_VISA_LETTERS}:DELETE`,
    ],
  )
  assert.deepEqual(
    registry.permissions
      .filter((permission) => permission.key.startsWith(`${TOURIST_VISA_LETTERS}:`))
      .map((permission) => permission.key),
    [
      `${TOURIST_VISA_LETTERS}:VIEW`,
      `${TOURIST_VISA_LETTERS}:CREATE`,
      `${TOURIST_VISA_LETTERS}:UPDATE`,
      `${TOURIST_VISA_LETTERS}:DELETE`,
    ],
  )
  assert.deepEqual(
    registry.permissions
      .filter((permission) => permission.key.startsWith(`${WARNING_LETTERS}:`))
      .map((permission) => permission.key),
    [
      `${WARNING_LETTERS}:VIEW`,
      `${WARNING_LETTERS}:CREATE`,
      `${WARNING_LETTERS}:UPDATE`,
      `${WARNING_LETTERS}:DELETE`,
    ],
  )
  for (const key of Object.values(SECURITY_ACTIONS))
    assert.ok(registered.includes(key), `${key} is registered`)
  for (const key of new Set(
    navigationEntries.flatMap((e) => [e.permission, ...(e.alsoRequires || [])]).filter(Boolean),
  )) {
    assert.ok(
      registry.permissions.some((permission) => permission.key === key),
      `navigation uses only registered permissions: ${key}`,
    )
  }
})

test('common links need authentication only; Security Administration keeps permission, alsoRequires and MFA', () => {
  const common = appRoutes
    .filter((route) => !route.permission && route.implemented)
    .map((route) => route.id)
  assert.deepEqual(common, [
    'dashboard',
    'notifications',
    'pending-worklist',
    'account-password',
    'account-authenticator',
  ])
  for (const access of [
    { status: 'loading' },
    { status: 'error' },
    { status: 'ready', has: () => false },
  ]) {
    for (const id of common)
      assert.equal(
        routeAccess(
          appRoutes.find((r) => r.id === id),
          access,
        ),
        'allowed',
      )
    for (const { id } of HR_RECRUITMENT_ROUTES.filter((route) => route.enabledBy))
      assert.equal(
        routeAccess(
          appRoutes.find((r) => r.id === id),
          access,
        ),
        'unavailable',
        `${id} is switched off`,
      )
  }
  const security = appRoutes.filter((route) => route.section === 'security')
  assert.ok(
    HR_RECRUITMENT_ROUTES.every(
      (expected) =>
        appRoutes.find((route) => route.id === expected.id)?.permission === expected.permission,
    ),
  )
  for (const route of appRoutes.filter(
    (item) => item.section === HR && item.permission && !item.enabledBy,
  )) {
    assert.equal(routeAccess(route, { status: 'loading' }), 'pending')
    assert.equal(routeAccess(route, { status: 'ready', has: () => false }), 'denied')
  }
  assert.ok(
    security.every((route) => route.requiresMfa === true && route.permission.startsWith(`${SA}.`)),
  )
  const all = { status: 'ready', has: () => true, mfaVerified: false, adminMfaRequired: true }
  assert.ok(
    security
      .filter((r) => r.implemented)
      .every((route) => routeAccess(route, all) === 'mfa_required'),
  )
  assert.ok(
    security
      .filter((r) => r.implemented)
      .every((route) => routeAccess(route, { ...all, adminMfaRequired: false }) === 'allowed'),
  )
  const userRoles = appRoutes.find((r) => r.id === 'user-roles')
  const withoutAccounts = {
    status: 'ready',
    mfaVerified: true,
    has: (key) => key !== PERMISSIONS.USER_ACCOUNTS_VIEW,
  }
  assert.equal(routeAccess(userRoles, withoutAccounts), 'denied')
  assert.equal(
    routeAccess(
      appRoutes.find((r) => r.id === 'security-audit'),
      { ...all, mfaVerified: true },
    ),
    'unavailable',
  )
})

// ---------------------------------------------------------------- external destinations

test('external URLs: absolute https or loopback http with a host name or IP address and no credentials', () => {
  for (const url of [
    'https://reports.example.com/production',
    'https://10.20.30.40:8443/portal?plant=1',
    'https://[2001:db8::1]/x',
    'http://localhost:7384',
    'http://127.0.0.1:7384',
    'http://[::1]:7384',
  ])
    assert.ok(validateExternalUrl(url), url)
  for (const url of [
    'http://reports.example.com',
    'http://localhost.evil.example',
    'javascript:alert(1)',
    'data:text/html,x',
    '//reports.example.com',
    'https://user:pass@reports.example.com',
    'https://token@reports.example.com',
    'https://reports.example.com/a b',
    'https://reports.example.com\\x',
    '/dashboard',
    'ftp://files.example.com',
    '',
    null,
    42,
  ])
    assert.equal(validateExternalUrl(url), null, String(url))
  assert.equal(
    resolveExternalHref(
      { env: 'VITE_EXTERNAL_PORTAL' },
      { VITE_EXTERNAL_PORTAL: ' https://10.0.0.5/portal ' },
    ),
    'https://10.0.0.5/portal',
  )
  assert.equal(resolveExternalHref({ env: 'VITE_EXTERNAL_PORTAL' }, {}), null, 'unresolved')
  assert.equal(
    resolveExternalHref(
      { env: 'VITE_EXTERNAL_PORTAL' },
      { VITE_EXTERNAL_PORTAL: 'http://10.0.0.5' },
    ),
    null,
    'invalid',
  )
  assert.equal(
    resolveExternalHref(
      { env: 'VITE_EXTERNAL_PORTAL' },
      { VITE_EXTERNAL_PORTAL: 'http://localhost:7384' },
    ),
    'http://localhost:7384/',
    'local development link',
  )
})

function moduleWith(navigation, extra = {}) {
  return defineModule({
    code: 'TEST_MODULE',
    name: 'Test',
    displayOrder: 1,
    resources: [{ code: 'THINGS', name: 'Things', actions: ['VIEW', 'RUN'], navigation }],
    ...extra,
  })
}
const GROUPS = [{ id: 'g', label: 'Group', icon: 'circle' }]

test('navigation type: missing or internal is a route; only explicit external is external; others fail', () => {
  const built = buildRegistry(
    [
      moduleWith([
        { id: 'a', path: '/a', title: 'A', icon: 'circle', group: 'g', order: 1 },
        { id: 'b', type: 'internal', path: '/b', title: 'B', icon: 'circle', group: 'g', order: 2 },
        {
          id: 'c',
          type: 'external',
          href: 'https://c.example.com/',
          title: 'C',
          icon: 'circle',
          group: 'g',
          order: 3,
        },
      ]),
    ],
    GROUPS,
  )
  assert.deepEqual(
    built.entries.map((e) => [e.id, e.type ?? 'internal', e.path ?? e.href]),
    [
      ['a', 'internal', '/a'],
      ['b', 'internal', '/b'],
      ['c', 'external', 'https://c.example.com/'],
    ],
  )
  for (const type of ['link', 'EXTERNAL', null, '']) {
    assert.throws(
      () =>
        moduleWith([
          { id: 'x', type, path: '/x', title: 'X', icon: 'circle', group: 'g', order: 1 },
        ]),
      /unknown navigation type/,
    )
  }
})

test('an env external destination can open a page under its base URL', () => {
  const env = {
    VITE_EXTERNAL_HUB: 'https://hub.example.com/',
    VITE_EXTERNAL_SUB: 'https://example.com/hub?x=1#top',
  }
  assert.equal(
    resolveExternalHref({ env: 'VITE_EXTERNAL_HUB', path: '/jsm' }, env),
    'https://hub.example.com/jsm',
  )
  assert.equal(
    resolveExternalHref({ env: 'VITE_EXTERNAL_SUB', path: '/team/skills' }, env),
    'https://example.com/hub/team/skills',
    'a base path is kept; its query and fragment are not',
  )
  assert.equal(resolveExternalHref({ env: 'VITE_EXTERNAL_MISSING', path: '/jsm' }, env), null)
  for (const path of ['jsm', '/JSM', '/a?b', '/../x', '//evil.example.com', '/a/']) {
    assert.throws(
      () =>
        moduleWith([
          {
            id: 'hub',
            type: 'external',
            href: { env: 'VITE_EXTERNAL_HUB', path },
            title: 'Hub',
            icon: 'circle',
            group: 'g',
            order: 1,
          },
        ]),
      /href\.path must be a lower-case page path/,
      path,
    )
  }
})

test('replacedBy hides an external entry while the in-app module that replaces it is on', () => {
  const external = {
    id: 'hub',
    type: 'external',
    href: { env: 'VITE_EXTERNAL_HUB' },
    replacedBy: { env: 'VITE_FEATURE_HUB_MODULE' },
    title: 'Hub',
    icon: 'circle',
    group: 'g',
    order: 1,
  }
  const { entries } = buildRegistry([moduleWith([external])], GROUPS)
  const hub = (env) =>
    resolveNavigationEntries(entries, { VITE_EXTERNAL_HUB: 'https://hub.example.com/', ...env })[0]
  assert.equal(hub({ VITE_FEATURE_HUB_MODULE: 'true' }).implemented, false)
  assert.equal(hub({ VITE_FEATURE_HUB_MODULE: 'false' }).implemented, true)
  assert.equal(hub({ DEV: true }).implemented, false, 'unset: follows the module switch (dev on)')
  assert.equal(hub({ DEV: false }).implemented, true, 'unset: production keeps the link')
  assert.throws(
    () => moduleWith([{ ...external, replacedBy: { env: 'VITE_EXTERNAL_HUB' } }]),
    /replacedBy\.env must name a VITE_FEATURE_\* variable|enabledBy\.env must name/,
  )
  assert.throws(
    () =>
      moduleWith([
        {
          id: 'page',
          path: '/page',
          replacedBy: { env: 'VITE_FEATURE_HUB_MODULE' },
          title: 'Page',
          icon: 'circle',
          group: 'g',
          order: 1,
        },
      ]),
    /replacedBy applies to external entries only/,
  )
})

test('external entries are permission-filtered, hidden when unresolved and never routed or matched', async () => {
  const built = buildRegistry(
    [
      moduleWith([
        {
          id: 'reports',
          type: 'external',
          href: 'https://reports.example.com/',
          title: 'Reports',
          icon: 'circle',
          group: 'security',
          order: 1,
          requiredAction: 'RUN',
        },
        {
          id: 'portal',
          type: 'external',
          href: { env: 'VITE_EXTERNAL_TEST_PORTAL' },
          title: 'Portal',
          icon: 'circle',
          group: 'security',
          order: 2,
        },
      ]),
    ],
    NAVIGATION_GROUPS,
  )
  const entries = built.entries.map((entry) => {
    const href = resolveExternalHref(entry.href, {})
    return { ...entry, href, implemented: entry.implemented && href !== null }
  })
  const allowed = { status: 'ready', mfaVerified: true, has: () => true }
  const denied = { status: 'ready', mfaVerified: true, has: (key) => !key.endsWith(':RUN') }
  assert.deepEqual(
    authorizedNavigation(allowed, entries)[0].items.map((e) => e.id),
    ['reports'],
    'unresolved env hidden',
  )
  assert.deepEqual(authorizedNavigation(denied, entries), [], 'requires its permission')
  assert.deepEqual(paletteCommands(allowed, 'authenticated', entries), [
    {
      id: 'reports',
      label: 'Reports',
      icon: 'circle',
      href: 'https://reports.example.com/',
      external: true,
      group: 'Security administration',
    },
  ])
  assert.ok(
    appRoutes.every((route) => route.type !== 'external' && route.path),
    'no external entry is an app route',
  )
  assert.equal(findAppRoute('https://reports.example.com/'), null)
  const link = (await read('../src/components/navigation/ExternalNavigationLink.jsx')).replace(
    /\s+/g,
    ' ',
  )
  assert.match(link, /target=\{EXTERNAL_LINK_TARGET\} rel=\{EXTERNAL_LINK_REL\}/)
  const destinations = await read('../src/config/externalDestinations.js')
  assert.match(destinations, /EXTERNAL_LINK_TARGET = '_blank'/)
  assert.match(destinations, /EXTERNAL_LINK_REL = 'noopener noreferrer'/)
  assert.match(destinations, /EXTERNAL_WINDOW_FEATURES = 'noopener,noreferrer'/)
  const palette = await read('../src/components/layout/CommandPalette.jsx')
  assert.match(
    palette,
    /window\.open\(item\.href, EXTERNAL_LINK_TARGET, EXTERNAL_WINDOW_FEATURES\)/,
  )
  for (const file of ['layout/Sidebar.jsx', 'layout/Header.jsx']) {
    assert.match(
      await read(`../src/components/${file}`),
      /type === 'external'[\s\S]*ExternalNavigationLink/,
      file,
    )
  }
})

// ---------------------------------------------------------------- validation

test('definitions are validated: duplicates, unknown actions, references, groups and fields fail', () => {
  const entry = (overrides = {}) => ({
    id: 'x',
    path: '/x',
    title: 'X',
    icon: 'circle',
    group: 'g',
    order: 1,
    ...overrides,
  })
  const cases = [
    [
      () => defineModule({ code: 'bad', name: 'Bad', displayOrder: 1, resources: [] }),
      /code must match/,
    ],
    [
      () =>
        defineModule({
          code: 'M',
          name: 'M',
          displayOrder: 1,
          resources: [{ code: 'R', name: 'R', actions: ['VIEW', 'VIEW'] }],
        }),
      /duplicate action/,
    ],
    [
      () =>
        defineModule({
          code: 'M',
          name: 'M',
          displayOrder: 1,
          resources: [{ code: 'R', name: 'R', actions: ['FLY'] }],
        }),
      /not in the standard action catalogue/,
    ],
    [
      () =>
        defineModule({
          code: 'M',
          name: 'M',
          displayOrder: 1,
          resources: [
            { code: 'R', name: 'R', actions: ['VIEW'] },
            { code: 'R', name: 'R2', actions: ['VIEW'] },
          ],
        }),
      /duplicate resource code/,
    ],
    [
      () =>
        defineModule({
          code: 'M',
          name: 'M',
          displayOrder: 1,
          resources: [{ code: 'R', name: 'R', actions: ['VIEW'], extra: 1 }],
        }),
      /unknown property "extra"/,
    ],
    [
      () => moduleWith([entry({ requiredAction: 'APPROVE' })]),
      /requiredAction APPROVE is not an action/,
    ],
    [
      () => moduleWith([entry({ href: 'https://x.example.com' })]),
      /internal entry has a path, not an href/,
    ],
    [
      () => moduleWith([entry({ type: 'external', href: 'https://x.example.com' })]),
      /external entry has an href, not a path/,
    ],
    [
      () =>
        moduleWith([entry({ path: undefined, type: 'external', href: 'http://x.example.com' })]),
      /absolute https URL/,
    ],
    [
      () =>
        moduleWith([
          entry({ path: undefined, type: 'external', href: { env: 'VITE_API_BASE_URL' } }),
        ]),
      /VITE_EXTERNAL_/,
    ],
    [
      () =>
        moduleWith([
          entry({ path: undefined, type: 'external', href: 'https://x.example.com', hidden: true }),
        ]),
      /cannot be hidden/,
    ],
    [() => moduleWith([entry({ path: 'relative' })]), /absolute application route/],
    [() => moduleWith([entry({ enabledBy: { env: 'VITE_API_BASE_URL' } })]), /VITE_FEATURE_/],
    [() => moduleWith([entry({ enabledBy: 'VITE_FEATURE_X' })]), /enabledBy: must be an object/],
    [
      () => moduleWith([entry({ enabledBy: { env: 'VITE_FEATURE_X', default: true } })]),
      /unknown property "default"/,
    ],
    [
      () =>
        moduleWith([
          entry({
            path: undefined,
            type: 'external',
            href: 'https://x.example.com',
            enabledBy: { env: 'VITE_FEATURE_X' },
          }),
        ]),
      /internal entries only/,
    ],
    [
      () =>
        defineModule({
          code: 'C',
          name: 'C',
          rbac: false,
          navigation: [entry({ requiredAction: 'VIEW' })],
        }),
      /require no permission/,
    ],
    [
      () => buildRegistry([moduleWith([entry(), entry({ path: '/y', order: 2 })])], GROUPS),
      /duplicate navigation id/,
    ],
    [
      () => buildRegistry([moduleWith([entry(), entry({ id: 'y', order: 2 })])], GROUPS),
      /duplicate route path/,
    ],
    [
      () => buildRegistry([moduleWith([entry(), entry({ id: 'y', path: '/y' })])], GROUPS),
      /order 1 is already used/,
    ],
    [() => buildRegistry([moduleWith([entry({ group: 'nope' })])], GROUPS), /unknown group/],
    [
      () => buildRegistry([moduleWith([entry({ alsoRequires: ['OTHER:VIEW'] })])], GROUPS),
      /not a registered permission/,
    ],
    [
      () => buildRegistry([moduleWith([entry({ anyOf: ['OTHER:VIEW'] })])], GROUPS),
      /anyOf .*not a registered permission/,
    ],
    [
      () => buildRegistry([moduleWith([entry({ listedWhen: { anyOf: ['OTHER:VIEW'] } })])], GROUPS),
      /listedWhen\.anyOf .*not a registered permission/,
    ],
    [() => moduleWith([entry({ anyOf: [] })]), /must not be empty/],
    [() => moduleWith([entry({ listedWhen: {} })]), /listedWhen needs anyOf or facts/],
    [() => moduleWith([entry({ listedWhen: { facts: ['Team'] } })]), /invalid listedWhen fact/],
    [() => buildRegistry([moduleWith([]), moduleWith([])], GROUPS), /duplicate module code/],
    [() => buildRegistry([{ code: 'RAW', resources: [] }], GROUPS), /defineModule/],
  ]
  for (const [run, message] of cases)
    assert.throws(
      run,
      (error) => error instanceof RegistryError && message.test(error.message),
      String(message),
    )
  // Cross-module navigation ids and paths are checked across the whole registry.
  assert.throws(
    () =>
      buildRegistry(
        [
          ...registeredModules,
          defineModule({
            code: 'OTHER',
            name: 'Other',
            displayOrder: 5,
            resources: [
              {
                code: 'R',
                name: 'R',
                actions: ['VIEW'],
                navigation: [
                  {
                    id: 'roles',
                    path: '/other',
                    title: 'O',
                    icon: 'circle',
                    group: 'security',
                    order: 99,
                  },
                ],
              },
            ],
          }),
        ],
        NAVIGATION_GROUPS,
      ),
    /duplicate navigation id/,
  )
})

test('the action catalogue keeps every existing code and satisfies the Oracle ACTION_CODE rule', () => {
  const existing = [
    'VIEW',
    'CREATE',
    'UPDATE',
    'DEACTIVATE',
    'ACTIVATE',
    'DISABLE',
    'REVOKE_SESSIONS',
    'MANAGE',
    'GRANT',
    'REVOKE',
    'ASSIGN',
    'ISSUE',
    'EXPORT',
  ]
  for (const code of existing) assert.ok(isStandardAction(code), code)
  for (const [code, item] of Object.entries(STANDARD_ACTIONS)) {
    assert.equal(item.code, code)
    assert.match(code, /^[A-Z][A-Z0-9_]*$/)
    assert.ok(code.length <= 40 && item.name && item.category && item.description)
  }
  assert.equal(isStandardAction('toString'), false)
})

// ---------------------------------------------------------------- example isolation and purity

test('the example is valid on its own but never imported, registered or routed', async () => {
  const example = buildRegistry(EXAMPLE_MODULES, EXAMPLE_GROUPS)
  assert.equal(
    example.entries.find((e) => e.id === 'example-sales-orders').type,
    undefined,
    'default internal',
  )
  assert.equal(
    example.entries.find((e) => e.id === 'example-production-dashboard').type,
    'external',
  )
  assert.ok(
    EXAMPLE_MODULES.find((m) => m.code === 'EXAMPLE_PRODUCTION').resources.some(
      (r) => !r.navigation.length,
    ),
  )

  const exampleIds = new Set(example.entries.map((e) => e.id))
  const exampleCodes = new Set(EXAMPLE_MODULES.map((m) => m.code))
  assert.ok(!navigationEntries.some((e) => exampleIds.has(e.id) || e.path?.startsWith('/example')))
  assert.ok(!registeredModules.some((m) => exampleCodes.has(m.code)))

  const files = await readdir(new URL('../src/', import.meta.url), { recursive: true })
  for (const file of files.filter(
    (f) => /\.(jsx?|mjs)$/.test(f) && !f.endsWith('module-registry.example.js'),
  )) {
    const source = await read(`../src/${file.replaceAll('\\', '/')}`)
    assert.doesNotMatch(
      source,
      /(from|import\()\s*['"][^'"]*module-registry\.example/,
      `${file} must not import the example`,
    )
  }
})

test('registry definitions are plain JavaScript usable by Node.js tooling (no React, Vite or aliases)', async () => {
  const dir = new URL('../src/config/registry/', import.meta.url)
  const files = (await readdir(dir, { recursive: true })).filter((f) => f.endsWith('.js'))
  assert.ok(files.length >= 6)
  for (const file of files) {
    const source = await read(`../src/config/registry/${file.replaceAll('\\', '/')}`)
    assert.doesNotMatch(
      source,
      /import\.meta|from ['"](react|react-router|vite)|from ['"]@\//,
      file,
    )
  }
})

test('exact entries are highlighted only on their own path (Workflow Manager V2 overview)', () => {
  const built = buildRegistry(
    [
      moduleWith([
        {
          id: 'home',
          path: '/area',
          title: 'Home',
          icon: 'circle',
          group: 'g',
          order: 1,
          exact: true,
        },
        { id: 'list', path: '/area/list', title: 'List', icon: 'circle', group: 'g', order: 2 },
      ]),
    ],
    GROUPS,
  )
  assert.deepEqual(
    built.entries.map((e) => [e.id, e.exact === true]),
    [
      ['home', true],
      ['list', false],
    ],
  )
  assert.ok(!('exact' in built.entries[1]), 'the flag is only present when set')
  assert.throws(
    () =>
      moduleWith([
        { id: 'x', path: '/x', title: 'X', icon: 'circle', group: 'g', order: 1, exact: 'yes' },
      ]),
    /must be true or false/,
  )
  const overview = registry.entries.find((e) => e.id === 'wf2-overview')
  assert.equal(overview?.exact, true)
})

// ---------------------------------------------------------------- HRMS hubs (hub unification plan)
test('every HRMS hub link requires that hub’s HUB:VIEW permission from Security Administration', () => {
  const hubs = {
    TRAINING_HUB: 'training-hub',
    EXPENSE_HUB: 'expense-hub',
    ATTENDANCE: 'attendance-system',
  }
  for (const [moduleCode, entryPrefix] of Object.entries(hubs)) {
    assert.ok(
      registry.permissions.some((p) => p.key === `${moduleCode}.HUB:VIEW`),
      `${moduleCode} registers its access permission`,
    )
    const links = registry.entries.filter((entry) => entry.id.startsWith(entryPrefix))
    assert.ok(links.length > 0, `${moduleCode} has a navigation link`)
    for (const link of links) {
      assert.equal(link.type, 'external')
      assert.equal(link.permission, `${moduleCode}.HUB:VIEW`, `${link.id} is permission-gated`)
    }
  }
  const common = registeredModules.find((module) => module.code === 'COMMON')
  assert.equal(
    common.navigation.some((entry) => entry.type === 'external'),
    false,
    'no hub link is open to every signed-in user',
  )
})
