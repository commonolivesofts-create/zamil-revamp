// Global toasts: the store (kinds, defaults, de-duplication, limit, dismiss) and the API client's
// report of a save that did not reach the server.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { MAX_VISIBLE, createToastStore, toast } from '../src/components/feedback/toastStore.js'
import {
  announceFeedback,
  deleteFeedback,
  inferErrorTitle,
  inferSuccessTitle,
  normalizeSuccessFeedback,
  recordFeedback,
} from '../src/components/feedback/actionFeedback.js'
import { createApiClient, describeWriteFailure } from '../src/services/api/apiClient.js'
import { createCsrfStore } from '../src/services/api/csrfStore.js'

test('toasts get a kind, a title and a duration; errors stay longer than successes', () => {
  const store = createToastStore()
  store.success('Form saved.')
  store.error('Could not save.', { title: 'Server not reachable', details: ['one', '', 'two'] })
  const [ok, bad] = store.getSnapshot()
  assert.equal(ok.kind, 'success')
  assert.equal(ok.title, 'Done')
  assert.equal(bad.title, 'Server not reachable')
  assert.deepEqual(bad.details, ['one', 'two'])
  assert.ok(bad.duration > ok.duration)
  assert.equal(store.show({ kind: 'nonsense', message: 'x' }) !== null, true)
  assert.equal(store.getSnapshot().at(-1).kind, 'info')
  assert.equal(store.show({ message: '', title: '' }), null)
})

test('the same toast shown again soon refreshes the visible one instead of stacking', () => {
  let clock = 1000
  const store = createToastStore({ now: () => clock })
  const first = store.error('Server down', { key: 'api' })
  clock += 1000
  const again = store.error('Server down', { key: 'api' })
  assert.equal(again, first)
  assert.equal(store.getSnapshot().length, 1)
  assert.equal(store.getSnapshot()[0].version, 1)
  clock += 10000
  store.error('Server down', { key: 'api' })
  assert.equal(store.getSnapshot().length, 2)
})

test('at most MAX_VISIBLE toasts stay (oldest first out); dismiss and listeners work', () => {
  const store = createToastStore()
  let calls = 0
  const stop = store.subscribe(() => (calls += 1))
  for (let i = 0; i < MAX_VISIBLE + 2; i += 1) store.info(`Message ${i}`)
  const items = store.getSnapshot()
  assert.equal(items.length, MAX_VISIBLE)
  assert.equal(items[0].message, 'Message 2')
  store.dismiss(items[0].id)
  assert.equal(store.getSnapshot().length, MAX_VISIBLE - 1)
  stop()
  store.clear()
  assert.equal(calls, MAX_VISIBLE + 3)
})

test('a save that does not reach the server is reported once through onWriteFailure', async () => {
  const reported = []
  const client = createApiClient({
    baseUrl: '/api/v1',
    csrfStore: createCsrfStore(),
    onWriteFailure: (error) => reported.push(error),
    fetchImpl: async () => new Response('Bad gateway', { status: 502 }),
  })
  await assert.rejects(client.post('/workflow-v2/forms', { formCode: 'X' }), (error) => error.status === 502)
  assert.equal(reported.length, 1)
  assert.equal(describeWriteFailure(reported[0]).title, 'Server not reachable')

  // A refused save (4xx with the backend envelope) is the page's business, not a global toast.
  const refused = createApiClient({
    baseUrl: '/api/v1',
    csrfStore: createCsrfStore(),
    onWriteFailure: (error) => reported.push(error),
    fetchImpl: async () =>
      new Response(JSON.stringify({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Bad' } }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      }),
  })
  await assert.rejects(refused.post('/x', {}))
  assert.equal(reported.length, 1)
  assert.equal(describeWriteFailure({ code: 'TIMEOUT' }).title, 'The server is taking too long')
  assert.equal(describeWriteFailure({ status: 500 }).title, 'The server could not save this')
})

test('standard feedback helpers distinguish save, update, delete and action errors', () => {
  assert.deepEqual(recordFeedback('Personnel requisition', 'PR-101', { draft: true }), {
    title: 'Saved',
    message: 'Personnel requisition PR-101 saved as a draft.',
  })
  assert.deepEqual(
    recordFeedback('Personnel requisition', 'PR-101', { updated: true, draft: true }),
    {
      title: 'Updated',
      message: 'Personnel requisition PR-101 updated.',
    },
  )
  assert.deepEqual(deleteFeedback('Employment offer', 'OF-09'), {
    title: 'Deleted',
    message: 'Employment offer OF-09 deleted.',
  })
  assert.equal(inferSuccessTitle('Workflow deleted.'), 'Deleted')
  assert.equal(inferSuccessTitle('Template updated.'), 'Updated')
  assert.equal(inferSuccessTitle('role.pdf removed.'), 'Removed')
  assert.equal(inferSuccessTitle('The request was cancelled.'), 'Cancelled')
  assert.equal(inferErrorTitle({ permissionChanged: true }), 'Permission denied')
  assert.equal(inferErrorTitle({ stale: true }), 'Update conflict')
  assert.equal(inferErrorTitle({ details: ['Name required'] }), 'Check the highlighted fields')
  assert.deepEqual(normalizeSuccessFeedback('Workflow deleted.'), {
    kind: 'success',
    title: 'Deleted',
    message: 'Workflow deleted.',
    details: [],
  })
  assert.deepEqual(
    normalizeSuccessFeedback({
      kind: 'warning',
      title: 'Partially deleted',
      message: '2 of 3 requisitions deleted; 1 could not be deleted.',
      details: ['Approved records cannot be deleted.'],
    }),
    {
      kind: 'warning',
      title: 'Partially deleted',
      message: '2 of 3 requisitions deleted; 1 could not be deleted.',
      details: ['Approved records cannot be deleted.'],
    },
  )
})

test('announceFeedback dedupes repeated feedback and skips global apiClient write failures', () => {
  toast.clear()
  const item = { kind: 'success', title: 'Deleted', message: 'Offer OF-09 deleted.' }
  assert.equal(announceFeedback(item), true)
  assert.equal(announceFeedback(item), false)
  assert.equal(announceFeedback({ ...item, toasted: true }), false)
  assert.equal(announceFeedback({ kind: 'unknown', message: 'Timeout' }), false)
  assert.equal(announceFeedback({ kind: 'error', message: 'Down', globalWriteFailure: true }), false)
  assert.equal(toast.getSnapshot().length, 1)
  assert.equal(toast.getSnapshot()[0].title, 'Deleted')
  assert.equal(toast.getSnapshot()[0].message, 'Offer OF-09 deleted.')
  toast.clear()
})

test('source: delete and workflow popups raise toasts before unmount and preserve titles', async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
  const bulk = await read('../src/features/hr/recruitment/shared/useReportBulkDelete.jsx')
  assert.match(bulk, /title:\s*'Deleted'/)
  assert.match(bulk, /title:\s*'Partially deleted'/)
  const appraisalReport = await read(
    '../src/features/hr/talent-management/performance-appraisal/AppraisalReportPage.jsx',
  )
  assert.match(appraisalReport, /deleteFeedback\('Performance appraisal'/)
  const wf2Action = await read('../src/features/workflow-manager-v2/useWf2Action.js')
  assert.match(wf2Action, /inferSuccessTitle\(/)
  assert.doesNotMatch(wf2Action, /title:\s*'Saved'/)
  const adminData = await read('../src/features/security-administration/useAdminData.js')
  assert.match(adminData, /announceFeedback\(/)
  assert.match(adminData, /toasted\s*=\s*true/)
})
