import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { SIMULATOR_ACTIONS as SERVER_ACTIONS } from '../../server/src/modules/expense-hub/shared/index.js'
import { createEhApi } from '../src/features/expense-hub/ehClient.js'
import { PAYABLES_QUEUES } from '../src/features/expense-hub/ehRules.js'
import { createPayablesService } from '../src/features/expense-hub/services/payablesService.js'
import { createDevService } from '../src/features/expense-hub/services/devService.js'
import {
  NO_PAYEE,
  OWN_CLAIM,
  OWN_QUICK_PAY,
  QUEUES,
  cannotInvoice,
  cannotSend,
  fusionStatusLabel,
  matchPayable,
  matchQuickPay,
  queueFrom,
  sendFeedback,
} from '../src/features/expense-hub/pages/payables/payablesModel.js'
import {
  SIMULATOR_ACTIONS,
  allowedActions,
  invoiceState,
  webLink,
} from '../src/features/expense-hub/pages/dev/devModel.js'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const pages = '../src/features/expense-hub/pages/'

const recorder = (answer) => {
  const calls = []
  const client = {
    get: async (url) => (calls.push(['GET', url]), { data: answer }),
    post: async (url, body, options) => (
      calls.push(['POST', url, body, options?.timeout]),
      { data: answer }
    ),
  }
  return { calls, api: createEhApi(client) }
}

test('the Payables queue in the address is one of the four, else Ready for payment', () => {
  assert.deepEqual(Object.keys(QUEUES).sort(), [...PAYABLES_QUEUES].sort())
  assert.equal(queueFrom('ERROR'), 'ERROR')
  assert.equal(queueFrom('anything'), 'READY')
  assert.equal(queueFrom(null), 'READY')
})

test('a report or Quick Pay that cannot be sent says why', () => {
  const report = { status: 'READY_FOR_PAYMENT', payeeReady: true }
  assert.equal(cannotSend(report), null)
  assert.equal(cannotSend({ ...report, payeeReady: false }), NO_PAYEE)
  assert.match(cannotSend({ ...report, status: 'INVOICED' }), /Already sent/)

  assert.equal(cannotSend({ ...report, isOwn: true }), OWN_CLAIM)

  assert.equal(cannotInvoice({ status: 'NEW', payeeReady: true }), null)
  assert.equal(cannotInvoice({ status: 'NEW', payeeReady: true, isOwn: true }), OWN_QUICK_PAY)
  assert.equal(cannotInvoice({ status: 'ERROR', payeeReady: true }), null)
  assert.equal(cannotInvoice({ status: 'NEW', payeeReady: false }), NO_PAYEE)
  assert.equal(cannotInvoice({ status: 'PAID', payeeReady: true }), 'Paid already')
  assert.equal(cannotInvoice({ status: 'EXCLUDED', payeeReady: true }), 'Excluded already')
})

test('Payables and Quick Pays filter by queue, business unit and status', () => {
  const row = { queue: 'READY', businessUnit: 'AAP' }
  assert.ok(matchPayable(row, { queue: 'READY', businessUnit: 'AAP' }))
  assert.ok(!matchPayable(row, { queue: 'PAID' }))
  assert.ok(!matchPayable(row, { businessUnit: 'PKG' }))
  assert.ok(matchQuickPay({ status: 'INVOICE_REQUESTED' }, { status: 'INVOICED' }))
  assert.ok(!matchQuickPay({ status: 'NEW' }, { status: 'INVOICED' }))
  assert.ok(matchQuickPay({ status: 'NEW' }, {}))
  assert.equal(fusionStatusLabel('PAID'), 'Paid')
  assert.equal(fusionStatusLabel('Not validated'), 'Not validated')
  assert.equal(fusionStatusLabel(null), null)
})

test('the result of a send never hides a refusal or a missing attachment', () => {
  const options = { noun: 'report', nameOf: (row) => row }
  const ok = (row, more) => ({ row, value: { ok: true, invoiceNumber: `INV-${row}`, ...more } })
  assert.equal(sendFeedback([ok('A'), ok('B')], options), '2 invoices created in Oracle Fusion.')
  assert.match(
    sendFeedback([{ row: 'A', value: { ok: true, invoiceNumber: null } }], options),
    /settled, nothing to pay/,
  )
  const mixed = sendFeedback(
    [
      ok('A', { warnings: ['Receipt 3 was not attached'] }),
      { row: 'B', value: { ok: false, error: 'No supplier site' } },
      { row: 'C', error: new Error('Not allowed') },
    ],
    options,
  )
  assert.equal(mixed.kind, 'warning')
  assert.match(mixed.message, /1 invoice created.*2 reports could not be sent.*not attached/)
  assert.deepEqual(mixed.details, [
    'B: No supplier site',
    'C: Not allowed',
    'A: Receipt 3 was not attached',
  ])
  const none = sendFeedback([{ row: 'B', value: undefined }], options)
  assert.equal(none.kind, 'error')
  assert.deepEqual(none.details, ['B: No answer from the server.'])
})

test('Payables requests name one row each and wait long enough for Fusion', async () => {
  const { calls, api } = recorder({ items: [{ ok: true }] })
  const payables = createPayablesService(api)
  await payables.payables()
  assert.deepEqual(await payables.send(7), { ok: true })
  await payables.retry(7)
  await payables.refreshStatus()
  await payables.quickPays()
  await payables.invoiceQuickPay(8)
  await payables.excludeQuickPay(8, 'Paid in payroll')
  assert.deepEqual(calls, [
    ['GET', '/expense-hub/payables'],
    ['POST', '/expense-hub/payables/send', { ids: [7] }, 180_000],
    ['POST', '/expense-hub/payables/7/retry', {}, 180_000],
    ['POST', '/expense-hub/payables/refresh-status', {}, 180_000],
    ['GET', '/expense-hub/quick-pays'],
    ['POST', '/expense-hub/quick-pays/invoice', { ids: [8] }, 180_000],
    ['POST', '/expense-hub/quick-pays/8/exclude', { reason: 'Paid in payroll' }, undefined],
  ])
  assert.throws(() => payables.send(0), TypeError)
})

test('every action that moves money asks first and runs through the guarded action', async () => {
  const [payables, quickPays, send] = await Promise.all(
    ['EhPayablesPage.jsx', 'EhQuickPaysPage.jsx', 'payables/SendDialog.jsx'].map((file) =>
      read(pages + file),
    ),
  )
  assert.match(send, /useAdminAction\(\)/)
  assert.match(send, /<EhConfirm/)
  for (const source of [payables, quickPays]) assert.match(source, /<SendDialog/)
  assert.doesNotMatch(payables, /onClick=\{[^}]*payablesService\.(send|retry)/)
  assert.doesNotMatch(quickPays, /onClick=\{[^}]*payablesService\.invoiceQuickPay/)
})

test('the simulator offers the actions that fit an invoice', async () => {
  assert.deepEqual([...SIMULATOR_ACTIONS], [...SERVER_ACTIONS])
  const open = { canceled: false, validationStatus: 'Not validated', paidStatus: 'Unpaid' }
  assert.deepEqual(allowedActions(open), ['validate', 'pay', 'cancel'])
  assert.deepEqual(allowedActions({ ...open, validationStatus: 'Validated' }), ['pay', 'cancel'])
  const paid = { ...open, validationStatus: 'Validated', paidStatus: 'Paid' }
  assert.deepEqual(allowedActions(paid), ['void'])
  assert.deepEqual(allowedActions({ ...open, canceled: true }), [])
  assert.deepEqual(
    [open, { ...open, validationStatus: 'Validated' }, paid, { ...open, canceled: true }].map(
      invoiceState,
    ),
    ['open', 'validated', 'paid', 'cancelled'],
  )
  const { calls, api } = recorder({})
  const dev = createDevService(api)
  await dev.actOnInvoice(3, 'pay')
  await dev.setAutoAdvance(true)
  await dev.failNextSend()
  assert.deepEqual(
    calls.map(([, url, body]) => [url, body]),
    [
      ['/expense-hub/dev/fusion/invoices/3/pay', {}],
      ['/expense-hub/dev/fusion/auto-advance', { enabled: true }],
      ['/expense-hub/dev/fusion/fail-next', { target: 'createInvoice', httpStatus: 400 }],
    ],
  )
  assert.throws(() => dev.actOnInvoice(3, 'delete'), TypeError)
})

test('mail content is shown as text and only web addresses become links', async () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,x', '//evil', 'x', null, undefined])
    assert.equal(webLink(url), null, String(url))
  assert.equal(webLink('https://hr.example.com/a'), 'https://hr.example.com/a')
  const page = await read(`${pages}dev/EhMailPage.jsx`)
  assert.doesNotMatch(page, /dangerouslySetInnerHTML|innerHTML|srcDoc/)
  assert.match(page, /webLink\(/)
})
