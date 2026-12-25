// Workflow Manager V2 — M3 workflow designer: description helpers, editing helpers, finding
// locations, contract readers and service requests. Mocked transport only.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApiClient } from '../src/services/api/apiClient.js'
import { createCsrfStore } from '../src/services/api/csrfStore.js'
import { readResolveResult, readWorkflowVersionDetail } from '../src/features/workflow-manager-v2/wf2Contract.js'
import { createWf2Service } from '../src/features/workflow-manager-v2/wf2Service.js'
import {
  describeApprover,
  describeCondition,
  designStepOf,
  findingRouteIndex,
  fieldUsage,
  move,
  newApprover,
  newLevel,
  newRoute,
  reorder,
  suggestFieldMap,
} from '../src/features/workflow-manager-v2/wf2DesignModel.js'
import { SESSION_TOKEN, recordingFetch, success } from './helpers/http.mjs'

const fields = [
  { key: 'requester', label: 'Requester', type: 'STRING', role: 'REQUESTER' },
  { key: 'division', label: 'Division', type: 'STRING', role: 'DIVISION' },
  { key: 'amount', label: 'Amount', type: 'NUMBER', role: 'AMOUNT' },
]
const config = () => ({
  fields,
  routes: [
    {
      id: 'aap',
      name: 'AAP BU',
      condition: { op: 'AND', rules: [{ field: 'division', operator: 'IN', values: ['AAP BU', 'Shared Services'] }, { op: 'OR', rules: [{ field: 'amount', operator: 'GREATER_OR_EQUAL', value: 50000 }, { field: 'amount', operator: 'IS_EMPTY' }] }] },
      levels: [{ ...newLevel([], 'Supervisor'), approvers: [{ type: 'SUPERVISOR', depth: 2, field: 'requester' }] }],
    },
  ],
  noMatch: 'EXCEPTION',
})

test('a workflow finding identifies the route to open', () => {
  assert.equal(findingRouteIndex('routes[2].levels[1].approvers[0].field'), 2)
  assert.equal(findingRouteIndex('bindings[0].fieldMap.requester'), null)
})

test('drag ordering moves a level to its drop position without changing the original list', () => {
  const original = ['manager', 'hr', 'finance']
  assert.deepEqual(reorder(original, 0, 2), ['hr', 'finance', 'manager'])
  assert.deepEqual(original, ['manager', 'hr', 'finance'])
  assert.equal(reorder(original, 0, 9), original)
})

test('approvers and conditions are described in business language', () => {
  assert.equal(describeApprover({ type: 'SUPERVISOR', depth: 1, field: 'requester' }, fields), 'Direct supervisor of Requester')
  assert.equal(describeApprover({ type: 'SUPERVISOR', depth: 2, field: 'requester' }, fields), "Supervisor's supervisor of Requester")
  assert.equal(describeApprover({ type: 'SUPERVISOR', depth: 1, field: 'requester', optional: true }, fields), 'Direct supervisor of Requester, if there is one')
  assert.equal(describeApprover({ type: 'EMPLOYEE', employeeNumber: '1190', displayName: 'TEST, APPROVER' }), 'TEST, APPROVER (1190)')
  assert.equal(describeApprover({ type: 'ROLE', roleCode: 'FIN_MGR' }, [], [{ roleCode: 'FIN_MGR', roleName: 'Finance Manager' }]), 'Finance Manager (role)')
  assert.equal(
    describeCondition(config().routes[0].condition, fields),
    'Division is one of AAP BU, Shared Services and (Amount is at least 50000 or Amount is empty)',
  )
  assert.equal(describeCondition(null), 'Every other request')
})

test('new levels, routes and approvers get safe defaults', () => {
  const level = newLevel([{ id: 'level1' }], 'Level 1')
  assert.equal(level.id, 'level12')
  assert.deepEqual(level.actions, ['APPROVE', 'REJECT', 'RFI', 'FORWARD'])
  assert.equal(level.excludeRequester, false)
  const route = newRoute(config())
  assert.equal(route.condition.rules[0].field, 'requester')
  assert.deepEqual(newApprover('SUPERVISOR', fields), { type: 'SUPERVISOR', depth: 1, field: 'requester' })
  assert.deepEqual(newApprover('EMPLOYEE', fields), { type: 'EMPLOYEE', employeeNumber: '', displayName: '' })
  assert.deepEqual(move([1, 2, 3], 0, -1), [1, 2, 3])
  assert.deepEqual(move([1, 2, 3], 1, 1), [1, 3, 2])
})

test('a field in use is reported so it cannot be removed', () => {
  assert.deepEqual(fieldUsage(config(), 'division'), { conditions: 1, approvers: 0 })
  assert.deepEqual(fieldUsage(config(), 'requester'), { conditions: 0, approvers: 1 })
  assert.deepEqual(fieldUsage(config(), 'unused'), { conditions: 0, approvers: 0 })
})

test('matching existing workflow values to a form', () => {
  const formFields = [
    { key: 'requesterNumber', label: 'Requested by', type: 'NUMBER', role: 'REQUESTER' },
    { key: 'division', label: 'Division', type: 'STRING', role: 'DIVISION' },
    { key: 'budget', label: 'Budget', type: 'NUMBER', role: 'AMOUNT' },
    { key: 'jobName', label: 'Job', type: 'STRING', role: null },
  ]
  assert.deepEqual(suggestFieldMap(fields, formFields), { requester: 'requesterNumber', division: 'division', amount: 'budget' })
})

test('server findings point to the designer step that fixes them', () => {
  assert.equal(designStepOf('bindings[0].fieldMap.requester'), 'forms')
  assert.equal(designStepOf('fields'), 'forms')
  assert.equal(designStepOf('routes[1].condition.rules[0].value'), 'routes')
  assert.equal(designStepOf('routes[0].levels[2].approvers[0]'), 'levels')
  assert.equal(designStepOf('routes[0].levels[2].sla.escalateTo'), 'actions')
  assert.equal(designStepOf('noMatch'), 'routes')
})

const versionDetail = (overrides = {}) => ({
  workflowVersionId: '11',
  workflowId: '3',
  versionNo: 1,
  lifecycleState: 'DRAFT',
  designMode: 'ADVANCED',
  effectiveFrom: null,
  effectiveTo: null,
  bindingCount: 1,
  submittedBy: null,
  submittedByName: null,
  publishedAt: null,
  publishedByName: null,
  createdBy: '1',
  createdByName: 'Ava',
  updatedAt: '2026-11-25T08:00:00.000Z',
  updatedByName: 'Ava',
  rowVersion: 2,
  config: config(),
  bindings: [{ formId: '7', formCode: 'PERSONNEL_REQUISITION', formName: 'Personnel Requisition', eventCode: 'SUBMIT', scopeKey: '*', mappingId: null, fieldMap: { requester: 'requesterNumber' } }],
  findings: [],
  ...overrides,
})

test('workflow version reader validates bindings and modes', () => {
  assert.equal(readWorkflowVersionDetail(versionDetail()).bindings[0].formCode, 'PERSONNEL_REQUISITION')
  assert.throws(() => readWorkflowVersionDetail(versionDetail({ designMode: 'BPMN' })))
  assert.throws(() => readWorkflowVersionDetail(versionDetail({ bindings: [{ formId: '7', eventCode: 'APPROVE', scopeKey: '*', fieldMap: {} }] })))
})

test('saving a version sends only the documented binding fields', async () => {
  const { fetchImpl, calls } = recordingFetch(() => success(versionDetail({ rowVersion: 3 })))
  const csrfStore = createCsrfStore()
  csrfStore.setSessionToken(SESSION_TOKEN)
  const service = createWf2Service({ client: createApiClient({ baseUrl: '/api/v1', fetchImpl, csrfStore, onUnauthorized: () => {} }) })
  const detail = readWorkflowVersionDetail(versionDetail())
  await service.updateWorkflowVersion('3', '11', { designMode: 'ADVANCED', config: detail.config, bindings: detail.bindings, effectiveFrom: null, effectiveTo: null }, 2)
  assert.match(calls[0].url, /\/workflow-v2\/workflows\/3\/versions\/11$/)
  assert.equal(calls[0].init.method, 'PUT')
  const body = JSON.parse(calls[0].init.body)
  assert.deepEqual(body.bindings, [{ formId: '7', eventCode: 'SUBMIT', scopeKey: '*', fieldMap: { requester: 'requesterNumber' } }])
  assert.equal(body.rowVersion, 2)
  await service.workflowAction('3', '11', 'publish', { rowVersion: 3 })
  assert.match(calls[1].url, /\/versions\/11\/publish$/)
  assert.equal(calls[1].init.headers.get('X-CSRF-Token'), SESSION_TOKEN)
  const employees = recordingFetch(() => success([{ employeeNumber: '1190', fullName: 'TEST, APPROVER', jobTitle: null, department: null, hasAccount: false }]))
  const lookup = createWf2Service({ client: createApiClient({ baseUrl: '/api/v1', fetchImpl: employees.fetchImpl, csrfStore, onUnauthorized: () => {} }) })
  const [person] = await lookup.searchEmployees('essa')
  assert.equal(person.hasAccount, false)
  assert.equal(new URL(employees.calls[0].url, 'http://x').searchParams.get('search'), 'essa')
})

test('resolve results keep people, skips and issues and reject malformed answers', () => {
  const result = readResolveResult({
    source: 'RECORD',
    record: { found: true, issues: [] },
    values: { requester: '2172' },
    route: { id: 'main', name: 'Main route' },
    levels: [
      { levelId: 'l3', levelName: 'HR', mode: 'ANY', quorum: null, approvers: [{ employeeNumber: '2280', fullName: 'Test, Supervisor', jobTitle: null, department: null, canAct: true }], fyi: [], skipped: true, skipReason: 'NO_SUPERVISOR', issues: [] },
      { levelId: 'l4', levelName: 'HR manager', mode: 'ANY', quorum: null, approvers: [{ employeeNumber: '1190', fullName: 'TEST, APPROVER', jobTitle: null, department: null, canAct: false }], fyi: [], skipped: false, issues: [{ severity: 'ERROR', code: 'APPROVER_NO_ACCOUNT', message: 'No account.' }] },
    ],
    issues: [],
  })
  assert.equal(result.levels[0].skipped, true)
  assert.equal(result.levels[0].skipReason, 'NO_SUPERVISOR')
  assert.equal(result.levels[1].skipReason, null)
  assert.equal(result.levels[1].approvers[0].canAct, false)
  assert.throws(() => readResolveResult({ source: 'GUESS', levels: [], issues: [], values: {} }))
})

test('designer steps combine paths and approvers into one Approval step', async () => {
  const { designSteps } = await import('../src/features/workflow-manager-v2/wf2DesignModel.js')
  const keys = ['forms', 'levels', 'actions', 'emails', 'review']
  assert.deepEqual(designSteps('STANDARD').map((s) => s.key), keys)
  assert.deepEqual(designSteps('ADVANCED').map((s) => s.key), keys)
  assert.equal(designSteps('STANDARD')[1].label, 'Approval')
  for (const step of designSteps('STANDARD')) assert.ok(step.guide.length > 0, step.key)
})

test('linkForm maps existing workflow values without requiring every form value', async () => {
  const { linkForm, addFormValue } = await import('../src/features/workflow-manager-v2/wf2DesignModel.js')
  const design = { designMode: 'STANDARD', config: { fields: [{ key: 'requester', label: 'Requester', type: 'EMPLOYEE', role: 'REQUESTER' }] }, bindings: [] }
  const form = { formId: '35', formName: 'Personnel Requisition', formCode: 'REQF' }
  const formFields = [
    { key: 'requestedBy', label: 'Requested by', type: 'EMPLOYEE', role: 'REQUESTER' },
    { key: 'department', label: 'Department', type: 'STRING', role: null },
  ]
  const linked = linkForm(design, form, formFields)
  assert.equal(linked.bindings.length, 1)
  assert.deepEqual(linked.bindings[0], { formId: '35', formName: 'Personnel Requisition', formCode: 'REQF', eventCode: 'SUBMIT', scopeKey: '*', fieldMap: { requester: 'requestedBy' } })
  assert.deepEqual(linked.config.fields.map((f) => f.key), ['requester'])
  assert.equal(linkForm(linked, form, formFields), linked, 'a linked form is not added twice')
  const withDepartment = addFormValue(linked, 0, formFields[1])
  assert.deepEqual(withDepartment.config.fields.map((f) => f.key), ['requester', 'department'])
  assert.equal(withDepartment.bindings[0].fieldMap.department, 'department')
  assert.equal(addFormValue(withDepartment, 0, formFields[1]), withDepartment, 'a mapped form value is not added twice')
})

test('a form is linked on every event it starts approval on, with one shared set of values', async () => {
  const { linkForm, addFormValue, bindingGroups, setFormEvents, updateFormBindings } = await import('../src/features/workflow-manager-v2/wf2DesignModel.js')
  const design = { designMode: 'STANDARD', config: { fields: [{ key: 'requester', label: 'Requester', type: 'EMPLOYEE', role: 'REQUESTER' }] }, bindings: [] }
  const form = { formId: '35', formName: 'Personal Requisitions', formCode: 'REQUISITIONS', triggerEvents: ['SUBMIT', 'RESUBMIT'] }
  const formFields = [
    { key: 'requestedBy', label: 'Requested by', type: 'EMPLOYEE', role: 'REQUESTER' },
    { key: 'deptName', label: 'Department', type: 'STRING', role: null },
  ]
  const linked = linkForm(design, form, formFields)
  assert.deepEqual(linked.bindings.map((b) => b.eventCode), ['SUBMIT', 'RESUBMIT'], 'resubmitted requests are routed too')
  assert.deepEqual(bindingGroups(linked.bindings), [{ formId: '35', indices: [0, 1] }], 'shown as one form card')
  // Values and organizations stay the same on every event of the form.
  const scoped = updateFormBindings(linked, '35', { scopeKey: 'HR' })
  assert.deepEqual(scoped.bindings.map((b) => b.scopeKey), ['HR', 'HR'])
  const withDept = addFormValue(linked, 0, formFields[1])
  assert.ok(withDept.bindings.every((b) => b.fieldMap.department === 'deptName'))
  // Unticking an event keeps the other; the last event cannot be removed; ticking copies values.
  const submitOnly = setFormEvents(withDept, '35', ['SUBMIT'])
  assert.deepEqual(submitOnly.bindings.map((b) => b.eventCode), ['SUBMIT'])
  assert.equal(setFormEvents(submitOnly, '35', []), submitOnly)
  const both = setFormEvents(submitOnly, '35', ['SUBMIT', 'RESUBMIT'])
  assert.deepEqual(both.bindings[1].fieldMap, both.bindings[0].fieldMap)
})

test('autoEmails picks the active template of each moment, published first, and keeps choices', async () => {
  const { autoEmails } = await import('../src/features/workflow-manager-v2/wf2DesignModel.js')
  const templates = [
    { templateCode: 'DRAFT_TASK', eventCode: 'TASK_ASSIGNED', isActive: true, publishedVersionNo: null },
    { templateCode: 'LIVE_TASK', eventCode: 'TASK_ASSIGNED', isActive: true, publishedVersionNo: 1 },
    { templateCode: 'OLD_DONE', eventCode: 'APPROVED', isActive: false, publishedVersionNo: 2 },
    { templateCode: 'NEW_SUBMIT', eventCode: 'SUBMITTED', isActive: true, publishedVersionNo: 1 },
  ]
  const config = autoEmails({ fields: [], emails: { SUBMITTED: 'MINE' } }, templates)
  assert.deepEqual(config.emails, { SUBMITTED: 'MINE', TASK_ASSIGNED: 'LIVE_TASK' })
})

test('no reviews: an open workflow or template offers only Publish (publish-now); published offers Retire', async () => {
  const { publicationActions } = await import('../src/features/workflow-manager-v2/wf2MappingModel.js')
  const keys = { SUBMIT: 's', APPROVE: 'a', REJECT: 'r', RELEASE: 'p', CLOSE: 'c', DIRECT: 'u' }
  const can = (key) => key !== 'none'
  for (const lifecycleState of ['DRAFT', 'REVIEW', 'APPROVED']) {
    assert.deepEqual(
      publicationActions({ lifecycleState, createdBy: '1', submittedBy: '1' }, { can, userId: '1', keys }).map((a) => a.action),
      ['publish-now'],
      lifecycleState,
    )
  }
  assert.deepEqual(publicationActions({ lifecycleState: 'PUBLISHED' }, { can, userId: '1', keys }).map((a) => a.action), ['retire'])
  assert.deepEqual(publicationActions({ lifecycleState: 'DRAFT' }, { can: () => false, userId: '1', keys }), [])
  const { PUBLICATION_PATHS } = await import('../src/features/workflow-manager-v2/wf2Service.js')
  assert.ok(PUBLICATION_PATHS.includes('publish-now'), 'the client lets the publish-now action through')
})
