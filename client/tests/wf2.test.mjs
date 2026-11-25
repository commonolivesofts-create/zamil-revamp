// Workflow Manager V2: contract, service, client-side rules, registry definition and parity with
// the backend permission catalogue. Mocked transport only: no backend, Oracle or e-mail access.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ApiError, createApiClient } from '../src/services/api/apiClient.js'
import { createCsrfStore } from '../src/services/api/csrfStore.js'
import { readForm, readOverview, readPage } from '../src/features/workflow-manager-v2/wf2Contract.js'
import { createWf2Service } from '../src/features/workflow-manager-v2/wf2Service.js'
import {
  PATHS,
  WF2,
  describeWf2Failure,
  fieldErrorsFrom,
  formJourney,
  formPayload,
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
  const client = createApiClient({ baseUrl: '/api/v1', fetchImpl, csrfStore, onUnauthorized: () => {} })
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
    assert.throws(() => readForm(form(bad)), (error) => error instanceof ApiError && error.code === 'INVALID_RESPONSE')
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
    success([form()], 200, { pagination: { page: 1, limit: 20, total: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false } }),
  )
  const page = await service.listForms({ page: 1, pageSize: 20, search: 'req', moduleCode: '', status: undefined })
  assert.equal(page.items.length, 1)
  const url = new URL(calls[0].url, 'http://x')
  assert.equal(url.pathname, '/api/v1/workflow-v2/forms')
  assert.equal(url.searchParams.get('search'), 'req')
  assert.equal(url.searchParams.has('moduleCode'), false)
})

test('state changes send the CSRF token and the row version', async () => {
  const { service, calls } = serviceWith(() => success(form({ runtimeEnabled: true, rowVersion: 2 })))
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
  await assert.rejects(() => service.getForm('../users'), (error) => error.code === 'INVALID_ID')
  await assert.rejects(() => service.setFormActive('7', true, 0), (error) => error.code === 'INVALID_REQUEST')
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
  assert.deepEqual(Object.keys(errors).sort(), ['detailRoute', 'formCode', 'formName', 'moduleCode', 'triggerEvents'])
  const ok = { ...values, formCode: 'PERSONNEL_REQUISITION', formName: 'PR', moduleCode: 'HR', detailRoute: '/hr/requisitions/:id', triggerEvents: ['SUBMIT'] }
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
  assert.equal(readinessOf(form({ publishedMappingNo: 1, publishedWorkflowCount: 1 })).label, 'Awaiting form integration')
  assert.equal(readinessOf(form({ publishedWorkflowCount: 1, handlerRegistered: true, runtimeEnabled: true })).label, 'Live')
  assert.equal(readinessOf(form({ isActive: false })).label, 'Inactive')
})

test('filters from the URL are sanitised', () => {
  const filters = readFormFilters(new URLSearchParams('page=-3&moduleCode=hr;drop&status=X&sortBy=EVIL'))
  assert.deepEqual(filters, { page: 1, search: '', moduleCode: '', status: '', sortBy: 'FORM_CODE', sortDir: 'asc' })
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
  for (const match of catalog.matchAll(/^\s+([A-Z_]+): key\('([A-Z_]+)'\), \/\/ ([A-Z _]+?)(?: \(|$)/gm)) {
    const [, , resource, actions] = match
    for (const action of actions.trim().split(/\s+/)) {
      assert.ok(clientKeys.has(`${resource}:${action}`), `${resource}:${action} missing in client registry`)
    }
  }
  const used = [...routes.matchAll(/\[P\.([A-Z_]+), '([A-Z_]+)'\]/g)].map(([, r, a]) => `${r}:${a}`)
  assert.ok(used.length > 5)
  for (const key of used) assert.ok(clientKeys.has(key), `${key} used by a route but not registered`)
  for (const key of Object.values(WF2)) {
    const [, resourceAction] = key.split('.')
    assert.ok(clientKeys.has(resourceAction), `${key} unknown`)
  }
})
