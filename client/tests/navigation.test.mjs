// Stage 2: shared route/navigation configuration, route guard decisions,
// sidebar, command palette, dashboard and demo-route isolation.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  PERMISSIONS,
  appRoutes,
  authorizedNavigation,
  canAccessRoute,
  findAppRoute,
  implementedRoutes,
  navigationSections,
  paletteCommands,
  routeAccess,
  searchCommands,
} from '../src/config/appNavigation.js'
import { orvexaDemoRoutes } from '../src/config/orvexaRoutes.js'
import {
  formatDateTime,
  groupPermissions,
  humanizeCode,
} from '../src/features/security-administration/permissionPresentation.js'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')

// Permission states as exposed by usePermissions().
const ready = (keys, mfaVerified = true) => {
  const set = new Set(keys)
  return { status: 'ready', mfaVerified, has: (key) => set.has(key) }
}
const ADMIN = ready(Object.values(PERMISSIONS))
const ADMIN_WITHOUT_MFA = ready(Object.values(PERMISSIONS), false)
const EMPLOYEE = ready(['PRODUCTION.WORK_ORDERS:VIEW'], false)
const EMPTY = ready([])
const LOADING = { status: 'loading', mfaVerified: false, has: () => false }
const FAILED = { status: 'error', mfaVerified: false, has: () => false }
const IDLE = { status: 'idle', mfaVerified: false, has: () => false }

// The Stage 3 screens, as if implemented, to exercise permission filtering.
const stage3Routes = appRoutes.map((route) => ({
  ...route,
  implemented: true,
}))
const securityRoutes = stage3Routes.filter((route) => route.section === 'security')
const ids = (sections) => sections.flatMap((section) => section.items.map((item) => item.id))

// ------------------------------------------------------------ configuration

test('the shared configuration uses the backend permission identities', () => {
  assert.deepEqual(Object.values(PERMISSIONS).sort(), [
    'SECURITY_ADMINISTRATION.PERMISSION_CATALOG:VIEW',
    'SECURITY_ADMINISTRATION.ROLES:VIEW',
    'SECURITY_ADMINISTRATION.ROLE_PERMISSIONS:VIEW',
    'SECURITY_ADMINISTRATION.SECURITY_AUDIT:VIEW',
    'SECURITY_ADMINISTRATION.USER_ACCOUNTS:VIEW',
    'SECURITY_ADMINISTRATION.USER_PERMISSION_OVERRIDES:VIEW',
    'SECURITY_ADMINISTRATION.USER_ROLES:VIEW',
  ])
  const unique = (values) => new Set(values).size === values.length
  assert.ok(
    unique(appRoutes.map((route) => route.id)) && unique(appRoutes.map((route) => route.path)),
  )
  for (const route of appRoutes) {
    assert.ok(
      navigationSections.some((section) => section.id === route.section),
      route.id,
    )
    assert.ok(route.path.startsWith('/') && !route.path.startsWith('/demo/'), route.id)
    if (route.permission) {
      assert.match(route.permission, /^[A-Z][A-Z0-9_]*\.[A-Z][A-Z0-9_]*:[A-Z][A-Z0-9_]*$/)
      assert.equal(
        route.requiresMfa,
        route.permission.startsWith('SECURITY_ADMINISTRATION.'),
        `${route.id}: security administration requires MFA`,
      )
    }
  }
})

// Updated in Stage 3: the security pages backed by real APIs are implemented;
// Security audit (no retrieval API) is still not.
test('only pages backed by a working backend contract are implemented; no placeholder screens', () => {
  assert.deepEqual(
    implementedRoutes.map((route) => route.path),
    [
      // HR onboarding pages are switched off here (VITE_FEATURE_HR_RECRUITMENT
      // unset in a non-development build); every state: hrOnboarding.test.mjs.
      '/dashboard',
      '/notifications',
      '/worklist/pending',
      '/hr/recruitment/requisition',
      '/hr/recruitment/requisition/report',
      '/hr/recruitment/requisition/:requisitionId',
      '/hr/recruitment/interview',
      '/hr/recruitment/interview/report',
      '/hr/recruitment/interview/:assessmentId',
      '/hr/recruitment/interview/compare',
      '/hr/recruitment/interview/suggestions',
      '/hr/recruitment/offer',
      '/hr/recruitment/offer/report',
      '/hr/recruitment/offer/:offerId',
      '/production-planning/material-disposal',
      '/production-planning/material-disposal/report',
      '/production-planning/material-disposal/:headerId',
      '/production-planning/material-recycle',
      '/production-planning/material-recycle/report',
      '/production-planning/material-recycle/:headerId',
      '/production-planning/overtime-requisition',
      '/production-planning/overtime-requisition/report',
      '/production-planning/overtime-requisition/:headerId',
      '/production-planning/overtime-register',
      // Workflow Manager M1: real /api/v1/workflow-manager contract.
      '/workflow-manager',
      '/workflow-manager/forms',
      '/workflow-manager/forms/new',
      '/workflow-manager/forms/:formId',
      '/workflow-manager/data-sources',
      // Workflow Manager M2-A: source version mapping (real contract).
      '/workflow-manager/data-sources/:sourceId/mapping-versions',
      '/workflow-manager/data-sources/:sourceId/mapping-versions/new',
      '/workflow-manager/data-sources/:sourceId/mapping-versions/:versionId',
      '/security/users',
      '/security/users/:userId',
      '/security/roles',
      '/security/user-roles',
      '/security/user-roles/:userId',
      '/security/role-permissions',
      '/security/permission-catalog',
      '/security/permission-overrides',
      '/security/permission-overrides/:userId',
      '/account/password',
      '/account/authenticator',
    ],
  )
  assert.ok(
    implementedRoutes
      .filter((route) => route.section === 'workspace' || route.section === 'account')
      .every((route) => !route.permission),
    'common pages need only authentication',
  )
  assert.ok(
    implementedRoutes
      .filter((route) => route.section === 'human-resources')
      .every((route) => route.permission && !route.requiresMfa),
    'HR pages use backend resource permissions',
  )
  assert.ok(
    implementedRoutes
      .filter((route) => route.section === 'security')
      .every((route) => route.permission && route.requiresMfa),
    'guarded security pages',
  )
  assert.deepEqual(
    appRoutes.filter((item) => !item.implemented).map((route) => route.id),
    [
      'hr-orientation-activities',
      'hr-recruitment-dashboard',
      'hr-orientation',
      'hr-orientation-report',
      'hr-orientation-record',
      'hr-probation',
      'hr-probation-report',
      'hr-probation-record',
      'hr-employee-report',
      'hr-survey-report',
      'hr-survey-responses',
      'hr-survey-categories',
      'hr-record-change',
      'hr-record-change-requests',
      'hr-record-change-record',
      'hr-transfer',
      'hr-transfer-report',
      'hr-transfer-record',
      'hr-talent-dashboard',
      'hr-appraisal',
      'hr-appraisal-report',
      'hr-appraisal-record',
      'hr-reward',
      'hr-reward-report',
      'hr-reward-record',
      'hr-idea',
      'hr-idea-report',
      'hr-idea-record',
      'hr-clearance',
      'hr-clearance-report',
      'hr-clearance-record',
      'hr-charter',
      'hr-charter-report',
      'hr-charter-record',
      'hr-survey-form',
      'hr-salary-certificate',
      'hr-salary-certificate-report',
      'hr-salary-certificate-record',
      'hr-business-visa',
      'hr-business-visa-report',
      'hr-business-visa-record',
      'hr-business-visa-letter',
      'hr-business-visa-letter-report',
      'hr-business-visa-letter-record',
      'hr-tourist-visa',
      'hr-tourist-visa-report',
      'hr-tourist-visa-record',
      'hr-warning-letter',
      'hr-warning-letter-report',
      'hr-warning-letter-record',
      // Training Hub merged module, switched by VITE_FEATURE_TRAINING_HUB_MODULE.
      'th-dashboard',
      'th-catalog',
      'th-calendar',
      'th-requests',
      'th-request-new',
      'th-request',
      'th-skills',
      'th-assessments',
      'th-approvals',
      'th-team',
      'th-jsm',
      'th-attendance',
      'th-exams',
      'th-sessions',
      'th-setup',
      'th-reports',
      'th-audit',
      // Attendance merged module, switched by VITE_FEATURE_ATTENDANCE_MODULE.
      'att-dashboard',
      'att-employee-details',
      'att-absence',
      'att-timesheet',
      'att-alerts',
      'att-daily-attendance',
      'att-leave-requests',
      'att-manager',
      'att-shifts',
      'att-sub-shifts',
      'att-shift-week-manage',
      'att-shift-week',
      'att-timetable',
      'att-occasions',
      'att-attendance-card',
      'att-payroll-file',
      'att-interface',
      'att-function-feature',
      // Attendance contractor pages, switched by VITE_FEATURE_ATTENDANCE_CONTRACTORS (D5).
      'att-contractors',
      'att-contractor-employees',
      // Contractor Summary: read only, switched by VITE_FEATURE_ATTENDANCE_MODULE.
      'att-contractor-summary',
      // Expense Hub merged module, switched by VITE_FEATURE_EXPENSE_HUB_MODULE.
      'eh-home',
      'eh-expenses',
      'eh-expense-new',
      'eh-expense',
      'eh-reports',
      'eh-report',
      'eh-status',
      'eh-approvals',
      'eh-audit',
      'eh-audit-report',
      'eh-payables',
      'eh-quick-pays',
      'eh-readiness',
      'eh-setup-types',
      'eh-setup-options',
      'eh-setup-audit-rules',
      'eh-setup-history',
      'eh-integrations',
      'eh-dev-mail',
      'eh-dev-fusion',
      // Quality & Technical (qualityTechnical.test.mjs).
      'qt-dashboard',
      'qt-tool-trial',
      'qt-tool-trial-report',
      'qt-tool-trial-record',
      'qt-tool-trial-consumption',
      'qt-trial',
      'qt-trial-report',
      'qt-trial-record',
      'qt-trial-consumption',
      'qt-validation',
      'qt-validation-report',
      'qt-validation-record',
      'qt-validation-consumption',
      // Workflow Manager V2 (wf2.test.mjs), switched by VITE_FEATURE_WORKFLOW_MANAGER_V2.
      'wf2-worklist',
      'wf2-request',
      'wf2-overview',
      'wf2-forms',
      'wf2-form-new',
      'wf2-form',
      'wf2-form-mapping',
      'wf2-templates',
      'wf2-template',
      'wf2-workflows',
      'wf2-workflow',
      'wf2-my-delegations',
      'wf2-delegations',
      'wf2-monitor',
      'wf2-problems',
      'wf2-emails',
      'security-audit',
    ],
  )
  assert.ok(
    appRoutes
      .filter((item) => !item.implemented && item.id !== 'security-audit')
      .every((route) =>
        [
          'VITE_FEATURE_HR_RECRUITMENT',
          'VITE_FEATURE_HR_EMPLOYEE_SERVICES',
          'VITE_FEATURE_HR_REWARD_NOMINATION',
          'VITE_FEATURE_HR_IDEAS',
          'VITE_FEATURE_HR_EMPLOYEE_CLEARANCE',
          'VITE_FEATURE_HR_PROJECT_CHARTER',
          'VITE_FEATURE_HR_SURVEY_REPORT',
          'VITE_FEATURE_HR_BUSINESS_VISA',
          'VITE_FEATURE_HR_WARNING_LETTER',
          'VITE_FEATURE_HR_TOURIST_VISA',
          'VITE_FEATURE_HR_BUSINESS_VISA_LETTER',
          'VITE_FEATURE_HR_SALARY_CERTIFICATE',
          'VITE_FEATURE_QUALITY_TECHNICAL',
          'VITE_FEATURE_WORKFLOW_MANAGER_V2',
          'VITE_FEATURE_TRAINING_HUB_MODULE',
          'VITE_FEATURE_EXPENSE_HUB_MODULE',
          'VITE_FEATURE_ATTENDANCE_MODULE',
          'VITE_FEATURE_ATTENDANCE_CONTRACTORS',
        ].includes(route.enabledBy?.env),
      ),
    'the HR onboarding and employee services pages are unavailable only because their switch is off',
  )
  for (const route of appRoutes.filter((item) => !item.implemented)) {
    assert.equal(routeAccess(route, ADMIN), 'unavailable', route.id)
  }
})

test('findAppRoute matches exact paths, tolerating a trailing slash', () => {
  assert.equal(findAppRoute('/dashboard')?.id, 'dashboard')
  assert.equal(findAppRoute('/dashboard/')?.id, 'dashboard')
  assert.equal(findAppRoute('/security/users')?.id, 'user-accounts')
  for (const path of ['/dashboards', '/demo/live-operations', '/', '', null])
    assert.equal(findAppRoute(path), null, String(path))
})

// ------------------------------------------------------------ route access

test('route access: default deny until permissions resolve, then exact permission plus MFA', () => {
  const [users] = securityRoutes
  assert.equal(users.permission, PERMISSIONS.USER_ACCOUNTS_VIEW)
  assert.equal(routeAccess(users, LOADING), 'pending')
  assert.equal(routeAccess(users, FAILED), 'error')
  assert.equal(routeAccess(users, IDLE), 'denied')
  assert.equal(routeAccess(users, undefined), 'denied')
  assert.equal(routeAccess(users, { status: 'ready' }), 'denied', 'no lookup function')
  assert.equal(
    routeAccess(users, {
      status: 'ready',
      mfaVerified: true,
      has: () => 'yes',
    }),
    'denied',
    'only literal true grants',
  )
  assert.equal(routeAccess(users, EMPTY), 'denied')
  assert.equal(routeAccess(users, EMPLOYEE), 'denied')
  assert.equal(
    routeAccess(users, ready([PERMISSIONS.ROLES_VIEW])),
    'denied',
    'another permission does not grant it',
  )
  assert.equal(routeAccess(users, ADMIN_WITHOUT_MFA), 'mfa_required')
  assert.equal(routeAccess(users, ADMIN), 'allowed')
  assert.equal(routeAccess(null, ADMIN), 'unavailable', 'unknown route fails closed')
})

test('session-only pages open for every signed-in user, whatever the permission state', () => {
  for (const route of implementedRoutes.filter((item) => !item.permission)) {
    for (const access of [ADMIN, EMPLOYEE, EMPTY, LOADING, FAILED, IDLE]) {
      assert.equal(canAccessRoute(route, access), true, `${route.id} ${access.status}`)
    }
  }
})

// Stage 3: picker pages also need the permission of the list they read (`alsoRequires`).
test('each security page requires its own VIEW permission', () => {
  for (const route of securityRoutes) {
    assert.equal(
      canAccessRoute(route, ready([route.permission, ...(route.alsoRequires || [])])),
      true,
      route.id,
    )
    if (route.alsoRequires)
      assert.equal(
        canAccessRoute(route, ready([route.permission])),
        false,
        `${route.id} without ${route.alsoRequires}`,
      )
    const others = Object.values(PERMISSIONS).filter((key) => key !== route.permission)
    assert.equal(canAccessRoute(route, ready(others)), false, route.id)
  }
})

// ------------------------------------------------------------ sidebar

// Business pages need their backend resource permission; common pages need only a session.
// The switched-off HR onboarding pages are absent (production build, switch unset).
test('sidebar: current production navigation for administrators, employees and empty sets', () => {
  for (const access of [EMPLOYEE, EMPTY, LOADING, FAILED, ADMIN_WITHOUT_MFA]) {
    const sections = authorizedNavigation(access)
    assert.deepEqual(
      ids(sections),
      ['dashboard', 'pending-worklist', 'account-password', 'account-authenticator'],
      access.status,
    )
    assert.ok(
      sections.every((section) => section.items.length > 0),
      'no empty sections',
    )
  }
  const hrAccess = ready([
    'HR.REQUISITIONS:VIEW',
    'HR.INTERVIEW_ASSESSMENTS:VIEW',
    'HR.EMPLOYMENT_OFFERS:VIEW',
  ])
  assert.deepEqual(
    ids(authorizedNavigation(hrAccess)).filter((id) => id.startsWith('hr-')),
    ['hr-requisition', 'hr-interview', 'hr-offer'],
  )
  assert.deepEqual(ids(authorizedNavigation(ADMIN)), [
    'dashboard',
    'pending-worklist',
    'user-accounts',
    'roles',
    'user-roles',
    'role-permissions',
    'permission-catalog',
    'permission-overrides',
    'account-password',
    'account-authenticator',
  ])
})

test('sidebar: implemented security pages appear only with their permission and MFA', () => {
  const securityIds = (access) =>
    ids(authorizedNavigation(access, stage3Routes).filter((section) => section.id === 'security'))
  // Stage 3: detail pages (`nav: false`) are guarded but never listed.
  assert.deepEqual(
    securityIds(ADMIN),
    securityRoutes.filter((route) => route.nav !== false).map((route) => route.id),
  )
  for (const access of [EMPLOYEE, EMPTY, LOADING, FAILED, IDLE, ADMIN_WITHOUT_MFA]) {
    assert.deepEqual(securityIds(access), [], access.status)
    assert.equal(
      authorizedNavigation(access, stage3Routes).some((section) => section.id === 'security'),
      false,
      'section omitted',
    )
  }
  assert.deepEqual(securityIds(ready([PERMISSIONS.ROLES_VIEW, PERMISSIONS.SECURITY_AUDIT_VIEW])), [
    'roles',
    'security-audit',
  ])
})

test('sidebar source lists only authorized navigation; template demos only in the preview', async () => {
  const sidebar = (await read('../src/components/layout/Sidebar.jsx')).replace(/\s+/g, ' ')
  assert.match(sidebar, /const sections = (?:useMemo\(\(\) => )?authorizedNavigation\(access\)/)
  assert.match(sidebar, /templateDemosAvailable\(status\)[\s\S]{0,120}\? orvexaNavigation\.filter/)
  for (const branding of [
    'Orvexa home',
    '>Orvexa<',
    'Artificial Intelligence OS',
    'Orvexa pages',
    'brand-live',
  ]) {
    assert.equal(sidebar.includes(branding), false, branding)
  }
  assert.match(sidebar, /\{appConfig\.name\}/)
})

// ------------------------------------------------------------ command palette

test('command palette lists exactly the sidebar pages and cannot reach others', () => {
  for (const access of [ADMIN, EMPLOYEE, EMPTY, LOADING, FAILED, ADMIN_WITHOUT_MFA]) {
    const commands = paletteCommands(access, 'authenticated', stage3Routes)
    assert.deepEqual(
      commands.map((item) => item.id),
      ids(authorizedNavigation(access, stage3Routes)),
      access.status,
    )
    for (const item of commands) {
      assert.equal(
        canAccessRoute(
          stage3Routes.find((route) => route.path === item.path),
          access,
        ),
        true,
        item.id,
      )
    }
  }
  assert.ok(
    !paletteCommands(EMPLOYEE, 'authenticated', stage3Routes).some((item) =>
      item.path.startsWith('/security/'),
    ),
  )
})

test('command palette search filters the authorized list only', () => {
  const commands = paletteCommands(EMPLOYEE, 'authenticated', stage3Routes)
  assert.deepEqual(searchCommands(commands, 'roles'), [], 'unauthorized pages are not searchable')
  assert.deepEqual(
    searchCommands(commands, '  PASS ').map((item) => item.id),
    ['account-password'],
  )
  assert.deepEqual(
    searchCommands(commands, 'my account').map((item) => item.id),
    ['account-password', 'account-authenticator'],
  )
  assert.equal(searchCommands(commands, '').length, commands.length)
  assert.equal(
    searchCommands(paletteCommands(ADMIN, 'authenticated', stage3Routes), '', 3).length,
    3,
  )
})

test('command palette source uses the shared configuration, not the template navigation', async () => {
  const palette = await read('../src/components/layout/CommandPalette.jsx')
  assert.match(palette, /paletteCommands\(access, status\)/)
  assert.equal(/orvexaNavigation|getOrvexaRoute|ask AI|Command Intelligence/.test(palette), false)
})

// ------------------------------------------------------------ demo isolation

test('template demo pages are searchable only in the development preview', () => {
  for (const status of ['authenticated', 'guest', 'loading', 'error', 'mfa_required', undefined]) {
    assert.equal(
      paletteCommands(ADMIN, status).some((item) => item.path.startsWith('/demo/')),
      false,
      String(status),
    )
  }
  const preview = paletteCommands(IDLE, 'preview')
  assert.equal(
    preview.filter((item) => item.path.startsWith('/demo/')).length,
    orvexaDemoRoutes.length,
  )
})

test('Ctrl+J no longer opens the demo console', async () => {
  const layout = await read('../src/layouts/AdminLayout.jsx')
  assert.equal(/key === 'j'|test-console|\/demo\//.test(layout), false)
  assert.match(layout, /key === 'k'/, 'Ctrl/Cmd+K page search is kept')
})

test('application routes are guarded by the shared configuration; demos stay preview-only', async () => {
  const router = (await read('../src/app/router.jsx')).replace(/\s+/g, ' ')
  assert.match(
    router,
    /element: <AppRouteAccess \/>,\s*errorElement: <RouteContentErrorBoundary \/>,\s*children: implementedOnly\(\[/,
  )
  assert.match(
    router,
    /const implementedOnly = \(routes\) => routes\.filter\(\(route\) => implementedRouteIds\.has\(route\.handle\.routeId\)\)/,
    'only implemented (and switched-on) pages are routed',
  )
  for (const route of implementedRoutes) {
    assert.ok(
      router.includes(
        `{ path: '${route.path.slice(1)}', handle: { routeId: '${route.id}' }, element:`,
      ),
      route.id,
    )
  }
  // Pages switched off by `enabledBy` keep their router line but are filtered out
  // above (see hrOnboarding.test.mjs); every other unimplemented page has none.
  for (const route of appRoutes.filter(
    (item) => !item.implemented && !item.enabledBy && item.id !== 'security-audit',
  )) {
    assert.equal(
      router.includes(`'${route.path.slice(1)}'`),
      false,
      `${route.id} is not routed before it exists`,
    )
  }
  const guards = (await read('../src/routes/RouteGuards.jsx')).replace(/\s+/g, ' ')
  assert.match(guards, /switch \(routeAccess\(route, access\)\)/)
  assert.match(guards, /case 'allowed': return <Outlet \/>/)
  assert.match(
    guards,
    /default: return <NotFoundPage \/>/,
    'unknown or unimplemented ids fail closed',
  )
})

// ------------------------------------------------------------ header and dashboard

test('the header has no sample notifications or unsupported account actions', async () => {
  const header = await read('../src/components/layout/Header.jsx')
  for (const fabricated of [
    'originalNotifications',
    'notification-count',
    'notification-dot',
    'need attention',
    'Provider latency',
    'approvals waiting',
    'Billing',
    'credits',
    "'Settings'",
    'Profile & account',
    'Ask AI',
    'Search Orvexa',
  ]) {
    assert.equal(header.includes(fabricated), false, fabricated)
  }
  assert.match(
    header,
    /authorizedNavigation\(access\)\.find\(\(section\) => section\.id === 'account'\)/,
  )
  assert.match(header, /onClick=\{handleSignOut\}/, 'sign-out kept')
})

test('the workspace dashboard uses real identity data and labels its demo content', async () => {
  const dashboard = await read('../src/features/dashboard/DashboardPage.jsx')
  const home = await read('../src/features/dashboard/components/HomeView.jsx')
  const atlas = await read('../src/features/dashboard/components/ModuleAtlas.jsx')
  const meta = await read('../src/features/dashboard/components/DashboardMeta.jsx')
  const avatar = await read('../src/components/profile/ProfileAvatar.jsx')
  // The profile helpers live in profileModel.js (kept out of the dashboard catalogue's module).
  const model = [
    await read('../src/features/dashboard/dashboardExperience.js'),
    await read('../src/features/dashboard/profileModel.js'),
  ].join(' ')

  // The approved design includes illustrative business content, but the
  // signed-in identity remains real and Smart Access lists only pages the
  // account is actually authorized to open.
  assert.match(dashboard, /resolveProfile\(user, status\)/)
  assert.match(dashboard, /authorizedNavigation\(access\)/)
  assert.match(dashboard, /useNavigationAccess\(\)/)
  assert.match(
    dashboard,
    /<HomeView[\s\S]*pages=\{pages\}[\s\S]*accessStatus=\{access\.status\}[\s\S]*onOpenPage=\{openPage\}/,
  )
  assert.match(home, /PREVIEW ACCOUNT/)
  assert.match(home, /hero-profile/)
  assert.match(home, /ProfileAvatar/)
  assert.match(home, /profile\?\.jobTitle/)
  assert.match(home, /profile\?\.department/)
  assert.match(home, /profile\.employeeNumber/)
  assert.match(home, /profile\?\.department/)
  assert.match(avatar, /profileAvatarUrl\(profile\)/)
  assert.match(avatar, /onError=\{markFailed\}/)
  assert.match(avatar, /initialsOf\(displayName\(profile\)\)/)
  assert.match(home, /Pending Worklist/)
  assert.match(home, /Employee of the month/)
  assert.match(home, /<EmployeeSpotlightFireworks\s*\/>/)
  assert.match(home, /Congratulations!/)
  assert.match(model, /isPreview/)
  assert.equal(
    /CREDIT_|HR_FORM_DEFS|ANALYTICS_|APPROVAL_|ACTIVITY_ITEMS|searchWorkspace|rankPages/.test(
      model,
    ),
    false,
  )
  assert.match(dashboard, /resolveProfile\(user, status\)/)

  // Only the dashboard canvas and the Module Atlas remain. Deferred workflow
  // screens and their modals are removed until they are rebuilt.
  assert.match(dashboard, /ModuleAtlas/)
  assert.match(atlas, /filterModules/)
  assert.equal(atlas.includes('Live demo'), false)
  assert.equal(
    /CreditNoteView|HrFormView|ApprovalsView|AnalyticsView|ActivityView|SettingsView|WorkspaceFinder|DashboardSplash|DashboardLegacySections/.test(
      dashboard,
    ),
    false,
  )
  for (const removed of [
    'CreditNoteView.jsx',
    'HrFormView.jsx',
    'ApprovalsView.jsx',
    'AnalyticsView.jsx',
    'ActivityView.jsx',
    'SettingsView.jsx',
    'WorkspaceFinder.jsx',
    'DashboardSplash.jsx',
    'BookExplorer.jsx',
    'BusinessSpaces.jsx',
    'DashboardHero.jsx',
    'ProfilePanel.jsx',
    'QuickLinks.jsx',
    'SmartAccess.jsx',
    'WorkMomentum.jsx',
  ]) {
    await assert.rejects(
      read(`../src/features/dashboard/components/${removed}`),
      { code: 'ENOENT' },
      removed,
    )
  }
  for (const removed of [
    'DashboardLegacySections.jsx',
    'dashboardModel.js',
    'useDashboardUsage.js',
  ]) {
    await assert.rejects(read(`../src/features/dashboard/${removed}`), { code: 'ENOENT' }, removed)
  }

  // The legacy template dashboard and chart library stay gone.
  assert.equal(/TemplateDashboardPreview|templateDemosAvailable/.test(dashboard), false)
  for (const removed of [
    'TemplateDashboardPreview.jsx',
    'DashboardCharts.jsx',
    'LiveRequests.jsx',
    'liveRequestData.js',
    'mountDashboardCharts.js',
  ]) {
    await assert.rejects(read(`../src/features/dashboard/${removed}`), { code: 'ENOENT' }, removed)
  }
})

test('effective access summary groups real permissions without inventing values', () => {
  const grouped = groupPermissions([
    {
      moduleCode: 'SECURITY_ADMINISTRATION',
      resourceCode: 'ROLES',
      actionCode: 'VIEW',
      viaRole: true,
      viaOverride: false,
    },
    {
      moduleCode: 'PRODUCTION',
      resourceCode: 'WORK_ORDERS',
      actionCode: 'VIEW',
      viaRole: false,
      viaOverride: true,
    },
    {
      moduleCode: 'SECURITY_ADMINISTRATION',
      resourceCode: 'ROLES',
      actionCode: 'CREATE',
      viaRole: true,
      viaOverride: false,
    },
  ])
  assert.deepEqual(
    grouped.map((module) => module.label),
    ['Production', 'Security administration'],
  )
  assert.deepEqual(
    grouped[1].resources[0].actions.map((action) => action.actionCode),
    ['CREATE', 'VIEW'],
  )
  assert.deepEqual(groupPermissions([]), [])
  assert.equal(humanizeCode('USER_PERMISSION_OVERRIDES'), 'User permission overrides')
  assert.equal(humanizeCode(null), '')
  assert.equal(formatDateTime('not a date'), null)
  assert.equal(formatDateTime(null), null)
  assert.equal(typeof formatDateTime('2026-10-21T16:00:00.000Z'), 'string')
})

test('access-denied copy reflects real permission checks', async () => {
  const pages = await read('../src/pages/PhasePages.jsx')
  assert.equal(pages.includes('once backend authentication and roles are integrated'), false)
  assert.match(pages, /requires a sign-in verified with your authenticator app/)
})
