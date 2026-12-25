// Workflow Manager V2 — E2 approvals portal: request and worklist readers (only relative record
// links survive), history sentences, the client-side decision check, and the portal's requests.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApiClient } from '../src/services/api/apiClient.js'
import { createCsrfStore } from '../src/services/api/csrfStore.js'
import { readRequest, readWorklistItem } from '../src/features/workflow-manager-v2/wf2Contract.js'
import {
  commentHint,
  decisionProblem,
  describeAction,
} from '../src/features/workflow-manager-v2/wf2RuntimeModel.js'
import { createWf2Service } from '../src/features/workflow-manager-v2/wf2Service.js'
import { SESSION_TOKEN, recordingFetch, success } from './helpers/http.mjs'

const request = (overrides = {}) => ({
  instanceId: '7',
  formId: '1',
  formCode: 'PR',
  formName: 'Personnel Requisition',
  cycleNo: 1,
  eventCode: 'SUBMIT',
  status: 'IN_PROCESS',
  reference: '105637',
  recordLink: '/hr/requisitions/105637',
  requesterName: 'Zaid',
  requesterNumber: '2172',
  submittedAt: '2026-11-26T08:00:00.000Z',
  submittedByName: 'Zaid',
  completedAt: null,
  fields: [{ key: 'requester', label: 'Requester', value: 2172 }],
  route: { id: 'main', name: 'Main' },
  originalHierarchy: [
    {
      levelId: 'l1',
      levelName: 'Direct supervisor',
      skipped: false,
      approvers: [{ employeeNumber: '1653', fullName: 'Manager', userId: '21' }],
      fyi: [],
    },
  ],
  stages: [
    {
      stageId: '3',
      stageNo: 1,
      levelName: 'Direct supervisor',
      mode: 'ANY',
      status: 'ACTIVE',
      activatedAt: '2026-11-26T08:00:00.000Z',
      completedAt: null,
    },
  ],
  tasks: [
    {
      taskId: '4',
      stageId: '3',
      holderName: 'Manager',
      originalName: 'Manager',
      originalNumber: '1653',
      status: 'OPEN',
      outcome: null,
      assignedAt: '2026-11-26T08:00:00.000Z',
      dueAt: null,
      completedAt: null,
    },
  ],
  actions: [
    {
      actionId: '9',
      actionCode: 'SUBMITTED',
      actorName: 'Zaid',
      toName: null,
      comment: null,
      detail: { cycleNo: 1 },
      actedAt: '2026-11-26T08:00:00.000Z',
    },
  ],
  myTask: {
    taskId: '4',
    rowVersion: 1,
    levelName: 'Direct supervisor',
    decisions: ['APPROVE', 'REJECT'],
    commentRequired: ['REJECT'],
    waitingForInformation: false,
  },
  ...overrides,
})

test('request reader keeps the decision panel and only relative record links', () => {
  const r = readRequest(request())
  assert.deepEqual(r.myTask.decisions, ['APPROVE', 'REJECT'])
  assert.equal(r.fields[0].value, '2172')
  assert.equal(r.recordLink, '/hr/requisitions/105637')
  assert.equal(readRequest(request({ recordLink: 'https://evil.example/x' })).recordLink, null)
  assert.equal(readRequest(request({ recordLink: '//evil.example/x' })).recordLink, null)
  assert.equal(readRequest(request({ myTask: null })).myTask, null)
  assert.throws(() =>
    readRequest(request({ myTask: { ...request().myTask, decisions: ['DELETE'] } })),
  )
  assert.throws(() => readRequest(request({ status: 'LOST' })))
})

test('worklist items and history sentences read like business text', () => {
  const item = readWorklistItem({
    instanceId: '7',
    formName: 'PR',
    formCode: 'PR',
    cycleNo: 1,
    status: 'IN_PROCESS',
    reference: '1',
    currentLevel: 'HR',
    requesterName: 'Zaid',
    submittedAt: null,
    completedAt: null,
    taskId: '4',
    assignedAt: null,
    dueAt: null,
  })
  assert.equal(item.taskId, '4')
  assert.equal(
    describeAction({ actionCode: 'APPROVED', actorName: 'Manager' }),
    'Approved by Manager',
  )
  assert.equal(
    describeAction({ actionCode: 'TASK_ASSIGNED', toName: 'Supervisor' }),
    'Assigned to Supervisor',
  )
  assert.equal(
    describeAction({ actionCode: 'STATUS_APPLIED', detail: { status: 'APPROVED' } }),
    'The form was set to approved',
  )
  assert.equal(
    describeAction({ actionCode: 'STAGE_SKIPPED', detail: { level: 'HR' } }),
    'Level skipped: same approver as the level before — HR',
  )
  assert.equal(
    describeAction({
      actionCode: 'STAGE_SKIPPED',
      detail: { level: 'HR', reason: 'NO_SUPERVISOR' },
    }),
    'Level skipped: there is no such manager — HR',
  )
  assert.equal(describeAction({ actionCode: 'SOMETHING_NEW' }), 'something new')
})

test('a decision that needs a comment is stopped before sending', () => {
  assert.equal(
    decisionProblem('REJECT', '  ', ['REJECT']),
    'A comment is required for this action.',
  )
  assert.equal(decisionProblem('APPROVE', '', ['REJECT']), null)
  assert.ok(decisionProblem('APPROVE', 'x'.repeat(4001), []))
  // A comment required for Forward (a transfer) must not break the decision panel's hint.
  assert.equal(
    commentHint({ decisions: ['APPROVE', 'REJECT'], commentRequired: ['REJECT', 'FORWARD'] }),
    'reject',
  )
  assert.equal(
    commentHint({
      decisions: ['APPROVE', 'REJECT', 'RETURN'],
      commentRequired: ['REJECT', 'RETURN'],
    }),
    'reject or return for correction',
  )
  assert.equal(commentHint({ decisions: ['APPROVE'], commentRequired: ['FORWARD'] }), null)
})

test('the portal reads worklists and requests and posts decisions with the task version', async () => {
  const page = {
    pagination: {
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  }
  const { fetchImpl, calls } = recordingFetch((url) =>
    url.includes('/worklist') ? success([], 200, page) : success(request()),
  )
  const csrfStore = createCsrfStore()
  csrfStore.setSessionToken(SESSION_TOKEN)
  const service = createWf2Service({
    client: createApiClient({ baseUrl: '/api/v1', fetchImpl, csrfStore, onUnauthorized: () => {} }),
  })
  await service.worklist({ tab: 'FYI', page: 1, pageSize: 20 })
  assert.match(calls[0].url, /\/workflow-v2\/worklist\?tab=FYI&page=1&pageSize=20$/)
  await service.getRequest('7')
  assert.match(calls[1].url, /\/workflow-v2\/requests\/7$/)
  await service.decide('4', { action: 'REJECT', comment: 'No budget', rowVersion: 1 })
  assert.match(calls[2].url, /\/workflow-v2\/tasks\/4\/decision$/)
  assert.deepEqual(JSON.parse(calls[2].init.body), {
    action: 'REJECT',
    comment: 'No budget',
    rowVersion: 1,
  })
  assert.equal(calls[2].init.headers.get('X-CSRF-Token'), SESSION_TOKEN)
  await assert.rejects(() => service.decide('../4', { action: 'APPROVE', rowVersion: 1 }))
})

test('transfers: offered actions, administrator flag, history sentences and the transfer request', async () => {
  const r = readRequest(
    request({
      canReassignAny: true,
      myTask: { ...request().myTask, transfers: ['FORWARD'] },
      tasks: [{ ...request().tasks[0], rowVersion: 3 }],
    }),
  )
  assert.deepEqual(r.myTask.transfers, ['FORWARD'])
  assert.equal(r.canReassignAny, true)
  assert.equal(r.tasks[0].rowVersion, 3)
  assert.equal(readRequest(request()).canReassignAny, false)
  assert.throws(() =>
    readRequest(request({ myTask: { ...request().myTask, transfers: ['DELETE'] } })),
  )
  assert.equal(
    describeAction({ actionCode: 'TASK_FORWARDED', actorName: 'Manager', toName: 'Carol' }),
    'Forwarded by Manager to Carol',
  )
  assert.equal(
    describeAction({
      actionCode: 'TASK_REASSIGNED',
      actorName: 'Admin',
      toName: 'Carol',
      detail: { byAdministrator: true },
    }),
    'Reassigned by Admin to Carol (administrator)',
  )
  assert.equal(
    describeAction({ actionCode: 'TASK_DELEGATED', toName: 'Carol' }),
    'Delegated to Carol (standing delegation)',
  )

  const { fetchImpl, calls } = recordingFetch((url) =>
    url.includes('/people') ? success([]) : success(request()),
  )
  const csrfStore = createCsrfStore()
  csrfStore.setSessionToken(SESSION_TOKEN)
  const service = createWf2Service({
    client: createApiClient({ baseUrl: '/api/v1', fetchImpl, csrfStore, onUnauthorized: () => {} }),
  })
  await service.searchTaskPeople('car')
  assert.match(calls[0].url, /\/workflow-v2\/worklist\/people\?search=car$/)
  await service.transfer('4', { kind: 'FORWARD', toUserId: '9', comment: 'Please', rowVersion: 1 })
  assert.match(calls[1].url, /\/workflow-v2\/tasks\/4\/transfer$/)
  assert.deepEqual(JSON.parse(calls[1].init.body), {
    kind: 'FORWARD',
    toUserId: '9',
    comment: 'Please',
    rowVersion: 1,
  })
  await assert.rejects(() =>
    service.transfer('4', { kind: 'FORWARD', toUserId: 'x', rowVersion: 1 }),
  )
})

test('requests for information: readers, sentences and the RFI requests', async () => {
  const r = readRequest(
    request({
      rfis: [
        {
          rfiId: '5',
          askedByName: 'Manager',
          askedToName: 'Zaid',
          question: 'Budget?',
          answer: null,
          status: 'OPEN',
          askedAt: '2026-11-26T08:00:00.000Z',
          answeredAt: null,
        },
      ],
      openRfi: { rfiId: '5', rowVersion: 1, canAnswer: true, canWithdraw: false },
      unreadFyiIds: ['8'],
      myTask: { ...request().myTask, canRequestInfo: false, waitingForInformation: true },
    }),
  )
  assert.equal(r.rfis[0].question, 'Budget?')
  assert.equal(r.openRfi.canAnswer, true)
  assert.deepEqual(r.unreadFyiIds, ['8'])
  assert.equal(r.myTask.canRequestInfo, false)
  assert.equal(readRequest(request()).openRfi, null)
  assert.throws(() =>
    readRequest(request({ rfis: [{ rfiId: '5', question: 'x', status: 'LOST' }] })),
  )
  const item = readWorklistItem({
    instanceId: '7',
    formName: 'PR',
    formCode: 'PR',
    cycleNo: 1,
    status: 'IN_PROCESS',
    rfiId: '5',
    question: 'Budget?',
    askedByName: 'Manager',
    askedAt: '2026-11-26T08:00:00.000Z',
  })
  assert.equal(item.question, 'Budget?')
  assert.equal(
    describeAction({ actionCode: 'RFI_REQUESTED', actorName: 'Manager', toName: 'Zaid' }),
    'Information requested by Manager from Zaid',
  )
  assert.equal(
    describeAction({ actionCode: 'RFI_ANSWERED', actorName: 'Zaid' }),
    'Information provided by Zaid',
  )

  const { fetchImpl, calls } = recordingFetch(() => success(request()))
  const csrfStore = createCsrfStore()
  csrfStore.setSessionToken(SESSION_TOKEN)
  const service = createWf2Service({
    client: createApiClient({ baseUrl: '/api/v1', fetchImpl, csrfStore, onUnauthorized: () => {} }),
  })
  await service.askInfo('4', { question: 'Budget?', rowVersion: 1 })
  assert.match(calls[0].url, /\/tasks\/4\/rfi$/)
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    toUserId: null,
    question: 'Budget?',
    rowVersion: 1,
  })
  await service.answerInfo('5', { answer: 'Line 4410', rowVersion: 1 })
  assert.match(calls[1].url, /\/rfis\/5\/answer$/)
  await service.withdrawInfo('5', { rowVersion: 2, comment: 'Not needed' })
  assert.match(calls[2].url, /\/rfis\/5\/withdraw$/)
  await service.markFyiRead('7')
  assert.match(calls[3].url, /\/requests\/7\/fyi-read$/)
})

test('request banner says who must act now, and the outcome once finished', async () => {
  const { requestNow, actionTone, stagePeople } =
    await import('../src/features/workflow-manager-v2/wf2RuntimeModel.js')
  const now = Date.parse('2026-11-27T08:00:00.000Z')
  const open = requestNow(readRequest(request()), now)
  assert.equal(open.title, 'Waiting for Manager')
  assert.equal(open.detail, 'Direct supervisor · level 1 of 1')
  assert.equal(open.overdue, false)

  const late = requestNow(
    readRequest(request({ tasks: [{ ...request().tasks[0], dueAt: '2026-11-26T20:00:00.000Z' }] })),
    now,
  )
  assert.equal(late.overdue, true)

  const asked = requestNow(
    readRequest(
      request({
        rfis: [
          {
            rfiId: '5',
            askedByName: 'Manager',
            askedToName: 'Zaid',
            question: 'Budget?',
            answer: null,
            status: 'OPEN',
            askedAt: '2026-11-26T08:00:00.000Z',
            answeredAt: null,
          },
        ],
      }),
    ),
    now,
  )
  assert.equal(asked.title, 'Waiting for information from Zaid')

  assert.equal(
    requestNow(readRequest(request({ status: 'RETURNED' })), now).detail,
    'Waiting for Zaid to correct it and submit again.',
  )
  assert.equal(requestNow(readRequest(request({ status: 'APPROVED' })), now).tone, 'good')

  assert.equal(actionTone('APPROVED'), 'good')
  assert.equal(actionTone('REQUEST_CANCELLED'), 'bad')
  assert.equal(actionTone('TASK_ASSIGNED'), 'neutral')

  const r = readRequest(
    request({
      stages: [
        ...request().stages,
        {
          stageId: '8',
          stageNo: 2,
          levelName: 'HR',
          mode: 'ANY',
          status: 'PENDING',
          activatedAt: null,
          completedAt: null,
        },
      ],
      originalHierarchy: [
        ...request().originalHierarchy,
        {
          levelId: 'l2',
          levelName: 'HR',
          skipped: false,
          approvers: [{ employeeNumber: '2280', fullName: 'Supervisor', userId: '42' }],
          fyi: [],
        },
      ],
    }),
  )
  assert.deepEqual(
    stagePeople(r, r.stages[0]).map((p) => [p.name, p.state]),
    [['Manager', 'waiting']],
  )
  assert.deepEqual(
    stagePeople(r, r.stages[1]).map((p) => [p.name, p.state]),
    [['Supervisor', 'planned']],
  )
})

test('a step may name its own page, inside this app only', () => {
  const decideOn = (value) =>
    readRequest(request({ myTask: { ...request().myTask, decideOn: value } })).myTask.decideOn
  assert.equal(decideOn('/hr/expense-hub/audit/7'), '/hr/expense-hub/audit/7')
  for (const other of [undefined, null, '//evil.example', '/\\evil.example', 'https://evil.example'])
    assert.equal(decideOn(other), null)
})
