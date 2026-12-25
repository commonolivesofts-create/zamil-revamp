import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  combinedUnread,
  hubUnread,
  loadHubNotifications,
  mergeNotifications,
  withRead,
} from '../src/features/training-hub/trainingHubNotifications.js'
import { createTrainingHubNotificationsApi } from '../src/features/training-hub/trainingHubNotificationsApi.js'

// Training Hub messages in the header bell, beside the Workflow Manager V2 ones.

const message = (id, extra = {}) => ({
  id,
  text: `Message ${id}`,
  link: `/requests/${id}`,
  createdAt: `2026-12-2${id}T08:00:00Z`,
  read: false,
  ...extra,
})
const workflow = (id, extra = {}) => ({
  notificationId: id,
  createdAt: `2026-12-2${id}T09:00:00Z`,
  readAt: null,
  ...extra,
})
const refusal = (status, code) => Object.assign(new Error('no'), { status, code })
const failing = (error) => ({
  notifications: async () => {
    throw error
  },
})

test('a failed load never throws: it keeps the last messages, or goes quiet without access', async () => {
  const last = [message(1)]
  assert.deepEqual(await loadHubNotifications({ notifications: async () => last }), {
    status: 'ready',
    items: last,
  })
  for (const error of [refusal(503, 'X'), refusal(undefined, 'NETWORK_ERROR'), refusal(500)])
    assert.deepEqual(await loadHubNotifications(failing(error), undefined, last), {
      status: 'failed',
      items: last,
    })
  assert.equal((await loadHubNotifications({ notifications: async () => null })).status, 'failed')
  for (const status of [403, 404])
    assert.deepEqual(await loadHubNotifications(failing(refusal(status)), undefined, last), {
      status: 'off',
      items: [],
    })
  await assert.rejects(loadHubNotifications(failing(refusal(undefined, 'ABORTED'))), {
    code: 'ABORTED',
  })
})

test('the badge adds both sources and survives the loss of either', () => {
  const ready = { status: 'ready', items: [message(1), message(2, { read: true })] }
  assert.equal(hubUnread(ready.items), 1)
  assert.equal(combinedUnread(3, ready), 4)
  assert.equal(combinedUnread(null, ready), 1, 'workflow count unknown')
  assert.equal(combinedUnread(3, null), 3, 'Training Hub still loading')
  assert.equal(combinedUnread(3, { status: 'off', items: [] }), 3)
  assert.equal(combinedUnread(3, { status: 'failed', items: ready.items }), 4)
  assert.equal(combinedUnread(null, { status: 'failed', items: [] }), null)
})

test('one list, newest first; each source has its own view', () => {
  const rows = mergeNotifications([workflow(3), workflow(1)], [message(2), message(1)])
  assert.deepEqual(
    rows.map((row) => row.key),
    ['wf2-3', 'th-2', 'wf2-1', 'th-1'],
  )
  assert.equal(rows[1].path, '/hr/training-hub/requests/2', 'opens the page in this app')
  const many = Array.from({ length: 9 }, (_, i) => message(9 - i))
  assert.equal(mergeNotifications([], many).length, 5)
  assert.equal(mergeNotifications([workflow(1)], many, 'TRAINING').length, 9)
  assert.deepEqual(
    mergeNotifications([workflow(1)], many, 'WORKFLOW').map((row) => row.source),
    ['WORKFLOW'],
  )
  assert.equal(
    mergeNotifications([], [message(1, { link: 'https://elsewhere.example' })])[0].path,
    '/hr/training-hub',
  )
})

test('marking read changes one message, or all of them', () => {
  const items = [message(1), message(2)]
  assert.deepEqual(
    withRead(items, 2).map((item) => item.read),
    [false, true],
  )
  assert.equal(hubUnread(withRead(items)), 0)
})

test('the calls of the bell', async () => {
  const calls = []
  const client = {
    get: async (path) => (calls.push(['get', path]), { data: [] }),
    post: async (path, body) => (calls.push(['post', path, body]), { data: {} }),
  }
  const api = createTrainingHubNotificationsApi(client)
  await api.notifications()
  await api.markRead(4)
  await api.markRead()
  assert.deepEqual(calls, [
    ['get', '/training-hub/notifications'],
    ['post', '/training-hub/notifications/read', { id: 4 }],
    ['post', '/training-hub/notifications/read', {}],
  ])
  await assert.rejects(api.markRead('x'), TypeError)
})

test('only Training Hub users get the combined bell, and it polls no faster than before', async () => {
  const read = (path) => readFile(new URL(`../src/${path}`, import.meta.url), 'utf8')
  const bell = await read('components/layout/HeaderNotificationBell.jsx')
  assert.match(await read('components/layout/Header.jsx'), /<HeaderNotificationBell/)
  assert.match(bell, /can\?\.\('TRAINING_HUB\.HUB:VIEW'\) === true/)
  assert.match(bell, /isFeatureEnabled\(TRAINING_HUB\)/)
  assert.match(bell, /if \(!withTraining\) return <Wf2NotificationBell \{\.\.\.props\} \/>/)
  const intervals = [...bell.matchAll(/_POLL_MS = ([\d_]+)/g)].map((m) =>
    Number(m[1].replaceAll('_', '')),
  )
  assert.deepEqual(intervals, [30000, 60000])
  assert.doesNotMatch(bell, /trainingHubService\.js|wf2Service\.js/, 'the header stays small')
})
