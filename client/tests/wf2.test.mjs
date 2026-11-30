// Workflow Manager V2: contract, service, client-side rules, registry definition and parity with
// the backend permission catalogue. Mocked transport only: no backend, Oracle or e-mail access.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ApiError, createApiClient } from '../src/services/api/apiClient.js'
import { createCsrfStore } from '../src/services/api/csrfStore.js'
import {
  readForm,
  readOverview,
  readPage,
} from '../src/features/workflow-manager-v2/wf2Contract.js'
import { createWf2Service } from '../src/features/workflow-manager-v2/wf2Service.js'
import {
  PATHS,
  WF2,
  connectionProblems,
  describeWf2Failure,
  integrationReady,
  fieldErrorsFrom,
  formJourney,
  formPayload,
  nextSetupStep,
  setupSteps,
  readFormFilters,
  readinessOf,
  validateForm,
} from '../src/features/workflow-manager-v2/wf2Model.js'
import { registry } from '../src/config/registry/index.js'
import { SESSION_TOKEN, failure, recordingFetch, success } from './helpers/http.mjs'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')

const form = (overrides = {}) => ({
  formId: '7',
  formCode: 'PERSONNEL_REQUISITION',
  formName: 'Personnel Requisition',
  moduleCode: 'HR',
  moduleName: 'Human Resources',
  businessOwner: 'HR Recruitment',
  detailRoute: '/hr/requisitions/:requisitionId',
  description: null,
  triggerEvents: ['SUBMIT', 'RESUBMIT'],
  isActive: true,
  runtimeEnabled: false,
  runtimeChangedAt: null,
  runtimeChangedBy: null,
  runtimeNote: null,
  handlerRegistered: false,
  publishedMappingNo: null,
  latestMappingState: null,
  publishedWorkflowCount: 0,
  rowVersion: 1,
  createdAt: '2026-11-25T08:00:00.000Z',
  createdBy: '1',
  createdByName: 'Ava Admin',
  updatedAt: '2026-11-25T08:00:00.000Z',
  updatedBy: '1',
  updatedByName: 'Ava Admin',
  ...overrides,
})

function serviceWith(responder) {
  const { fetchImpl, calls } = recordingFetch(responder)
  const csrfStore = createCsrfStore()
  csrfStore.setSessionToken(SESSION_TOKEN)
  const client = createApiClient({
    baseUrl: '/api/v1',
    fetchImpl,
    csrfStore,
    onUnauthorized: () => {},
  })
  return { service: createWf2Service({ client }), calls }
}
const body = (call) => (call.init.body === undefined ? undefined : JSON.parse(call.init.body))

// ------------------------------------------------------------------------------------- contract
test('readForm keeps documented fields and rejects malformed responses', () => {
  const value = readForm({ ...form(), unexpected: 'dropped' })
  assert.equal(value.formCode, 'PERSONNEL_REQUISITION')
  assert.equal('unexpected' in value, false)
  for (const bad of [
    { formId: 7 },
    { triggerEvents: ['APPROVE'] },
    { latestMappingState: 'LIVE' },
    { publishedWorkflowCount: -1 },
    { handlerRegistered: 'yes' },
  ]) {
    assert.throws(
      () => readForm(form(bad)),
      (error) => error instanceof ApiError && error.code === 'INVALID_RESPONSE',
    )
  }
})

test('readOverview and readPage validate their shapes', () => {
  const overview = readOverview({
    forms: { total: 2, active: 2, runtimeEnabled: 0 },
    mappings: { DRAFT: 1 },
    workflows: { total: 1, versions: { PUBLISHED: 1 } },
    templates: { total: 0, versions: {} },
    delegations: { current: 0 },
    pendingReviews: 1,
  })
  assert.equal(overview.workflows.versions.PUBLISHED, 1)
  assert.throws(() => readOverview({ forms: {} }))
  assert.throws(() => readPage({ data: [] }, readForm))
})

// -------------------------------------------------------------------------------------- service
test('service calls the V2 prefix, never the V1 Workflow Manager API', async () => {
  const { service, calls } = serviceWith(() =>
    success([form()], 200, {
      pagination: {
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    }),
  )
  const page = await service.listForms({
    page: 1,
    pageSize: 20,
    search: 'req',
    moduleCode: '',
    status: undefined,
  })
  assert.equal(page.items.length, 1)
  const url = new URL(calls[0].url, 'http://x')
  assert.equal(url.pathname, '/api/v1/workflow-v2/forms')
  assert.equal(url.searchParams.get('search'), 'req')
  assert.equal(url.searchParams.has('moduleCode'), false)
})

test('state changes send the CSRF token and the row version', async () => {
  const { service, calls } = serviceWith(() =>
    success(form({ runtimeEnabled: true, rowVersion: 2 })),
  )
  await service.setFormRuntime('7', true, { rowVersion: 1, confirmation: true, note: 'cutover' })
  assert.equal(calls[0].init.method, 'POST')
  assert.match(calls[0].url, /\/workflow-v2\/forms\/7\/runtime\/enable$/)
  assert.equal(calls[0].init.headers.get('X-CSRF-Token'), SESSION_TOKEN)
  assert.deepEqual(body(calls[0]), { rowVersion: 1, note: 'cutover', confirmation: true })

  await service.setFormRuntime('7', false, { rowVersion: 2 })
  assert.deepEqual(body(calls[1]), { rowVersion: 2, note: null })
})

test('invalid identifiers and row versions are refused before any request', async () => {
  const { service, calls } = serviceWith(() => success(form()))
  await assert.rejects(
    () => service.getForm('../users'),
    (error) => error.code === 'INVALID_ID',
  )
  await assert.rejects(
    () => service.setFormActive('7', true, 0),
    (error) => error.code === 'INVALID_REQUEST',
  )
  assert.equal(calls.length, 0)
})

// ---------------------------------------------------------------------------------------- model
test('form validation mirrors the backend rules', () => {
  const values = {
    formCode: 'bad code',
    formName: ' ',
    moduleCode: '',
    businessOwner: '',
    detailRoute: 'https://x.example',
    description: '',
    triggerEvents: [],
  }
  const errors = validateForm(values, { isNew: true })
  assert.deepEqual(Object.keys(errors).sort(), [
    'detailRoute',
    'formCode',
    'formName',
    'moduleCode',
    'triggerEvents',
  ])
  const ok = {
    ...values,
    formCode: 'PERSONNEL_REQUISITION',
    formName: 'PR',
    moduleCode: 'HR',
    detailRoute: '/hr/requisitions/:id',
    triggerEvents: ['SUBMIT'],
  }
  assert.deepEqual(validateForm(ok, { isNew: true }), {})
  assert.equal('formCode' in formPayload(ok, { isNew: false }), false)
  assert.equal(formPayload(ok, { isNew: true }).businessOwner, null)
})

test('journey and readiness reflect the setup state', () => {
  assert.deepEqual(
    formJourney(form()).map((s) => s.state),
    ['done', 'current', 'pending', 'pending', 'pending'],
  )
  assert.equal(readinessOf(form()).label, 'Needs data mapping')
  assert.equal(
    readinessOf(form({ publishedMappingNo: 1, publishedWorkflowCount: 1 })).label,
    'Awaiting form integration',
  )
  assert.equal(
    readinessOf(form({ publishedWorkflowCount: 1, handlerRegistered: true, runtimeEnabled: true }))
      .label,
    'Live',
  )
  assert.equal(readinessOf(form({ isActive: false })).label, 'Inactive')
})

test('the guided set-up moves step by step and never creates a second workflow', () => {
  const states = (f, wfs, emailsConfigured = true) =>
    setupSteps(f, wfs, emailsConfigured).map((s) => s.state)
  // Registered only: mapping is next; later steps are locked (no link).
  const fresh = setupSteps(form())
  assert.deepEqual(
    fresh.map((s) => s.state),
    ['done', 'current', 'pending', 'pending', 'pending'],
  )
  assert.equal(fresh[1].to, '/workflow-manager-v2/forms/7/mapping')
  assert.equal(fresh[3].to, null)
  // Mapping published: emails come next, then a new workflow for this form.
  const mapped = form({ publishedMappingNo: 1 })
  assert.equal(nextSetupStep(mapped).key, 'emails')
  assert.equal(nextSetupStep(mapped).to, '/workflow-manager-v2/templates?forForm=7')
  assert.equal(setupSteps(mapped)[3].to, null)
  // A draft workflow exists: continue it (test and publish), never a new one.
  const draft = { workflowId: '40', latestState: 'DRAFT', publishedVersionNo: null }
  assert.deepEqual(states(mapped, [draft]), ['done', 'done', 'done', 'current', 'pending'])
  assert.equal(
    nextSetupStep(mapped, [draft], true).to,
    '/workflow-manager-v2/workflows/40?forForm=7&step=review',
  )
  // Published: go live is last; live means done.
  const published = form({
    publishedMappingNo: 1,
    publishedWorkflowCount: 1,
    handlerRegistered: true,
  })
  assert.equal(nextSetupStep(published, [{ ...draft, publishedVersionNo: 1 }]).key, 'live')
  assert.equal(nextSetupStep({ ...published, runtimeEnabled: true }, []), null)
})

test('filters from the URL are sanitised', () => {
  const filters = readFormFilters(
    new URLSearchParams('page=-3&moduleCode=hr;drop&status=X&sortBy=EVIL'),
  )
  assert.deepEqual(filters, {
    page: 1,
    search: '',
    moduleCode: '',
    status: '',
    sortBy: 'FORM_CODE',
    sortDir: 'asc',
  })
})

test('failures explain runtime blockers in business language', async () => {
  const { service } = serviceWith(() =>
    failure(409, 'RUNTIME_NOT_READY', 'Not ready', {
      details: [{ field: 'runtime', message: 'FORM_HANDLER_NOT_REGISTERED' }],
    }),
  )
  const error = await service.setFormRuntime('7', true, { rowVersion: 1 }).catch((e) => e)
  const described = describeWf2Failure(error)
  assert.equal(described.message, 'This form cannot run live yet.')
  assert.match(described.details[0], /not integrated/)
  assert.deepEqual(fieldErrorsFrom(error), {})
})

// --------------------------------------------------------------------------- registry and parity
test('V2 has its own module, routes and navigation group, separate from V1', () => {
  const v2 = registry.modules.find((m) => m.code === 'WORKFLOW_MANAGER_V2')
  assert.ok(v2, 'module registered')
  const entries = registry.entries.filter((e) => e.section === 'workflow-manager-v2')
  assert.ok(entries.length >= 4)
  for (const entry of entries) {
    assert.match(entry.id, /^wf2-/)
    assert.ok(entry.path.startsWith('/workflow-manager-v2'))
    assert.equal(entry.enabledBy?.env, 'VITE_FEATURE_WORKFLOW_MANAGER_V2')
    assert.match(entry.permission, /^WORKFLOW_MANAGER_V2./)
  }
  assert.equal(PATHS.form('7'), '/workflow-manager-v2/forms/7')
})

test('client permission keys equal the backend V2 catalogue and routes', async () => {
  const catalog = await read('../../server/src/modules/workflow-manager-v2/wf2.catalog.js')
  const routes = await read('../../server/src/modules/workflow-manager-v2/wf2.routes.js')
  const v2 = registry.modules.find((m) => m.code === 'WORKFLOW_MANAGER_V2')
  const clientKeys = new Set(v2.resources.flatMap((r) => r.actions.map((a) => `${r.code}:${a}`)))
  for (const match of catalog.matchAll(
    /^\s+([A-Z_]+): key\('([A-Z_]+)'\), \/\/ ([A-Z _]+?)(?: \(|$)/gm,
  )) {
    const [, , resource, actions] = match
    for (const action of actions.trim().split(/\s+/)) {
      assert.ok(
        clientKeys.has(`${resource}:${action}`),
        `${resource}:${action} missing in client registry`,
      )
    }
  }
  const used = [...routes.matchAll(/\[P\.([A-Z_]+), '([A-Z_]+)'\]/g)].map(([, r, a]) => `${r}:${a}`)
  assert.ok(used.length > 5)
  for (const key of used)
    assert.ok(clientKeys.has(key), `${key} used by a route but not registered`)
  for (const key of Object.values(WF2)) {
    const [, resourceAction] = key.split('.')
    assert.ok(clientKeys.has(resourceAction), `${key} unknown`)
  }
})

test('register form: catalogue form codes are matched as you type and fill name and module', async () => {
  const { matchFormCodes, applyFormCode } =
    await import('../src/features/workflow-manager-v2/wf2Model.js')
  const { readFormCodeOption } = await import('../src/features/workflow-manager-v2/wf2Contract.js')
  const options = [
    {
      formCode: 'REQUISITIONS',
      formName: 'Personal Requisitions',
      moduleCode: 'HR',
      moduleName: 'Human Resources',
      registeredFormId: null,
    },
    {
      formCode: 'SICK_LEAVE',
      formName: 'Sick leave',
      moduleCode: 'HR_EMPLOYEE_SERVICES',
      moduleName: 'Employee services',
      registeredFormId: null,
    },
    {
      formCode: 'SICK_LEAVE_REPORT',
      formName: 'Sick leave report',
      moduleCode: 'HR_EMPLOYEE_SERVICES',
      moduleName: 'Employee services',
      registeredFormId: '4',
    },
    {
      formCode: 'TRANSFER',
      formName: 'Transfer request',
      moduleCode: 'HR_EMPLOYEE_SERVICES',
      moduleName: 'Employee services',
      registeredFormId: null,
    },
  ].map(readFormCodeOption)

  assert.deepEqual(
    matchFormCodes(options, 'sick').map((o) => o.formCode),
    ['SICK_LEAVE', 'SICK_LEAVE_REPORT'],
  )
  assert.deepEqual(
    matchFormCodes(options, 'transfer req').map((o) => o.formCode),
    ['TRANSFER'],
  )
  assert.deepEqual(
    matchFormCodes(options, 'human').map((o) => o.formCode),
    ['REQUISITIONS'],
  )
  assert.equal(
    matchFormCodes(options, '').at(-1).formCode,
    'SICK_LEAVE_REPORT',
    'registered codes come last',
  )
  assert.equal(matchFormCodes(options, '', 2).length, 2)

  const empty = { formCode: '', formName: '', moduleCode: '' }
  const first = applyFormCode(empty, options[1], {}, ['HR', 'HR_EMPLOYEE_SERVICES'])
  assert.deepEqual(first.values, {
    formCode: 'SICK_LEAVE',
    formName: 'Sick leave',
    moduleCode: 'HR_EMPLOYEE_SERVICES',
  })
  // A second pick replaces what was filled automatically…
  const second = applyFormCode(first.values, options[0], first.auto, ['HR', 'HR_EMPLOYEE_SERVICES'])
  assert.equal(second.values.formName, 'Personal Requisitions')
  assert.equal(second.values.moduleCode, 'HR')
  // …but never what the user typed, and never a module they cannot choose.
  const typed = applyFormCode(
    { formCode: '', formName: 'My own name', moduleCode: '' },
    options[0],
    {},
    ['HR_EMPLOYEE_SERVICES'],
  )
  assert.equal(typed.values.formName, 'My own name')
  assert.equal(typed.values.moduleCode, '')
})

test('new workflow / template dialogs: codes are suggested from the name and checked live', async () => {
  const { suggestCode, codeProblem } =
    await import('../src/features/workflow-manager-v2/wf2Model.js')
  assert.equal(suggestCode('Sick leave (HR) – approval'), 'SICK_LEAVE_HR_APPROVAL')
  assert.equal(suggestCode('  2024 budget review '), 'BUDGET_REVIEW')
  assert.equal(suggestCode(''), '')
  assert.equal(suggestCode('a'.repeat(100)).length, 80)
  assert.equal(codeProblem(''), 'Enter a code.')
  assert.equal(codeProblem('1ABC'), 'Start with a capital letter.')
  assert.equal(codeProblem('ABC-1'), 'Use capital letters, digits and _ only.')
  assert.equal(codeProblem('A'.repeat(81)), 'Use at most 80 characters.')
  assert.equal(codeProblem('PERSONNEL_REQUISITION'), null)
})

test('form codes lookup reads the catalogue suggestions', async () => {
  const { service, calls } = serviceWith(async () =>
    success([
      {
        formCode: 'SICK_LEAVE',
        formName: 'Sick leave',
        moduleCode: 'HR',
        moduleName: null,
        registeredFormId: null,
      },
    ]),
  )
  const items = await service.listFormCodes()
  assert.match(calls[0].url, /\/workflow-v2\/lookups\/form-codes$/)
  assert.equal(items[0].formName, 'Sick leave')
})

test('a form without code goes live through the generic connection once its status mapping is complete', () => {
  const generic = (blockers) =>
    form({
      handlerRegistered: false,
      connection: 'GENERIC',
      publishedMappingNo: 1,
      publishedWorkflowCount: 1,
      genericConnection: { target: { object: 'XXZP_REQ', column: 'STATUS', values: {} }, blockers },
    })
  assert.equal(integrationReady(generic([])), true)
  assert.deepEqual(connectionProblems(generic([])), [])
  assert.equal(readinessOf(generic([])).label, 'Ready to go live')
  const live = setupSteps(generic([])).at(-1)
  assert.equal(live.action, 'Go live')

  const missing = generic(['STATUS_VALUE_MISSING'])
  assert.equal(integrationReady(missing), false)
  assert.match(connectionProblems(missing)[0], /status value/)
  const step = setupSteps(missing).at(-1)
  assert.equal(step.action, 'Complete the status mapping')
  assert.equal(step.to, PATHS.mapping('7'), 'the step opens the data mapping')
  assert.match(connectionProblems(generic(['STATUS_TARGET_NOT_TABLE']))[0], /view/)

  const code = form({ handlerRegistered: true, connection: 'CODE', genericConnection: null })
  assert.equal(integrationReady(code), true)
  assert.deepEqual(connectionProblems(code), [])
})

test('Go live refusals of a form without code are explained in words', () => {
  const error = new ApiError('x', {
    status: 409,
    code: 'RUNTIME_NOT_READY',
    details: [{ field: 'runtime', message: 'MAPPING_NOT_PUBLISHED' }],
  })
  assert.match(JSON.stringify(describeWf2Failure(error)), /Publish the form’s data mapping first/)
})
