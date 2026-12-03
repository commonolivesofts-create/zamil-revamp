// Workflow Manager V2 client model: paths, permission keys, labels, client-side form checks
// and failure descriptions. Pure JavaScript (relative imports) so Node-native tests load it.
import { describeFailure, describeReason } from '../security-administration/adminFeedback.js'

export const ROOT = '/workflow-manager-v2'
export const PATHS = Object.freeze({
  overview: ROOT,
  notifications: '/notifications',
  forms: `${ROOT}/forms`,
  newForm: `${ROOT}/forms/new`,
  form: (formId) => `${ROOT}/forms/${formId}`,
  mapping: (formId) => `${ROOT}/forms/${formId}/mapping`,
  workflows: `${ROOT}/workflows`,
  templates: `${ROOT}/templates`,
  template: (templateId) => `${ROOT}/templates/${templateId}`,
  workflow: (workflowId) => `${ROOT}/workflows/${workflowId}`,
  myDelegations: `${ROOT}/my-delegations`,
  delegations: `${ROOT}/delegations`,
  problems: `${ROOT}/problems`,
  emails: `${ROOT}/emails`,
  monitor: `${ROOT}/monitor`,
  worklist: `${ROOT}/worklist`,
  request: (instanceId) => `${ROOT}/requests/${instanceId}`,
})

const p = (resource, action) => `WORKFLOW_MANAGER_V2.${resource}:${action}`
export const WF2 = Object.freeze({
  OVERVIEW_VIEW: p('OVERVIEW', 'VIEW'),
  FORMS_VIEW: p('FORMS', 'VIEW'),
  FORMS_CREATE: p('FORMS', 'CREATE'),
  FORMS_UPDATE: p('FORMS', 'UPDATE'),
  FORMS_ACTIVATE: p('FORMS', 'ACTIVATE'),
  FORMS_DEACTIVATE: p('FORMS', 'DEACTIVATE'),
  RUNTIME_ACTIVATE: p('FORM_RUNTIME', 'ACTIVATE'),
  RUNTIME_DEACTIVATE: p('FORM_RUNTIME', 'DEACTIVATE'),
  MAPPINGS_VIEW: p('MAPPINGS', 'VIEW'),
  MAPPINGS_CREATE: p('MAPPINGS', 'CREATE'),
  MAPPINGS_UPDATE: p('MAPPINGS', 'UPDATE'),
  MAPPINGS_DELETE: p('MAPPINGS', 'DELETE'),
  PUBLICATION_SUBMIT: p('PUBLICATION', 'SUBMIT'),
  PUBLICATION_APPROVE: p('PUBLICATION', 'APPROVE'),
  PUBLICATION_REJECT: p('PUBLICATION', 'REJECT'),
  PUBLICATION_RELEASE: p('PUBLICATION', 'RELEASE'),
  PUBLICATION_CLOSE: p('PUBLICATION', 'CLOSE'),
  WORKFLOWS_VIEW: p('WORKFLOWS', 'VIEW'),
  WORKFLOWS_CREATE: p('WORKFLOWS', 'CREATE'),
  WORKFLOWS_UPDATE: p('WORKFLOWS', 'UPDATE'),
  WORKFLOWS_DELETE: p('WORKFLOWS', 'DELETE'),
  TEMPLATES_VIEW: p('TEMPLATES', 'VIEW'),
  TEMPLATES_CREATE: p('TEMPLATES', 'CREATE'),
  TEMPLATES_UPDATE: p('TEMPLATES', 'UPDATE'),
  TEMPLATES_DELETE: p('TEMPLATES', 'DELETE'),
  TEMPLATES_RUN: p('TEMPLATES', 'RUN'),
  MY_DELEGATIONS_VIEW: p('MY_DELEGATIONS', 'VIEW'),
  MY_DELEGATIONS_CREATE: p('MY_DELEGATIONS', 'CREATE'),
  MY_DELEGATIONS_REVOKE: p('MY_DELEGATIONS', 'REVOKE'),
  DELEGATION_ADMIN_VIEW: p('DELEGATION_ADMIN', 'VIEW'),
  DELEGATION_ADMIN_CREATE: p('DELEGATION_ADMIN', 'CREATE'),
  DELEGATION_ADMIN_REVOKE: p('DELEGATION_ADMIN', 'REVOKE'),
  RECOVERY_MANAGE: p('RECOVERY', 'MANAGE'),
  WORKLIST_VIEW: p('WORKLIST', 'VIEW'),
  MONITOR_VIEW: p('MONITOR', 'VIEW'),
  MONITOR_EXPORT: p('MONITOR', 'EXPORT'),
})

export const PAGE_SIZE = 20

export const EVENT_LABELS = Object.freeze({
  SUBMIT: 'Submit',
  RESUBMIT: 'Resubmit after rejection',
})

export const LIFECYCLE_LABELS = Object.freeze({
  DRAFT: 'Draft',
  REVIEW: 'In review',
  APPROVED: 'Approved',
  PUBLISHED: 'Published',
  RETIRED: 'Retired',
})
export const LIFECYCLE_TONES = Object.freeze({
  DRAFT: 'neutral',
  REVIEW: 'warn',
  APPROVED: 'warn',
  PUBLISHED: 'good',
  RETIRED: 'neutral',
})

export const FORM_SORTS = Object.freeze({
  FORM_CODE: 'Form code',
  FORM_NAME: 'Form name',
  MODULE_CODE: 'Module',
  UPDATED_AT: 'Last updated',
})
export const FORM_FILTER_DEFAULTS = Object.freeze({
  page: 1,
  search: '',
  moduleCode: '',
  status: '',
  sortBy: 'FORM_CODE',
  sortDir: 'asc',
})

export function readFormFilters(params) {
  const page = Number.parseInt(params.get('page') ?? '', 10)
  const sortBy = params.get('sortBy')
  return {
    page: Number.isInteger(page) && page > 0 ? page : 1,
    search: (params.get('search') ?? '').slice(0, 100),
    moduleCode: /^[A-Z][A-Z0-9_]{0,79}$/.test(params.get('moduleCode') ?? '')
      ? params.get('moduleCode')
      : '',
    status: ['ACTIVE', 'INACTIVE'].includes(params.get('status')) ? params.get('status') : '',
    sortBy: FORM_SORTS[sortBy] ? sortBy : FORM_FILTER_DEFAULTS.sortBy,
    sortDir: params.get('sortDir') === 'desc' ? 'desc' : 'asc',
  }
}

/** URL search params for filters, leaving out values equal to their defaults. */
export function filterParams(filters, defaults) {
  return Object.fromEntries(
    Object.entries(filters)
      .filter(([key, value]) => value !== '' && value !== defaults[key])
      .map(([key, value]) => [key, String(value)]),
  )
}

// --- setup readiness -----------------------------------------------------------------------------
/**
 * Where a form stands on the way to live execution, as ordered steps. Each step is done, current
 * or pending; the first not-done step is "current".
 */
export function formJourney(form) {
  const steps = [
    { key: 'registered', label: 'Registered', done: true },
    { key: 'mapped', label: 'Data mapped', done: form.publishedMappingNo !== null },
    { key: 'workflow', label: 'Workflow published', done: form.publishedWorkflowCount > 0 },
    { key: 'integrated', label: 'Form integrated', done: form.handlerRegistered },
    { key: 'live', label: 'Live', done: form.runtimeEnabled },
  ]
  const current = steps.findIndex((step) => !step.done)
  return steps.map((step, index) => ({
    ...step,
    state: step.done ? 'done' : index === current ? 'current' : 'pending',
  }))
}

const OPEN_STATES = ['DRAFT', 'REVIEW', 'APPROVED']

/** The workflow a form's set-up continues with: its published one first, then an open draft. */
export function setupWorkflowOf(workflows = []) {
  return (
    workflows.find((wf) => wf.publishedVersionNo) ??
    workflows.find((wf) => OPEN_STATES.includes(wf.latestState)) ??
    workflows[0] ??
    null
  )
}

/** True when the form can actually receive workflow decisions: code handler or a valid generic connection. */
export function integrationReady(form) {
  if (form.handlerRegistered) return true
  return form.connection === 'GENERIC' && !form.genericConnection?.blockers?.length
}

/** Workflow outcomes as the Go live confirmation names them, in order. */
export const STATUS_OUTCOME_LABELS = Object.freeze({
  IN_PROCESS: 'Submitted (in approval)',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  RETURNED: 'Returned for correction',
  CANCELLED: 'Cancelled',
})

/** Why a form without code cannot go live yet, in words (empty when it can, or has code). */
export function connectionProblems(form) {
  if (form.handlerRegistered || form.connection !== 'GENERIC') return []
  return (form.genericConnection?.blockers ?? []).map((code) => REASONS[code] ?? code)
}

/**
 * The one guided set-up of a form, as five ordered steps: register → map data → emails →
 * workflow (including its test and publish) → go live. Each step is done, current or pending,
 * with the page it opens (`to`) and the call to action (`action`). `workflows` are those linked
 * to the form; `emailsConfigured` says whether this form's workflow actually uses email templates.
 */
export function setupSteps(form, workflows = [], emailsConfigured = false) {
  const q = `?forForm=${encodeURIComponent(form.formId)}`
  const wf = setupWorkflowOf(workflows)
  const mapped = form.publishedMappingNo !== null && form.publishedMappingNo !== undefined
  const published = form.publishedWorkflowCount > 0
  // A published workflow means its checks passed, so emails were either set up or deliberately skipped.
  const emails = mapped && (emailsConfigured || published)
  const workflowTo = wf ? `${PATHS.workflow(wf.workflowId)}${q}` : `${PATHS.workflows}${q}`
  const steps = [
    {
      key: 'register',
      label: 'Register',
      action: 'Open the form',
      to: PATHS.form(form.formId),
      done: true,
    },
    {
      key: 'mapping',
      label: 'Map data',
      action: 'Map its data',
      to: PATHS.mapping(form.formId),
      done: mapped,
    },
    {
      key: 'emails',
      label: 'Emails',
      action: 'Set up its emails',
      to: `${PATHS.templates}${q}`,
      done: emails,
      optional: true,
    },
    {
      key: 'workflow',
      label: 'Workflow',
      action: wf ? 'Test and publish the workflow' : 'Design the workflow',
      to: wf ? `${workflowTo}&step=review` : workflowTo,
      done: published,
    },
    {
      key: 'live',
      label: 'Go live',
      action: integrationReady(form)
        ? 'Go live'
        : form.connection === 'GENERIC'
          ? 'Complete the status mapping'
          : 'Waiting for integration',
      to:
        integrationReady(form) || form.connection !== 'GENERIC'
          ? PATHS.form(form.formId)
          : PATHS.mapping(form.formId),
      done: Boolean(form.runtimeEnabled),
    },
  ]
  const current = steps.findIndex((step) => !step.done)
  return steps.map((step, index) => ({
    ...step,
    state: step.done ? 'done' : index === current ? 'current' : 'pending',
    to: step.done || index <= current || current === -1 ? step.to : null,
  }))
}

/** The current step of a form's set-up, or null when it is live. */
export const nextSetupStep = (form, workflows, emailsConfigured) =>
  setupSteps(form, workflows, emailsConfigured).find((step) => step.state === 'current') ?? null

export function readinessOf(form) {
  if (!form.isActive) return { label: 'Inactive', tone: 'neutral' }
  if (form.runtimeEnabled) return { label: 'Live', tone: 'good' }
  if (form.publishedWorkflowCount > 0 && integrationReady(form))
    return { label: 'Ready to go live', tone: 'good' }
  if (form.publishedWorkflowCount > 0) return { label: 'Awaiting form integration', tone: 'warn' }
  if (form.publishedMappingNo !== null) return { label: 'Needs a workflow', tone: 'warn' }
  return { label: 'Needs data mapping', tone: 'neutral' }
}

// --- form registration checks --------------------------------------------------------------------
const CODE = /^[A-Z][A-Z0-9_]*$/
const SEGMENT = '(?::[A-Za-z][A-Za-z0-9]*|[a-z0-9][a-z0-9-]*)'
const DETAIL_ROUTE = new RegExp(`^/${SEGMENT}(?:/${SEGMENT})*$`)

/** A permanent code suggested from a name: "Sick leave (HR)" → "SICK_LEAVE_HR". */
export function suggestCode(name, max = 80) {
  const code = String(name ?? '')
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase()
    .replace(/^[^A-Z]+/, '')
  return code.slice(0, max).replace(/_+$/, '')
}

/** What is wrong with a permanent code, or null. */
export function codeProblem(code, max = 80) {
  const value = String(code ?? '').trim()
  if (!value) return 'Enter a code.'
  if (!/^[A-Z]/.test(value)) return 'Start with a capital letter.'
  if (!CODE.test(value)) return 'Use capital letters, digits and _ only.'
  if (value.length > max) return `Use at most ${max} characters.`
  return null
}

/**
 * Catalogue form codes matching what is typed (code, business name or module), best first:
 * code starts with it, code contains it, name contains it, module contains it. Codes already
 * registered come last. An empty query lists everything (up to `limit`).
 */
export function matchFormCodes(options, query, limit = 8) {
  const q = String(query ?? '')
    .trim()
    .toLowerCase()
  const rank = (option) => {
    if (!q) return 0
    const code = option.formCode.toLowerCase()
    if (code.startsWith(q)) return 0
    if (code.includes(q)) return 1
    if ((option.formName ?? '').toLowerCase().includes(q)) return 2
    if (`${option.moduleName ?? ''} ${option.moduleCode}`.toLowerCase().includes(q)) return 3
    return -1
  }
  return options
    .map((option) => ({ option, rank: rank(option) }))
    .filter((item) => item.rank >= 0)
    .sort(
      (a, b) =>
        Number(Boolean(a.option.registeredFormId)) - Number(Boolean(b.option.registeredFormId)) ||
        a.rank - b.rank ||
        a.option.formCode.localeCompare(b.option.formCode),
    )
    .slice(0, limit)
    .map((item) => item.option)
}

/**
 * Values after picking a catalogue form code: the code, and the form name and module — unless
 * the user typed those by hand (`auto` remembers which fields were filled automatically).
 * The module is only filled when it is one the user may choose.
 */
export function applyFormCode(values, option, auto = {}, moduleCodes = []) {
  const next = { ...values, formCode: option.formCode }
  const filled = { ...auto }
  if (option.formName && (!values.formName.trim() || auto.formName)) {
    next.formName = option.formName.slice(0, 200)
    filled.formName = true
  }
  if (moduleCodes.includes(option.moduleCode) && (!values.moduleCode || auto.moduleCode)) {
    next.moduleCode = option.moduleCode
    filled.moduleCode = true
  }
  return { values: next, auto: filled }
}

export function validateForm(values, { isNew }) {
  const errors = {}
  if (isNew) {
    const code = values.formCode.trim()
    if (!code) errors.formCode = 'Enter a form code.'
    else if (!CODE.test(code) || code.length > 80)
      errors.formCode = 'Use capital letters, digits and underscores, starting with a letter.'
  }
  if (!values.formName.trim()) errors.formName = 'Enter the form name.'
  else if (values.formName.trim().length > 200) errors.formName = 'Use at most 200 characters.'
  if (!values.moduleCode) errors.moduleCode = 'Choose the module that owns this form.'
  if (values.businessOwner.trim().length > 200) errors.businessOwner = 'Use at most 200 characters.'
  const route = values.detailRoute.trim()
  if (route && (!DETAIL_ROUTE.test(route) || route.length > 500))
    errors.detailRoute = 'Use an application path such as /hr/requisitions/:requisitionId.'
  if (values.description.trim().length > 1000) errors.description = 'Use at most 1000 characters.'
  if (!values.triggerEvents.length) errors.triggerEvents = 'Choose at least one event.'
  return errors
}

export function formPayload(values, { isNew }) {
  const body = {
    formName: values.formName.trim(),
    moduleCode: values.moduleCode,
    businessOwner: values.businessOwner.trim() || null,
    detailRoute: values.detailRoute.trim() || null,
    description: values.description.trim() || null,
    triggerEvents: [...values.triggerEvents],
  }
  return isNew ? { formCode: values.formCode.trim(), ...body } : body
}

// --- failures ----------------------------------------------------------------------------------
const REASONS = Object.freeze({
  FORM_INACTIVE: 'The form is inactive. Activate it first.',
  FORM_HANDLER_NOT_REGISTERED:
    'The form is not integrated with Workflow Manager V2 yet. Its development team must register the form handler.',
  MAPPING_NOT_PUBLISHED: 'Publish the form’s data mapping first.',
  STATUS_TARGET_NOT_TABLE:
    'The data mapping reads the record from a view. Map the main record from its table, so its status can be updated.',
  STATUS_VALUE_MISSING:
    'The data mapping does not give every outcome a status value. Map In approval, Approved and Rejected, and Draft (used when a request is returned or cancelled).',
  KEY_INCLUDES_STATUS:
    'The data mapping’s record key includes the status column, which changes during approval. Use only the columns that identify the record (usually HEADER_ID).',
  NO_DETAIL_ROUTE:
    'Register the form page (for example /hr/sick-leave/:leaveId). Without it no page can show “Submit for approval”.',
  ROUTE_KEY_MISMATCH:
    'The form page route cannot identify the record: give it one parameter per record-key column (a one-column key needs one parameter, e.g. :id).',
  NO_FORM_PERMISSION:
    'No permission matches this form: the form code must be the form’s RBAC resource in its module (with View and Update), or nobody can see or submit the record.',
  NO_PUBLISHED_WORKFLOW: 'No published workflow serves this form yet.',
  SINGLE_ENGINE_NOT_CONFIRMED:
    'Confirm that no other approval engine (Workflow Manager V1 or the legacy system) handles this form.',
})

const CONFLICTS = Object.freeze({
  STALE_RECORD: 'Someone else changed this record. Reload it and apply your change again.',
  RECORD_BUSY: 'Another change to this record is in progress. Wait a moment and try again.',
  FORM_CODE_EXISTS: 'A form with this code is already registered.',
  RUNTIME_NOT_READY: 'This form cannot run live yet.',
  OPEN_VERSION_EXISTS: 'Another version of this mapping is still open. Finish or delete it first.',
  VERSION_NOT_EDITABLE: 'Only a draft can be changed. Create a new version instead.',
  INVALID_LIFECYCLE_STATE: 'This version has moved on. Reload to see its current state.',
  VERSION_NOT_VALID: 'Fix the listed problems before publishing.',
  VERSION_NOT_PUBLISHABLE: 'This version can no longer be published as approved.',
  MAPPING_INCOMPLETE: 'Complete the mapping before previewing a record.',
  MAPPING_IN_USE: 'Published workflows use this form. Publish a newer mapping instead.',
  FORM_INACTIVE: 'Activate the form first.',
  WORKFLOW_CODE_EXISTS: 'A workflow with this code already exists.',
  WORKFLOW_PUBLISHED: 'Retire the published version before deactivating the workflow.',
  WORKFLOW_INACTIVE: 'Activate the workflow first.',
  TEMPLATE_CODE_EXISTS: 'A template with this code already exists.',
  TEMPLATE_INACTIVE: 'Activate the template first.',
  TEMPLATE_ACTIVE: 'Deactivate the template before deleting it.',
  FORM_ACTIVE: 'Deactivate the form before deleting it.',
  WORKFLOW_ACTIVE: 'Deactivate the workflow before deleting it.',
  TEMPLATE_NOT_VALID: 'Fix the template problems before sending a test.',
  NO_EMAIL_ADDRESS: 'Your employee record has no e-mail address for a test message.',
  DELIVERY_UNAVAILABLE: 'The test e-mail could not be sent. Try again later.',
})

// Conflicts that mean "what you see is out of date": the user should reload, not retry.
const RELOAD_CODES = Object.freeze(['STALE_RECORD', 'INVALID_LIFECYCLE_STATE', 'DELEGATION_CLOSED'])

export function describeWf2Failure(error) {
  const failure = describeFailure(error)
  // An unconfirmed outcome is checked by reloading too (never by repeating the request).
  if (failure.kind === 'unknown') return { ...failure, reload: true }
  const details = (error?.details || []).map(
    (item) =>
      (typeof item.detail === 'string' && item.detail) ||
      REASONS[item.message] ||
      describeReason(item.message) ||
      item.message,
  )
  if (CONFLICTS[error?.code]) {
    return {
      ...failure,
      message: CONFLICTS[error.code],
      details,
      stale: error.code === 'STALE_RECORD',
      reload: RELOAD_CODES.includes(error.code),
    }
  }
  return {
    ...failure,
    details: error?.status === 400 ? [] : details,
    reload: RELOAD_CODES.includes(error?.code),
  }
}

/** Per-field messages from a 400 response, for inline display. */
export function fieldErrorsFrom(error) {
  if (error?.status !== 400 || !Array.isArray(error.details)) return {}
  return Object.fromEntries(
    error.details
      .filter((item) => typeof item.field === 'string')
      .map((item) => [
        item.field.split('.')[0],
        REASONS[item.message] || describeReason(item.message) || item.message,
      ]),
  )
}
