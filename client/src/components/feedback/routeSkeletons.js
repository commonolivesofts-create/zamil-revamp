// Which page-shaped skeleton a route shows while its content loads. Kept apart
// from the component so every registered route can be checked against it.
//
// The variants are the real page archetypes rendered by ContentSkeleton:
// dashboard, split (administration list + detail), detail, list, table (report),
// form (wizard/record editor) and the neutral content fallback.
const DASHBOARD_ROUTES = new Set([
  'dashboard',
  'hr-recruitment-dashboard',
  'hr-talent-dashboard',
  'qt-dashboard',
  'wf2-overview',
  'workflow-manager',
])

// Pages that render a list panel beside a record panel.
const SPLIT_ROUTES = new Set([
  'roles',
  'role-permissions',
  'permission-catalog',
  'user-roles',
  'permission-overrides',
])

// Pages whose body is a card of record rows (not a data table).
const LIST_ROUTES = new Set(['notifications', 'pending-worklist', 'hr-interview-suggestions'])

// Pages whose body is a grid of records but whose id is outside the report family.
const TABLE_ROUTES = new Set([
  'hr-interview-compare',
  'hr-record-change-requests',
  'hr-survey-categories',
])

const DETAIL_ROUTES = new Set([
  'user-account',
  'user-role-assignments',
  'user-permission-overrides',
])

const FORM_ROUTES = new Set([
  'account-password',
  'account-authenticator',
  'wf2-request',
  'wf2-form-new',
  'wf2-form',
  'wf2-form-mapping',
  'wf2-template',
  'wf2-workflow',
  'workflow-form-new',
  'workflow-form',
  'workflow-source-version-new',
  'workflow-source-version',
])

// Report pages share the same chrome: a page head, KPI cards and the report
// card with its header, rows and pager.
const isReport = (id) => id.endsWith('-report') || id.endsWith('-responses')

export function skeletonVariant(route) {
  const id = route?.id ?? ''
  if (DASHBOARD_ROUTES.has(id)) return 'dashboard'
  if (SPLIT_ROUTES.has(id)) return 'split'
  if (DETAIL_ROUTES.has(id)) return 'detail'
  if (LIST_ROUTES.has(id)) return 'list'
  if (TABLE_ROUTES.has(id)) return 'table'
  if (FORM_ROUTES.has(id)) return 'form'
  if (isReport(id)) return 'table'
  // Human resources pages outside the report family are record wizards.
  if (route?.section === 'human-resources' || route?.section === 'quality-technical') return 'form'
  // Workflow Manager registers, worklists and monitor pages are tables.
  if (route?.section === 'workflow-manager' || route?.section === 'workflow-manager-v2')
    return 'table'
  if (route?.section === 'security') return 'split'
  return 'content'
}
