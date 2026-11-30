// Workflow Manager V2 — M7 hardening: out-of-date conflicts and unconfirmed outcomes offer a
// reload (never a blind retry), and condition values keep spaces and parse numbers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { ApiError } from '../src/services/api/apiClient.js'
import { parseValues } from '../src/features/workflow-manager-v2/wf2DesignModel.js'
import { describeWf2Failure } from '../src/features/workflow-manager-v2/wf2Model.js'

const apiError = (status, code, message = 'Refused') => new ApiError(message, { status, code })

test('stale and moved-on records offer a reload', () => {
  const stale = describeWf2Failure(apiError(409, 'STALE_RECORD'))
  assert.equal(stale.reload, true)
  assert.equal(stale.stale, true)
  assert.equal(describeWf2Failure(apiError(409, 'INVALID_LIFECYCLE_STATE')).reload, true)
  assert.equal(describeWf2Failure(apiError(409, 'DELEGATION_CLOSED', 'This delegation is already revoked.')).reload, true)
})

test('ordinary refusals do not offer a reload', () => {
  assert.equal(describeWf2Failure(apiError(409, 'DELEGATION_NOT_VALID', 'Overlaps.')).reload, false)
  assert.equal(describeWf2Failure(apiError(400, 'VALIDATION_ERROR')).reload, false)
  assert.equal(describeWf2Failure(apiError(409, 'WORKFLOW_CODE_EXISTS')).reload, false)
})

test('condition values keep inner spaces and parse numbers only for number fields', () => {
  assert.deepEqual(parseValues('IPP BU, Head Office,, ', false), ['IPP BU', 'Head Office'])
  assert.deepEqual(parseValues('100, 2.5, abc', true), [100, 2.5, 'abc'])
  assert.deepEqual(parseValues('100', false), ['100'])
  assert.deepEqual(parseValues('', true), [])
})

test('runtime problems are read strictly and listed from the V2 route', async () => {
  const { readRuntimeException } = await import('../src/features/workflow-manager-v2/wf2Contract.js')
  const { createWf2Service } = await import('../src/features/workflow-manager-v2/wf2Service.js')
  const { createApiClient } = await import('../src/services/api/apiClient.js')
  const { createCsrfStore } = await import('../src/services/api/csrfStore.js')
  const { recordingFetch, success } = await import('./helpers/http.mjs')
  const problem = {
    exceptionId: '4',
    formId: '1',
    formCode: 'PR',
    formName: 'Personnel Requisition',
    instanceId: null,
    eventCode: 'SUBMIT',
    recordKey: { ID: '1' },
    errorCode: 'APPROVERS_UNAVAILABLE',
    message: 'Not every approval level has someone who can act.',
    detail: { issues: [{ code: 'APPROVER_NO_ACCOUNT', message: 'HR manager: no account' }] },
    status: 'OPEN',
    createdAt: '2026-11-26T08:00:00.000Z',
    createdByName: 'Ava',
  }
  assert.equal(readRuntimeException(problem).detail.issues[0].code, 'APPROVER_NO_ACCOUNT')
  assert.throws(() => readRuntimeException({ ...problem, status: 'LOST' }))
  const { fetchImpl, calls } = recordingFetch(() =>
    success([problem], 200, { pagination: { page: 1, limit: 20, total: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false } }),
  )
  const service = createWf2Service({ client: createApiClient({ baseUrl: '/api/v1', fetchImpl, csrfStore: createCsrfStore(), onUnauthorized: () => {} }) })
  const page = await service.listExceptions({ page: 1, pageSize: 20, status: 'OPEN' })
  assert.equal(page.items[0].errorCode, 'APPROVERS_UNAVAILABLE')
  assert.match(calls[0].url, /\/workflow-v2\/exceptions\?page=1&pageSize=20&status=OPEN$/)
})
