// Shared empty state (components/feedback/EmptyState.jsx) and the ResourceState rules that use it.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import {
  emptyCopy,
  isFilteredCopy,
  withoutFilterClaim,
} from '../src/components/feedback/emptyStateCopy.js'
import {
  describeFailure,
  isRouteUnavailable,
} from '../src/features/security-administration/adminFeedback.js'

let vite, EmptyState, EmptyTableRow, ResourceState

before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    root: fileURLToPath(new URL('../', import.meta.url)),
    // Its own cache: the default one belongs to a running dev server, which goes blank when it changes.
    cacheDir: fileURLToPath(new URL('../node_modules/.vite-test-emptyStates', import.meta.url)),
    plugins: [react()],
    resolve: { alias: { '@': fileURLToPath(new URL('../src/', import.meta.url)) } },
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom',
  })
  const empty = await vite.ssrLoadModule('/src/components/feedback/EmptyState.jsx')
  EmptyState = empty.default
  EmptyTableRow = empty.EmptyTableRow
  ;({ ResourceState } = await vite.ssrLoadModule(
    '/src/features/security-administration/components/AdminUi.jsx',
  ))
})

after(async () => {
  await vite?.close()
})

const ready = (data) => ({ status: 'ready', data })
const failed = (status, message, code = 'NOT_FOUND') => ({
  status: 'error',
  error: { status, message, code },
  reload() {},
})
const render = (props) =>
  renderToStaticMarkup(
    h(ResourceState, { label: 'employees', ...props }, () => h('p', null, 'ROWS')),
  )

test('messages split into a title and one helping line, filtered or not', () => {
  assert.deepEqual(emptyCopy('No forms are registered yet.'), {
    kind: 'empty',
    title: 'No forms are registered yet',
    text: 'New entries will appear here.',
  })
  assert.deepEqual(emptyCopy('No sessions match. Clear the filters, or publish a new session.'), {
    kind: 'filtered',
    title: 'No sessions match',
    text: 'Clear the filters, or publish a new session.',
  })
  assert.equal(
    emptyCopy('No learner matches this search.').text,
    'Check the spelling or try a different search.',
  )
  assert.equal(isFilteredCopy('No leave requests found for the selected dates.'), false)
  // No English is mixed into a message of another language, and nothing renders blank.
  assert.equal(emptyCopy('لا توجد سجلات مطابقة.').text, null)
  assert.equal(emptyCopy('').title, 'Nothing to show')
})

test('without a filter applied the message does not mention filters', () => {
  for (const [message, expected] of [
    ['No employees match the selected filters.', 'No employees to show.'],
    ['No offers match these filters.', 'No offers to show.'],
    ['No records match.', 'No records to show.'],
    [
      'No training requests match these filters. Raise a new request to get started.',
      'No training requests to show. Raise a new request to get started.',
    ],
    ['No sessions match. Clear the filters, or publish a new session.', 'No sessions to show.'],
    ['No contractor data available.', 'No contractor data available.'],
  ])
    assert.equal(withoutFilterClaim(message), expected)
})

test('EmptyState: roles, action and the table row', () => {
  const markup = renderToStaticMarkup(
    h(EmptyState, { title: 'No forms yet.', text: 'Help', action: h('button', null, 'Create') }),
  )
  assert.match(markup, /class="zrv-empty zrv-empty--page zrv-empty--empty" role="status"/)
  assert.match(markup, /aria-hidden="true"><svg/)
  assert.match(markup, />No forms yet<.*>Help<.*<button>Create</)
  assert.match(renderToStaticMarkup(h(EmptyState, { kind: 'error', title: 'X' })), /role="alert"/)
  assert.doesNotMatch(renderToStaticMarkup(h(EmptyState, { title: 'X', role: null })), /role=/)
  const inline = renderToStaticMarkup(
    h(EmptyState, { variant: 'inline', title: 'No match', text: 'Help' }),
  )
  assert.doesNotMatch(inline, /Help/)
  const row = renderToStaticMarkup(
    h('table', null, h('tbody', null, h(EmptyTableRow, { colSpan: 4, title: 'None' }))),
  )
  assert.match(row, /<td colSpan="4" class="zrv-empty-cell">.*zrv-empty--compact/)
})

test('ResourceState: an empty list renders the shared empty state, data renders the rows', () => {
  const markup = render({ resource: ready([]), empty: 'No roles are defined.' })
  assert.match(markup, /zrv-empty--empty" role="status"/)
  assert.match(markup, /No roles are defined</)
  assert.equal(render({ resource: ready([1]), empty: 'x' }), '<p>ROWS</p>')
  // A screen's own element is kept, inside one live region.
  const own = render({
    resource: ready([]),
    empty: h(EmptyState, { title: 'Mine', role: null }),
  })
  assert.equal(own.match(/role="status"/g).length, 1)
})

test('ResourceState: a 404 on a list is an error with Retry, never "no records"', () => {
  const empty = 'No employees match the selected filters.'
  for (const message of [
    'Route POST /api/v1/attendance/employees/list not found',
    'The requested resource was not found',
    'The department was not found',
  ]) {
    const markup = render({ resource: failed(404, message), empty })
    assert.match(markup, /role="alert"/)
    assert.match(markup, /Could not load employees</)
    assert.match(markup, />Retry</)
    assert.doesNotMatch(markup, /No employees match/)
    assert.doesNotMatch(markup, /\/api\/v1/, 'the technical route is not shown')
  }
})

test('ResourceState: a missing record keeps its not-found text without Retry', () => {
  const notFound = 'This request does not exist or is not shared with you.'
  const markup = render({ resource: failed(404, 'Request not found'), notFound })
  assert.match(markup, /zrv-empty--missing" role="status"/)
  assert.match(markup, /This request does not exist or is not shared with you</)
  assert.doesNotMatch(markup, /Retry|Could not load/)
  // The same page when the API does not serve the route: that says nothing about the record.
  const route = render({ resource: failed(404, 'Route GET /api/v1/x/1 not found'), notFound })
  assert.match(route, /role="alert"/)
  assert.doesNotMatch(route, /does not exist/)
})

test('unavailable routes are told apart from missing records', () => {
  const is = (status, message) => isRouteUnavailable({ status, message })
  assert.equal(is(404, 'Route GET /api/v1/a not found'), true)
  assert.equal(is(404, 'The requested resource was not found'), true)
  assert.equal(is(404, 'The account was not found'), false)
  assert.equal(is(404, 'Contractor not found.'), false)
  assert.equal(is(500, 'Route GET /api/v1/a not found'), false)
  assert.match(
    describeFailure({ status: 404, message: 'Route GET /api/v1/a not found' }).message,
    /not available on the server/,
  )
})

test('record detail panels declare their not-found text with notFound', async () => {
  const { readFile } = await import('node:fs/promises')
  for (const file of [
    'hr/employee-services/employee-clearance/ClearanceDetails.jsx',
    'hr/employee-services/personal-status-change/RecordChangeDetails.jsx',
    'hr/employee-services/project-charter/CharterDetails.jsx',
    'hr/employee-services/share-an-idea/IdeaDetails.jsx',
    'hr/employee-services/transfer-request/TransferDetails.jsx',
    'hr/recruitment/interview-assessment/InterviewDetails.jsx',
    'hr/recruitment/orientation-training/OrientationReportPage.jsx',
    'hr/recruitment/personnel-requisition/RequisitionDetails.jsx',
    'hr/talent-management/performance-appraisal/AppraisalDetails.jsx',
    'hr/talent-management/reward-nomination/RewardDetails.jsx',
    'security-administration/pages/UserAccountDetailPage.jsx',
  ]) {
    const source = await readFile(new URL(`../src/features/${file}`, import.meta.url), 'utf8')
    assert.match(source, /\bnotFound="(No saved|The account was not found)/, file)
  }
})
