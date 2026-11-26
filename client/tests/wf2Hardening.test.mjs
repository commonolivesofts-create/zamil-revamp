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
