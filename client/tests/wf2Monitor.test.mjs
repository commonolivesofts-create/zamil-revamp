// Workflow Manager V2 — E6: monitoring and export readers (only safe file names), cancel flags,
// history sentences for corrections, cancellations, reminders and escalation, and the requests.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApiClient } from '../src/services/api/apiClient.js'
import { createCsrfStore } from '../src/services/api/csrfStore.js'
import { readExport, readMonitorSummary, readMonitoredRequest } from '../src/features/workflow-manager-v2/wf2Contract.js'
import { describeAction } from '../src/features/workflow-manager-v2/wf2RuntimeModel.js'
import { createWf2Service } from '../src/features/workflow-manager-v2/wf2Service.js'
import { SESSION_TOKEN, recordingFetch, success } from './helpers/http.mjs'

const monitored = {
  instanceId: '7', formName: 'PR', formCode: 'PR', cycleNo: 1, status: 'IN_PROCESS', reference: '1', currentLevel: 'HR',
  requesterName: 'Zaid', requesterNumber: '2172', submittedAt: '2026-11-26T08:00:00.000Z', completedAt: null,
  waitingFor: 'Manager', nextDueAt: '2026-11-27T08:00:00.000Z', overdue: true, waitingForInformation: false,
}

test('monitoring readers', () => {
  const r = readMonitoredRequest(monitored)
  assert.equal(r.waitingFor, 'Manager')
  assert.equal(r.overdue, true)
  const s = readMonitorSummary({ byStatus: { IN_PROCESS: 2 }, openTasks: 2, overdueTasks: 1, openQuestions: 0, failedEmails: 0, openProblems: 1, forms: [{ formId: '1', formName: 'PR', running: 2, total: 3 }] })
  assert.equal(s.forms[0].running, 2)
  assert.equal(readExport({ filename: 'workflow-requests-202611260810.csv', rows: 1, truncated: false, csv: 'x' }).rows, 1)
  assert.throws(() => readExport({ filename: '../evil.exe', rows: 1, truncated: false, csv: 'x' }))
})

test('history sentences for corrections, cancellations, reminders and escalation', () => {
  assert.equal(describeAction({ actionCode: 'REQUEST_CANCELLED', actorName: 'Zaid' }), 'Request cancelled by Zaid')
  assert.equal(describeAction({ actionCode: 'REQUEST_CANCELLED', actorName: 'Ava', detail: { byAdministrator: true } }), 'Request cancelled by Ava (administrator)')
  assert.equal(describeAction({ actionCode: 'RESUBMITTED_AFTER_CORRECTION', actorName: 'Zaid', detail: { level: 'HR' } }), 'Corrected and submitted again by Zaid — continues at HR')
  assert.equal(describeAction({ actionCode: 'TASK_REMINDED', toName: 'Manager' }), 'Reminder sent to Manager')
  assert.equal(describeAction({ actionCode: 'TASK_ESCALATED', detail: { to: ['Supervisor'] } }), 'Escalated to Supervisor')
  assert.equal(describeAction({ actionCode: 'STATUS_APPLIED', detail: { status: 'CANCELLED' } }), 'The form was set to cancelled')
})

test('monitoring, export and cancel requests', async () => {
  const page = { pagination: { page: 1, limit: 20, total: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false } }
  const request = {
    instanceId: '7', formName: 'PR', formCode: 'PR', cycleNo: 1, eventCode: 'SUBMIT', status: 'CANCELLED', reference: '1', recordLink: null,
    requesterName: 'Zaid', requesterNumber: '2172', submittedAt: null, submittedByName: null, completedAt: null, fields: [], route: null,
    originalHierarchy: [], stages: [{ stageId: '3', stageNo: 1, iterationNo: 2, levelName: 'HR', mode: 'ANY', status: 'CANCELLED', activatedAt: null, completedAt: null }],
    tasks: [], actions: [], myTask: null, canCancel: false, rowVersion: 4,
  }
  const { fetchImpl, calls } = recordingFetch((url) =>
    url.includes('/monitor/requests')
      ? success([monitored], 200, page)
      : url.includes('/monitor/export')
        ? success({ filename: 'workflow-requests-202611260810.csv', rows: 1, truncated: false, csv: 'x' })
        : success(request),
  )
  const csrfStore = createCsrfStore()
  csrfStore.setSessionToken(SESSION_TOKEN)
  const service = createWf2Service({ client: createApiClient({ baseUrl: '/api/v1', fetchImpl, csrfStore, onUnauthorized: () => {} }) })
  await service.monitorRequests({ page: 1, pageSize: 20, status: 'IN_PROCESS', overdue: true, search: '2172' })
  assert.match(calls[0].url, /\/monitor\/requests\?page=1&pageSize=20&status=IN_PROCESS&overdue=true&search=2172$/)
  await service.exportRequests({ overdue: false, formId: '1' })
  assert.match(calls[1].url, /\/monitor\/export\?formId=1$/)
  const cancelled = await service.cancelRequest('7', { comment: 'No longer needed', rowVersion: 3 })
  assert.equal(cancelled.stages[0].iterationNo, 2)
  assert.deepEqual(JSON.parse(calls[2].init.body), { comment: 'No longer needed', rowVersion: 3 })
  assert.equal(calls[2].init.headers.get('X-CSRF-Token'), SESSION_TOKEN)
})
