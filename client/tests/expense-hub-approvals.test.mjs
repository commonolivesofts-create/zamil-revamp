import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { AUDIT_RULE_CODES } from '../../server/src/modules/expense-hub/shared/index.js'
import { ApiError } from '../src/services/api/apiClient.js'
import { createEhApi } from '../src/features/expense-hub/ehClient.js'
import { createApprovalsService } from '../src/features/expense-hub/services/approvalsService.js'
import { createAuditService } from '../src/features/expense-hub/services/auditService.js'
import {
  FLAG_LABEL,
  REASON_LABEL,
  ageOf,
  matchAudit,
  matchInbox,
  noBulkReason,
  runEach,
  waitingSince,
} from '../src/features/expense-hub/pages/approvals/queueModel.js'
import {
  checkAdjustment,
  draftOf,
  isChanged,
  receiptCount,
} from '../src/features/expense-hub/pages/audit/auditModel.js'

const serverFile = (path) =>
  readFile(new URL(`../../server/src/modules/expense-hub/${path}`, import.meta.url), 'utf8')
const NOW = '2026-10-23T07:00:00Z'

/** A fake apiClient that records what would be sent. */
const recorder = (answer = {}) => {
  const calls = []
  const client = {
    get: async (url, options) => (calls.push(['GET', url, options]), { data: answer }),
    post: async (url, body, options) => (
      calls.push(['POST', url, body, options]),
      { data: answer }
    ),
  }
  return { calls, api: createEhApi(client) }
}

test('every flag and audit reason the server sends has a name', async () => {
  const source = await serverFile('approvals/approvals.service.js')
  const sent = source.match(/const order = \[([^\]]+)\]/)?.[1].match(/[A-Z_]+/g)
  assert.ok(sent?.length > 3, 'the flags of the inbox are found in the server')
  for (const flag of sent) assert.ok(FLAG_LABEL[flag], flag)
  assert.deepEqual(Object.keys(REASON_LABEL).sort(), [...AUDIT_RULE_CODES].sort())
})

test('waiting time is counted in whole days', () => {
  assert.equal(ageOf('2026-10-22T08:00:00Z', NOW), 'today')
  assert.equal(ageOf('2026-10-22T07:00:00Z', NOW), 'recent')
  assert.equal(ageOf('2026-10-20T07:00:00Z', NOW), 'late')
  assert.doesNotMatch(waitingSince('2026-10-20T07:00:00Z', NOW), /ago/)
})

test('only unflagged approvals can be approved together', () => {
  assert.equal(noBulkReason({ kind: 'APPROVAL', flags: [] }), null)
  assert.match(noBulkReason({ kind: 'APPROVAL', flags: ['DUPLICATE'] }), /one by one/)
  assert.match(noBulkReason({ kind: 'AUDIT', flags: [] }), /one by one/)
})

test('the inbox and the audit queue filter on kind, flags, reasons, receipts and age', () => {
  const row = { kind: 'APPROVAL', flags: ['OVER_LIMIT'], pendingSince: new Date().toISOString() }
  assert.ok(matchInbox(row, {}))
  assert.ok(matchInbox(row, { kind: 'APPROVAL', flagged: 'yes', flag: 'OVER_LIMIT', age: 'today' }))
  for (const query of [
    { kind: 'AUDIT' },
    { flagged: 'no' },
    { flag: 'DUPLICATE' },
    { age: 'late' },
  ])
    assert.ok(!matchInbox(row, query), JSON.stringify(query))

  const audit = { ...row, reasons: ['TOTAL_GT'], receipts: 2, receiptsVerified: 1 }
  assert.ok(matchAudit(audit, { reason: 'TOTAL_GT', receipts: 'open' }))
  assert.ok(!matchAudit(audit, { receipts: 'done' }))
  assert.ok(!matchAudit(audit, { reason: 'DUPLICATE' }))
  assert.ok(matchAudit({ ...audit, receiptsVerified: 2 }, { receipts: 'done' }))
})

test('approving several goes one by one and a refusal does not stop the rest', async () => {
  const order = []
  const refused = new ApiError('Already decided.', { status: 409, code: 'INVALID_STATE' })
  const results = await runEach(
    [1, 2, 3],
    async (row) => {
      order.push(`start ${row}`)
      await Promise.resolve()
      order.push(`end ${row}`)
      if (row === 2) throw refused
      return `ok ${row}`
    },
    (at) => order.push(`progress ${at}`),
  )
  assert.deepEqual(order.slice(0, 4), ['progress 1', 'start 1', 'end 1', 'progress 2'])
  assert.deepEqual(
    results.map(({ row, value, error }) => [row, value, error?.message]),
    [
      [1, 'ok 1', undefined],
      [2, undefined, 'Already decided.'],
      [3, 'ok 3', undefined],
    ],
  )
})

test('no answer or a lost session stops the run: the next rows are not sent blindly', async () => {
  for (const error of [
    new ApiError('Please sign in.', { status: 401, code: 'UNAUTHENTICATED' }),
    new ApiError('Timed out.', { code: 'TIMEOUT' }),
    new TypeError('connection lost'),
  ]) {
    const sent = []
    await assert.rejects(
      runEach([1, 2, 3], async (row) => {
        sent.push(row)
        if (row === 2) throw error
      }),
      (thrown) => thrown === error,
    )
    assert.deepEqual(sent, [1, 2])
  }
})

test('an approved amount is checked like the server checks it', () => {
  const line = { amountSar: '520.00', approvedAmountSar: '520.00', adjustmentReason: null }
  assert.deepEqual(checkAdjustment(line, { amount: ' 400.5 ', reason: ' Hotel limit ' }).body, {
    approvedAmount: '400.50',
    reason: 'Hotel limit',
  })
  assert.equal(checkAdjustment(line, { amount: '520', reason: 'x' }).body.approvedAmount, '520.00')
  assert.equal(checkAdjustment(line, { amount: '0', reason: 'x' }).body.approvedAmount, '0.00')
  const over = checkAdjustment(line, { amount: '520.01', reason: 'x' })
  assert.match(over.errors.amount, /Not more than the claimed SAR 520\.00/)
  assert.equal(over.body, null)
  for (const amount of ['', 'abc', '-1', '1.234'])
    assert.ok(checkAdjustment(line, { amount, reason: 'x' }).errors.amount, amount)
  assert.ok(checkAdjustment(line, { amount: '1', reason: '  ' }).errors.reason)
  assert.ok(checkAdjustment(line, { amount: '1', reason: 'x'.repeat(501) }).errors.reason)
})

test('typed changes count until they equal what is saved', () => {
  const line = { approvedAmountSar: '100.00', adjustmentReason: 'Limit' }
  assert.equal(isChanged(line, undefined), false)
  assert.equal(isChanged(line, draftOf(line)), false)
  assert.equal(isChanged(line, { amount: '90.00', reason: 'Limit' }), true)
  assert.equal(isChanged(line, { amount: '100.00', reason: 'Other' }), true)
})

test('receipts to verify leave out expenses without one', () => {
  const lines = [{ receipt: { verified: true } }, { receipt: { verified: false } }, {}]
  assert.deepEqual(receiptCount(lines), { total: 2, done: 1 })
})

test('decisions and audit actions are sent to the server routes', async () => {
  const { calls, api } = recorder({ items: [] })
  const approvals = createApprovalsService(api)
  const audit = createAuditService(api)
  await approvals.inbox()
  await approvals.approve(4)
  await approvals.approve(4, 'Fine')
  await approvals.reject(4, 'No names')
  await approvals.requestInfo(4, 'Who?')
  await audit.queue()
  await audit.verifyReceipt(9, 3)
  await audit.adjustLine(9, 5, { approvedAmount: '1.00', reason: 'Limit', extra: true })
  await audit.release(9)
  await audit.reject(9, 'No')
  assert.deepEqual(
    calls.map(([method, url, body]) => (method === 'GET' ? [method, url] : [method, url, body])),
    [
      ['GET', '/expense-hub/approvals/inbox'],
      ['POST', '/expense-hub/approvals/4/approve', {}],
      ['POST', '/expense-hub/approvals/4/approve', { comment: 'Fine' }],
      ['POST', '/expense-hub/approvals/4/reject', { comment: 'No names' }],
      ['POST', '/expense-hub/approvals/4/request-info', { comment: 'Who?' }],
      ['GET', '/expense-hub/audit/queue'],
      ['POST', '/expense-hub/audit/9/receipts/3/verify', {}],
      ['POST', '/expense-hub/audit/9/lines/5/adjust', { approvedAmount: '1.00', reason: 'Limit' }],
      ['POST', '/expense-hub/audit/9/release', {}],
      ['POST', '/expense-hub/audit/9/reject', { comment: 'No' }],
    ],
  )
  assert.throws(() => approvals.approve('4/../5'), TypeError)
  assert.throws(() => audit.release(undefined), TypeError)

  const routes =
    (await serverFile('approvals/approvals.routes.js')) +
    (await serverFile('audit/audit.routes.js'))
  for (const path of [
    '/approvals/inbox',
    '/approvals/:stepId/approve',
    '/approvals/:stepId/reject',
    '/approvals/:stepId/request-info',
    '/audit/queue',
    '/audit/:reportId/receipts/:receiptId/verify',
    '/audit/:reportId/lines/:expenseId/adjust',
    '/audit/:reportId/release',
    '/audit/:reportId/reject',
  ])
    assert.ok(routes.includes(`'${path}'`), path)
})
