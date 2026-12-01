// Workflow Manager V2 — E5 e-mails and recovery: outbox and sweep readers, and the recovery
// requests (list, summary, send waiting, retry, cancel, run reminders, close a problem).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApiClient } from '../src/services/api/apiClient.js'
import { createCsrfStore } from '../src/services/api/csrfStore.js'
import { readOutboxItem, readRuntimeException, readSlaRun } from '../src/features/workflow-manager-v2/wf2Contract.js'
import { createWf2Service } from '../src/features/workflow-manager-v2/wf2Service.js'
import { SESSION_TOKEN, recordingFetch, success } from './helpers/http.mjs'

const email = (overrides = {}) => ({
  outboxId: '3',
  instanceId: '7',
  eventCode: 'TASK_ASSIGNED',
  to: ['a@example.com'],
  subject: 'PR 1 waits for you',
  status: 'FAILED',
  attempts: 1,
  lastError: 'DELIVERY_FAILED',
  createdAt: '2026-11-26T08:00:00.000Z',
  lastAttemptAt: '2026-11-26T08:00:01.000Z',
  sentAt: null,
  rowVersion: 3,
  formName: 'Personnel Requisition',
  reference: '1',
  ...overrides,
})

test('outbox, sweep and problem readers', () => {
  assert.equal(readOutboxItem(email()).lastError, 'DELIVERY_FAILED')
  assert.throws(() => readOutboxItem(email({ status: 'LOST' })))
  const run = readSlaRun({ checked: 2, reminders: 1, escalations: 1, waitingForInformation: 0, problems: 0, emailsSent: 2, emailsFailed: 0 })
  assert.equal(run.escalations, 1)
  assert.throws(() => readSlaRun({ checked: -1 }))
  const problem = readRuntimeException({
    exceptionId: '4', formId: '1', formCode: 'PR', formName: 'PR', instanceId: null, eventCode: 'SUBMIT', recordKey: null,
    errorCode: 'NO_ROUTE', message: 'x', detail: null, status: 'RESOLVED', createdAt: null, createdByName: null,
    resolvedByName: 'Ava', resolutionNote: 'Fixed', resolvedAt: '2026-11-26T09:00:00.000Z', rowVersion: 2,
  })
  assert.equal(problem.resolutionNote, 'Fixed')
  assert.equal(problem.rowVersion, 2)
})

test('recovery requests go to the V2 routes with the row versions', async () => {
  const page = { pagination: { page: 1, limit: 20, total: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false } }
  const { fetchImpl, calls } = recordingFetch((url) =>
    url.includes('/outbox/summary')
      ? success({ FAILED: 2, SENT: 5 })
      : url.includes('/send-pending')
        ? success({ sent: 1, failed: 0 })
        : url.includes('/run-sla')
          ? success({ checked: 1, reminders: 1, escalations: 0, waitingForInformation: 0, problems: 0, emailsSent: 1, emailsFailed: 0 })
          : url.includes('/close')
            ? success({ exceptionId: '4', status: 'DISMISSED' })
            : url.includes('/retry') || url.includes('/cancel')
              ? success(email({ status: 'SENT' }))
              : success([email()], 200, page),
  )
  const csrfStore = createCsrfStore()
  csrfStore.setSessionToken(SESSION_TOKEN)
  const service = createWf2Service({ client: createApiClient({ baseUrl: '/api/v1', fetchImpl, csrfStore, onUnauthorized: () => {} }) })
  assert.equal((await service.listOutbox({ page: 1, pageSize: 20, status: 'FAILED' })).items.length, 1)
  assert.match(calls[0].url, /\/workflow-v2\/outbox\?page=1&pageSize=20&status=FAILED$/)
  assert.deepEqual(await service.outboxSummary(), { FAILED: 2, SENT: 5 })
  assert.deepEqual(await service.sendPendingEmails(), { sent: 1, failed: 0 })
  assert.equal((await service.retryEmail('3')).status, 'SENT')
  assert.match(calls[3].url, /\/outbox\/3\/retry$/)
  await service.cancelEmail('3', 3)
  assert.deepEqual(JSON.parse(calls[4].init.body), { rowVersion: 3 })
  assert.equal((await service.runSla()).reminders, 1)
  assert.match(calls[5].url, /\/recovery\/run-sla$/)
  assert.deepEqual(await service.closeException('4', { status: 'DISMISSED', note: 'Test', rowVersion: 1 }), { exceptionId: '4', status: 'DISMISSED' })
  assert.deepEqual(JSON.parse(calls[6].init.body), { status: 'DISMISSED', note: 'Test', rowVersion: 1 })
  assert.equal(calls[6].init.headers.get('X-CSRF-Token'), SESSION_TOKEN)
})
