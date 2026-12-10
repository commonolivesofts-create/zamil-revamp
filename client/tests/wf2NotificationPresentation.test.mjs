import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSmartBriefing,
  countPriorityUnread,
  groupNotificationsByDay,
  isPriorityNotification,
  notificationDetailsLabel,
  notificationSummary,
} from '../src/features/workflow-manager-v2/wf2NotificationPresentation.js'

const now = new Date('2026-12-01T12:00:00.000Z')

test('only unread task assignments are counted as priority updates', () => {
  const items = [
    { eventCode: 'TASK_ASSIGNED', readAt: null },
    { eventCode: 'TASK_ASSIGNED', readAt: '2026-12-01T10:00:00.000Z' },
    { eventCode: 'REJECTED', readAt: null },
  ]

  assert.equal(isPriorityNotification(items[0]), true)
  assert.equal(countPriorityUnread(items), 1)
  assert.deepEqual(buildSmartBriefing(items, 2), {
    priority: true,
    message: 'An approval request in your latest updates is waiting for review.',
  })
})

test('smart briefing distinguishes up-to-date, unread, and unavailable counts', () => {
  assert.match(buildSmartBriefing([], 0).message, /all caught up/)
  assert.equal(buildSmartBriefing([], 3).message, '3 unread workflow updates are ready to review.')
  assert.equal(
    buildSmartBriefing([], null).message,
    'Your workflow activity will appear here when there is an update.',
  )
})

test('groups activity into Today, Yesterday, and Earlier', () => {
  const items = [
    { id: 'today', createdAt: '2026-12-01T08:00:00.000Z' },
    { id: 'yesterday', createdAt: '2026-11-30T08:00:00.000Z' },
    { id: 'earlier', createdAt: '2026-11-28T08:00:00.000Z' },
  ]

  assert.deepEqual(
    groupNotificationsByDay(items, now).map(([label]) => label),
    ['Today', 'Yesterday', 'Earlier'],
  )
})

test('notification detail labels identify the request and read state', () => {
  const first = {
    eventCode: 'TASK_ASSIGNED',
    formName: 'Recruitment request',
    reference: 'REQ-42',
    readAt: null,
  }
  const second = { ...first, reference: 'REQ-43', readAt: '2026-12-01T10:00:00.000Z' }

  assert.equal(notificationSummary(first), 'Recruitment request · REQ-42')
  assert.equal(
    notificationDetailsLabel(first),
    'Approval needed: Recruitment request · REQ-42. Unread. View details.',
  )
  assert.equal(
    notificationDetailsLabel(second),
    'Approval needed: Recruitment request · REQ-43. Read. View details.',
  )
})
