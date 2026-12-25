import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { AUDIT_RULE_CODES } from '../../server/src/modules/expense-hub/shared/index.js'
import { ApiError } from '../src/services/api/apiClient.js'
import { createEhApi } from '../src/features/expense-hub/ehClient.js'
import { createAuditService } from '../src/features/expense-hub/services/auditService.js'
import { createRequestActions } from '../src/features/expense-hub/services/requestActions.js'
import { roundSummary, sentBack, stillToDecide } from '../src/features/expense-hub/reportModel.js'
import { createWf2Service } from '../src/features/workflow-manager-v2/wf2Service.js'
import {
  HOLDERS,
  REASON_LABEL,
  ageOf,
  matchAudit,
  runEach,
  waitingSince,
} from '../src/features/expense-hub/pages/queue/queueModel.js'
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

test('every audit reason the server sends has a name', () => {
  assert.deepEqual(Object.keys(REASON_LABEL).sort(), [...AUDIT_RULE_CODES].sort())
})

test('waiting time is counted in whole days', () => {
  assert.equal(ageOf('2026-10-22T08:00:00Z', NOW), 'today')
  assert.equal(ageOf('2026-10-22T07:00:00Z', NOW), 'recent')
  assert.equal(ageOf('2026-10-20T07:00:00Z', NOW), 'late')
  assert.doesNotMatch(waitingSince('2026-10-20T07:00:00Z', NOW), /ago/)
})

test('the audit queue filters on holder, reasons, receipts and age', () => {
  const audit = {
    mine: true,
    reasons: ['TOTAL_GT'],
    receipts: 2,
    receiptsVerified: 1,
    pendingSince: new Date().toISOString(),
  }
  const [me, others] = HOLDERS.map(({ value }) => value)
  assert.ok(matchAudit(audit, {}))
  assert.ok(matchAudit(audit, { holder: me, reason: 'TOTAL_GT', receipts: 'todo', age: 'today' }))
  for (const query of [
    { holder: others },
    { receipts: 'done' },
    { reason: 'DUPLICATE' },
    { age: 'late' },
  ])
    assert.ok(!matchAudit(audit, query), JSON.stringify(query))
  assert.ok(matchAudit({ ...audit, mine: false }, { holder: others }))
  assert.ok(matchAudit({ ...audit, receiptsVerified: 2 }, { receipts: 'done' }))
})

test('sending several goes one by one and a refusal does not stop the rest', async () => {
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

test('audit changes are sent to the server routes; the decision is not one of them', async () => {
  const { calls, api } = recorder({ items: [] })
  const audit = createAuditService(api)
  await audit.queue()
  await audit.verifyReceipt(9, 3)
  await audit.adjustLine(9, 5, { approvedAmount: '1.00', reason: 'Limit', extra: true })
  assert.deepEqual(
    calls.map(([method, url, body]) => (method === 'GET' ? [method, url] : [method, url, body])),
    [
      ['GET', '/expense-hub/audit/queue'],
      ['POST', '/expense-hub/audit/9/receipts/3/verify', {}],
      ['POST', '/expense-hub/audit/9/lines/5/adjust', { approvedAmount: '1.00', reason: 'Limit' }],
    ],
  )
  assert.throws(() => audit.verifyReceipt('9/../5', 3), TypeError)
  assert.deepEqual(Object.keys(audit), ['queue', 'verifyReceipt', 'adjustLine'])

  const routes = await serverFile('audit/audit.routes.js')
  for (const path of [
    '/audit/queue',
    '/audit/:reportId/receipts/:receiptId/verify',
    '/audit/:reportId/lines/:expenseId/adjust',
  ])
    assert.ok(routes.includes(`'${path}'`), path)
})

/* ---- deciding and withdrawing: Workflow Manager V2's own calls ---- */

const task = { taskId: '41', rowVersion: 3, instanceId: '7', levelName: 'Accountant', isLast: true }

test('release, reject and withdraw go to the workflow with the version that was shown', async () => {
  const sent = []
  const actions = createRequestActions({
    decide: async (...args) => sent.push(['decide', ...args]),
    cancelRequest: async (...args) => sent.push(['cancel', ...args]),
  })
  await actions.decide(task, 'APPROVE', ' ')
  await actions.decide(task, 'REJECT', 'No receipt ')
  await actions.withdraw({ instanceId: '7', status: 'IN_PROCESS', rowVersion: 5 }, 'Wrong month')
  assert.deepEqual(sent, [
    ['decide', '41', { action: 'APPROVE', comment: null, rowVersion: 3 }],
    ['decide', '41', { action: 'REJECT', comment: 'No receipt', rowVersion: 3 }],
    ['cancel', '7', { comment: 'Wrong month', rowVersion: 5 }],
  ])
})

test('the real workflow service sends them to its decision and cancel addresses', async () => {
  const urls = []
  const client = {
    post: async (url, body) => {
      urls.push([url, body])
      throw new ApiError('Stop here.', { status: 409, code: 'OTHER' })
    },
  }
  const actions = createRequestActions(createWf2Service({ client }))
  await assert.rejects(actions.decide(task, 'APPROVE', ''), /Stop here/)
  await assert.rejects(actions.withdraw({ instanceId: '7', rowVersion: 5 }, 'Why'), /Stop here/)
  assert.deepEqual(urls, [
    ['/workflow-v2/tasks/41/decision', { action: 'APPROVE', comment: null, rowVersion: 3 }],
    ['/workflow-v2/requests/7/cancel', { comment: 'Why', rowVersion: 5 }],
  ])
})

test('a refused decision is explained in plain words and keeps its code', async () => {
  const refusing = (error) =>
    createRequestActions({ decide: () => Promise.reject(error) }).decide(task, 'APPROVE')
  for (const [code, words, status] of [
    ['STALE_RECORD', /changed after you opened it/, 409],
    ['TASK_CLOSED', /already decided/, 409],
    ['REQUEST_CLOSED', /no longer in approval/, 409],
    ['NOT_YOUR_TASK', /not waiting for you/, 403],
    ['WAITING_FOR_INFORMATION', /once it is answered/, 409],
    ['OWN_REQUEST', /your own report/, 409],
  ])
    await assert.rejects(refusing(new ApiError('raw', { code, status })), (error) => {
      assert.match(error.message, words)
      assert.deepEqual([error.code, error.status], [code, status])
      return true
    })
  const other = new ApiError('A comment is required.', { code: 'COMMENT_REQUIRED', status: 409 })
  await assert.rejects(refusing(other), (error) => error === other)
})

/* ---- approval rounds of a report ---- */

const decided = (levelName, outcome, name, comment = null) => ({
  levelName,
  status: outcome,
  approvers: [name],
  decisions: [{ name, outcome, at: NOW, comment }],
})
const report = (...cycles) => ({ workflow: { live: true, cycles } })

test('who sent a report back and why comes from the newest round only', () => {
  const rejected = {
    status: 'REJECTED',
    stages: [
      decided('Line manager', 'APPROVED', 'Amal'),
      decided('Finance Manager', 'REJECTED', 'Omar', 'Hotel bill is missing'),
      { levelName: 'Accountant', status: 'CANCELLED', approvers: ['Sara'], decisions: [] },
    ],
  }
  const back = sentBack(report(rejected))
  assert.deepEqual(
    [back.outcome, back.name, back.levelName, back.comment],
    ['REJECTED', 'Omar', 'Finance Manager', 'Hotel bill is missing'],
  )
  assert.equal(sentBack(report({ status: 'IN_PROCESS', stages: [] }, rejected)), null)
  assert.equal(sentBack(report({ status: 'WITHDRAWN', stages: [] })), null)
  assert.equal(sentBack(report()), null)
})

test('a round is summed up by its steps, and by its end once it is over', () => {
  const round = {
    status: 'IN_PROCESS',
    stages: [
      decided('Line manager', 'APPROVED', 'Amal'),
      { status: 'SKIPPED' },
      { status: 'ACTIVE' },
      { status: 'PENDING' },
    ],
  }
  assert.equal(roundSummary(round, {}), '1 of 3 approved')
  assert.equal(roundSummary({ ...round, status: 'REJECTED' }, { REJECTED: 'Rejected' }), 'Rejected')
  assert.deepEqual(stillToDecide({ approvers: ['Amal', 'Omar'], decisions: [{ name: 'Amal' }] }), [
    'Omar',
  ])
})
