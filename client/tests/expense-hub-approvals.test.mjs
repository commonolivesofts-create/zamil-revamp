import test from 'node:test'
import assert from 'node:assert/strict'
import { WAITING_FLAGS } from '../../server/src/modules/expense-hub/approvals/waiting.service.js'
import { ApiError } from '../src/services/api/apiClient.js'
import { createEhApi } from '../src/features/expense-hub/ehClient.js'
import { EH_PATHS } from '../src/features/expense-hub/expenseHubPaths.js'
import { createApprovalsService } from '../src/features/expense-hub/services/approvalsService.js'
import {
  FLAG_LABEL,
  VIEWS,
  approvalFeedback,
  cannotPick,
  decideEach,
  decidesHere,
  isOverdue,
  matchWaiting,
  pathOf,
  viewOf,
} from '../src/features/expense-hub/pages/approvals/approvalsModel.js'

const claim = (over = {}) => ({
  taskId: '11',
  instanceId: '7',
  reportId: 5,
  reportNumber: 'EXP-5',
  claimantName: 'Sara Ali',
  flags: [],
  isAudit: false,
  canAudit: false,
  assignedAt: new Date().toISOString(),
  dueAt: null,
  ...over,
})
const refused = (message) => new ApiError(message, { status: 409, code: 'TASK_CLOSED' })

test('the list is read from the module API', async () => {
  const calls = []
  const api = createEhApi({ get: async (url) => (calls.push(url), { data: { items: [] } }) })
  assert.deepEqual(await createApprovalsService(api).waiting(), { items: [] })
  assert.deepEqual(calls, ['/expense-hub/approvals/waiting'])
})

test('every flag the server sends has a name', () => {
  assert.deepEqual(Object.keys(FLAG_LABEL), WAITING_FLAGS)
})

test('each claim is in exactly one filter, and only a clean one is approved with others', () => {
  const cases = [
    [claim(), 'ready', true],
    [claim({ flags: ['DUPLICATE'] }), 'flagged', true],
    [claim({ flags: ['DUPLICATE', 'INFO_REQUESTED'] }), 'info', false],
    [claim({ flags: ['DUPLICATE'], isAudit: true }), 'audit', false],
  ]
  for (const [row, view, here] of cases) {
    assert.equal(viewOf(row), view)
    assert.deepEqual(
      VIEWS.filter(({ key }) => matchWaiting(row, { view: key })).map(({ key }) => key),
      [view],
    )
    assert.equal(cannotPick(row) === null, view === 'ready', view)
    assert.equal(decidesHere(row), here, view)
  }
  const [, flagged] = cases.map(([row]) => row)
  assert.ok(matchWaiting(flagged, { flag: 'DUPLICATE', age: 'today' }))
  assert.ok(!matchWaiting(flagged, { flag: 'OVER_LIMIT' }))
  assert.ok(!matchWaiting(flagged, { age: 'late' }))
})

test('a claim is overdue only after its due time', () => {
  const now = Date.parse('2026-10-20T10:00:00Z')
  assert.equal(isOverdue(claim(), now), false)
  assert.equal(isOverdue(claim({ dueAt: '2026-10-20T09:00:00Z' }), now), true)
  assert.equal(isOverdue(claim({ dueAt: '2026-10-20T11:00:00Z' }), now), false)
})

test('a claim opens where this person can decide it', () => {
  const all = () => true
  const audit = claim({ isAudit: true, canAudit: true })
  assert.equal(pathOf(claim(), all), '/workflow-manager-v2/requests/7')
  assert.equal(pathOf(audit, all), EH_PATHS.auditReport(5))
  // Another business unit's audit, or no audit page: the request still opens.
  assert.equal(pathOf({ ...audit, canAudit: false }, all), '/workflow-manager-v2/requests/7')
  assert.equal(
    pathOf(audit, (path) => path !== EH_PATHS.auditReport(5)),
    '/workflow-manager-v2/requests/7',
  )
  assert.equal(
    pathOf(claim(), () => false),
    EH_PATHS.report(5),
  )
})

const three = ['EXP-1', 'EXP-2', 'EXP-3'].map((reportNumber) => claim({ reportNumber }))

test('claims are approved one by one; a refusal is named and does not stop the rest', async () => {
  const sent = []
  const outcome = await decideEach(three, async (row) => {
    sent.push(row.reportNumber)
    if (row === three[1]) throw refused('This step was already decided.')
  })
  assert.deepEqual(sent, ['EXP-1', 'EXP-2', 'EXP-3'])
  const feedback = approvalFeedback(outcome)
  assert.equal(feedback.kind, 'warning')
  assert.equal(feedback.message, '2 claims approved. 1 claim could not be approved.')
  assert.deepEqual(feedback.details, ['EXP-2 · Sara Ali: This step was already decided.'])
})

test('a lost connection stops the run and says what was not sent', async () => {
  const sent = []
  const outcome = await decideEach(three, async (row) => {
    sent.push(row.reportNumber)
    if (row === three[1]) throw new ApiError('Timed out.', { code: 'TIMEOUT' })
  })
  assert.deepEqual(sent, ['EXP-1', 'EXP-2'])
  assert.deepEqual(approvalFeedback(outcome).details, [
    'EXP-2 · Sara Ali: no answer, it may have been approved.',
    'EXP-3 · Sara Ali: not sent.',
  ])
  // Nothing was answered yet: the usual message of a lost connection or session is enough.
  const lost = new ApiError('Please sign in.', { status: 401, code: 'UNAUTHENTICATED' })
  await assert.rejects(
    decideEach(three, async () => {
      throw lost
    }),
    (error) => error === lost,
  )
})

test('when everything worked the answer is one line', async () => {
  const done = (rows) => decideEach(rows, async () => {}).then(approvalFeedback)
  assert.equal(await done(three), '3 claims approved.')
  assert.equal(await done(three.slice(0, 1)), 'EXP-1 approved.')
  const none = approvalFeedback({ results: [{ row: three[0], error: refused('No.') }], left: [] })
  assert.deepEqual([none.kind, none.title], ['error', 'Nothing was approved'])
})
