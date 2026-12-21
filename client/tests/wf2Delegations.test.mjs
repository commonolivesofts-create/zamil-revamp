// Workflow Manager V2 — M5 delegations: local date-time conversion, draft checks, request bodies
// (a started rule keeps its exact start), readers and the two route families. Mocked transport.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApiClient } from '../src/services/api/apiClient.js'
import { createCsrfStore } from '../src/services/api/csrfStore.js'
import { readDelegation, readDelegationOptions } from '../src/features/workflow-manager-v2/wf2Contract.js'
import { createWf2Service } from '../src/features/workflow-manager-v2/wf2Service.js'
import {
  describeActions,
  describeScope,
  draftErrors,
  draftOf,
  fromLocalInput,
  newDraft,
  requestOf,
  toLocalInput,
} from '../src/features/workflow-manager-v2/wf2DelegationModel.js'
import { SESSION_TOKEN, recordingFetch, success } from './helpers/http.mjs'

const HOUR = 3600000
const rule = (overrides = {}) => ({
  delegationId: '7',
  delegatorUserId: '1',
  delegatorName: 'Ava',
  delegateUserId: '2',
  delegateName: 'Ben',
  scopeType: 'FORM',
  formId: '501',
  formName: 'Personnel Requisition',
  workflowId: null,
  workflowName: null,
  allowedActions: ['APPROVE', 'REJECT'],
  startAt: new Date(Date.now() - 2 * HOUR + 1234).toISOString(),
  endAt: new Date(Date.now() + 48 * HOUR).toISOString(),
  reason: null,
  status: 'ACTIVE',
  phase: 'ACTIVE',
  revokedAt: null,
  revokedByName: null,
  revokeReason: null,
  createdAt: '2026-11-26T08:00:00.000Z',
  createdBy: '1',
  createdByName: 'Ava',
  rowVersion: 1,
  ...overrides,
})

test('local date-time values round-trip to the minute', () => {
  const iso = '2026-12-01T09:30:00.000Z'
  assert.equal(fromLocalInput(toLocalInput(iso)), iso)
  assert.equal(toLocalInput(null), '')
  assert.equal(fromLocalInput(''), null)
})

test('a new draft needs a substitute and checks dates and approve', () => {
  const draft = newDraft()
  assert.deepEqual(Object.keys(draftErrors(draft)), ['delegate'])
  const bad = { ...draft, delegate: { userId: '1' }, allowedActions: ['RFI'], end: draft.start, scopeType: 'WORKFLOW' }
  assert.deepEqual(Object.keys(draftErrors(bad, { selfUserId: '1' })).sort(), ['allowedActions', 'delegate', 'end', 'workflowId'])
  const admin = draftErrors({ ...draft, delegate: { userId: '2' } }, { admin: true })
  assert.deepEqual(Object.keys(admin).sort(), ['delegator', 'reason'])
})

test('a started rule sends its exact stored start and accepts it although it is in the past', () => {
  const started = rule()
  const draft = { ...draftOf(started), end: toLocalInput(new Date(Date.now() + 72 * HOUR).toISOString()) }
  assert.deepEqual(draftErrors(draft), {})
  const body = requestOf(draft)
  assert.equal(body.startAt, started.startAt, 'seconds are kept')
  assert.equal(body.formId, '501')
  assert.equal(body.workflowId, null)
  assert.equal('delegatorUserId' in body, false)
  // An upcoming rule moved into the past is refused.
  const moved = { ...draftOf(rule({ phase: 'UPCOMING' })), start: toLocalInput(new Date(Date.now() - 3 * HOUR).toISOString()), startAt: null }
  assert.ok(draftErrors(moved).start)
})

test('admin requests carry the delegator only on create', () => {
  const draft = { ...newDraft(), delegator: { userId: '3' }, delegate: { userId: '4' }, reason: ' Urgent travel ' }
  const body = requestOf(draft, { admin: true })
  assert.equal(body.delegatorUserId, '3')
  assert.equal(body.reason, 'Urgent travel')
  assert.equal('delegatorUserId' in requestOf({ ...draft, delegationId: '9' }, { admin: true }), false)
})

test('readers validate delegations and options; descriptions are readable', () => {
  const read = readDelegation(rule())
  assert.equal(describeScope(read), 'Personnel Requisition')
  assert.equal(describeActions(read.allowedActions), 'Approve, Reject')
  assert.throws(() => readDelegation(rule({ phase: 'PAUSED' })))
  assert.throws(() => readDelegation(rule({ allowedActions: ['DELETE'] })))
  const options = readDelegationOptions({ actions: ['APPROVE'], scopeTypes: ['ALL'], maxDurationDays: 366, forms: [], workflows: [] })
  assert.equal(options.maxDurationDays, 366)
})

test('service uses /my/delegations or /delegations and sends the row version', async () => {
  const { fetchImpl, calls } = recordingFetch((url) =>
    url.includes('/options')
      ? success({ actions: ['APPROVE'], scopeTypes: ['ALL'], maxDurationDays: 366, forms: [], workflows: [] })
      : url.includes('/people')
        ? success([{ userId: '2', employeeNumber: '2502', fullName: 'Ben', jobTitle: null, department: null }])
        : url.match(/delegations(\?|$)/) && !url.includes('/revoke')
          ? success([rule()], 200, { pagination: { page: 1, limit: 20, total: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false } })
          : success(rule({ rowVersion: 2 })),
  )
  const csrfStore = createCsrfStore()
  csrfStore.setSessionToken(SESSION_TOKEN)
  const service = createWf2Service({ client: createApiClient({ baseUrl: '/api/v1', fetchImpl, csrfStore, onUnauthorized: () => {} }) })
  await service.delegationOptions(false)
  assert.match(calls[0].url, /\/workflow-v2\/my\/delegations\/options$/)
  const people = await service.searchDelegationPeople(true, 'ben')
  assert.equal(people[0].userId, '2')
  assert.match(calls[1].url, /\/workflow-v2\/delegations\/people\?search=ben$/)
  const page = await service.listDelegations(false, { page: 1, pageSize: 20, direction: 'TO_ME', search: 'ignored' })
  assert.equal(page.items.length, 1)
  assert.match(calls[2].url, /direction=TO_ME/)
  assert.doesNotMatch(calls[2].url, /search=/)
  await service.revokeDelegation(false, '7', 1, 'Back early')
  assert.match(calls[3].url, /\/my\/delegations\/7\/revoke$/)
  assert.deepEqual(JSON.parse(calls[3].init.body), { rowVersion: 1, reason: 'Back early' })
  assert.equal(calls[3].init.headers.get('X-CSRF-Token'), SESSION_TOKEN)
  await assert.rejects(() => service.updateDelegation(false, '7', {}, 0))
  await assert.rejects(() => service.revokeDelegation(false, '../7', 1))
})
