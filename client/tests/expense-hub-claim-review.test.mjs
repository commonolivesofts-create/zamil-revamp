import assert from 'node:assert/strict'
import test from 'node:test'
import { flaggedLines } from '../src/features/expense-hub/reportModel.js'
import { createRequestActions } from '../src/features/expense-hub/services/requestActions.js'

test('an approver is pointed to expenses with a warning or without a needed receipt', () => {
  const line = (over) => ({ violations: [], receiptRequired: true, receiptAttached: true, ...over })
  const warned = line({ violations: [{ ruleCode: 'LIMIT', level: 'WARN' }] })
  const noReceipt = line({ receiptAttached: false })
  const notNeeded = line({ receiptRequired: false, receiptAttached: false })
  assert.deepEqual(flaggedLines([line(), warned, noReceipt, notNeeded]), [warned, noReceipt])
})

test('the claimant answers the open question once, with the version they saw', async () => {
  const calls = []
  const actions = createRequestActions({ answerInfo: async (...args) => calls.push(args) })
  await actions.answer({ rfiId: '9', rowVersion: 2 }, 'Attached now')
  assert.deepEqual(calls, [['9', { answer: 'Attached now', rowVersion: 2 }]])
})
