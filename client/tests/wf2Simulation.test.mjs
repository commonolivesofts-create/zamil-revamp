// Workflow Manager V2 — M6 simulation: the result reader (delegations, actions, timings, emails)
// and the read-only simulate request. Mocked transport only.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApiClient } from '../src/services/api/apiClient.js'
import { createCsrfStore } from '../src/services/api/csrfStore.js'
import { readSimulationResult } from '../src/features/workflow-manager-v2/wf2Contract.js'
import { createWf2Service } from '../src/features/workflow-manager-v2/wf2Service.js'
import { SESSION_TOKEN, recordingFetch, success } from './helpers/http.mjs'

const person = (employeeNumber, fullName, extra = {}) => ({
  employeeNumber,
  fullName,
  email: null,
  jobTitle: null,
  department: null,
  userId: '12',
  canAct: true,
  ...extra,
})

const simulation = (overrides = {}) => ({
  source: 'RECORD',
  record: { found: true, issues: [] },
  values: { requester: '2172' },
  route: { id: 'main', name: 'Main' },
  at: '2026-11-26T08:00:00.000Z',
  issues: [],
  levels: [
    {
      levelId: 'l1',
      levelName: 'Direct supervisor',
      mode: 'ANY',
      quorum: null,
      skipped: false,
      approvers: [
        person('1653', 'MAHMOOD, MOHAMMAD', {
          delegation: { holderUserId: '42', holderName: 'AlSulaim, Bader', chain: [{ delegationId: '5', fromName: 'MAHMOOD, MOHAMMAD', toName: 'AlSulaim, Bader' }], allowedActions: ['APPROVE', 'REJECT'] },
        }),
      ],
      fyi: [],
      issues: [],
      actions: ['APPROVE', 'REJECT', 'RFI'],
      commentRequired: ['REJECT'],
      sla: { dueHours: 48, reminderEveryHours: 24, escalateAfterHours: null, dueAt: '2026-11-28 08:00 UTC', firstReminderAt: '2026-11-27 08:00 UTC', escalationAt: null, escalateTo: [] },
    },
  ],
  emails: [
    {
      event: 'TASK_ASSIGNED',
      templateCode: 'TASK_STD',
      versionNo: 1,
      subject: 'Personnel Requisition 105637',
      text: 'Dear AlSulaim, Bader',
      html: '<p>Dear AlSulaim, Bader</p>',
      recipients: { to: [{ label: 'Current approvers of the task', people: ['AlSulaim, Bader'], decidedLater: false }], cc: [], bcc: [] },
    },
    { event: 'APPROVED', templateCode: 'MISSING', problem: 'The template has no published version.' },
  ],
  ...overrides,
})

test('the simulation reader keeps delegations, actions, timings and emails', () => {
  const result = readSimulationResult(simulation())
  const approver = result.levels[0].approvers[0]
  assert.equal(approver.delegation.holderName, 'AlSulaim, Bader')
  assert.deepEqual(approver.delegation.allowedActions, ['APPROVE', 'REJECT'])
  assert.deepEqual(result.levels[0].actions, ['APPROVE', 'REJECT', 'RFI'])
  assert.equal(result.levels[0].sla.dueAt, '2026-11-28 08:00 UTC')
  assert.equal(result.emails[0].recipients.to[0].people[0], 'AlSulaim, Bader')
  assert.equal(result.emails[1].problem, 'The template has no published version.')
  assert.deepEqual(result.emails[1].recipients.to, [])
  assert.throws(() => readSimulationResult(simulation({ emails: undefined })))
  assert.throws(() => readSimulationResult(simulation({ emails: [{ event: 'PARTY', templateCode: 'X' }] })))
})

test('simulate posts the body (with the moment) to the read-only route', async () => {
  const { fetchImpl, calls } = recordingFetch(() => success(simulation()))
  const csrfStore = createCsrfStore()
  csrfStore.setSessionToken(SESSION_TOKEN)
  const service = createWf2Service({ client: createApiClient({ baseUrl: '/api/v1', fetchImpl, csrfStore, onUnauthorized: () => {} }) })
  const result = await service.simulateWorkflowVersion('3', '8', { formId: '501', key: { ID: '105637' }, at: '2026-11-26T08:00:00.000Z' })
  assert.equal(result.route.id, 'main')
  assert.match(calls[0].url, /\/workflow-v2\/workflows\/3\/versions\/8\/simulate$/)
  assert.deepEqual(JSON.parse(calls[0].init.body), { formId: '501', key: { ID: '105637' }, at: '2026-11-26T08:00:00.000Z' })
  assert.equal(calls[0].init.headers.get('X-CSRF-Token'), SESSION_TOKEN)
})
