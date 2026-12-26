import test from 'node:test'
import assert from 'node:assert/strict'
import * as server from '../../server/src/modules/expense-hub/shared/index.js'
import { checkPrerequisites } from '../../server/src/modules/expense-hub/domain/prerequisites.js'
import { createSetupService } from '../src/features/expense-hub/services/setupService.js'
import {
  RUN_TIMEOUT_MS,
  createIntegrationsService,
} from '../src/features/expense-hub/services/integrationsService.js'
import * as readiness from '../src/features/expense-hub/pages/readiness/readinessModel.js'
import * as monitor from '../src/features/expense-hub/pages/integrations/integrationsModel.js'

/** Records every call as [method, path, body or params, options]. */
function recorder(result = {}) {
  const calls = []
  const api = Object.fromEntries(
    ['get', 'items', 'post', 'patch', 'del'].map((method) => [
      method,
      (...args) => {
        calls.push([method, ...args.filter((arg) => arg !== undefined)])
        return Promise.resolve(result)
      },
    ]),
  )
  return { api, calls }
}

test('setup calls: paths, versions and safe ids', () => {
  const { api, calls } = recorder()
  const service = createSetupService(api)
  service.updateOption({ optionKey: 'VAT_RATE', businessUnit: '*', version: 3 }, '15')
  service.updateExpenseType(4, { version: 1 })
  service.updateAuditRule('TOTAL_GT', { paramNumber: 1, active: true, version: 2 })
  service.history('EH_EXPENSE_TYPES')
  service.readiness({ failingOnly: 'true' })
  assert.deepEqual(calls, [
    ['patch', '/setup/options/VAT_RATE/*', { optionValue: '15', version: 3 }],
    ['patch', '/setup/expense-types/4', { version: 1 }],
    ['patch', '/setup/audit-rules/TOTAL_GT', { paramNumber: 1, active: true, version: 2 }],
    ['items', '/admin/setup-history', { table: 'EH_EXPENSE_TYPES', limit: 200 }],
    ['items', '/setup/prerequisites', { failingOnly: 'true' }],
  ])
  assert.throws(() => service.updateExpenseType('1/../2', {}), TypeError)
})

test('a job run waits long enough and returns the run', async () => {
  const { api, calls } = recorder({ run: { status: 'OK' } })
  const service = createIntegrationsService(api)
  assert.deepEqual(await service.runJob('sync-hcm'), { status: 'OK' })
  assert.deepEqual(calls[0], ['post', '/admin/jobs/sync-hcm/run', {}, { timeout: RUN_TIMEOUT_MS }])
  service.log({ interface: 'INT-08', status: '' })
  assert.deepEqual(calls[1][2], { interface: 'INT-08', status: '', limit: 500 })
})

/* ---- readiness ---- */

const employee = (more = {}) => ({
  active: 'Y',
  defaultExpenseAccount: 'IPP.001',
  payeeOk: 'Y',
  ...more,
})
const row = (fullName, businessUnit, more) => ({
  personId: fullName.length,
  personNumber: '1014',
  fullName,
  businessUnit,
  jobName: 'Engineer',
  ...checkPrerequisites(employee(more)),
})

test('readiness filters, reasons and counts', () => {
  const blocked = row('Mona', 'PKG', { payeeOk: 'N', defaultExpenseAccount: null })
  const ready = row('Omar', 'AAP')
  const match = (item, query) => readiness.matchReadiness(item, query)
  assert.equal(match(blocked, { status: 'blocked' }), true)
  assert.equal(match(ready, { status: 'blocked' }), false)
  assert.equal(match(blocked, { businessUnit: 'AAP' }), false)
  assert.equal(match(blocked, { missing: 'PAYEE' }), true)
  assert.equal(match(blocked, { missing: 'ACTIVE_ASSIGNMENT' }), false)
  assert.equal(match(ready, {}), true)
  assert.equal(
    readiness.missingText(blocked),
    'No default expense account in Oracle HCM. No supplier record or bank account in Oracle Payables.',
  )
  assert.match(readiness.readinessText(blocked), /Bank account/)
  assert.deepEqual(
    readiness.missingCounts([blocked, ready]).map(({ count }) => count),
    [0, 0, 1, 1],
  )
  // A manager who cannot approve is named, on the page and in its search.
  const detail = 'Line manager: Omar has no active application account and could not act.'
  const managers = { ok: false, levels: 5, problems: [detail], contact: 'ADMIN' }
  const stuck = { ...blocked, ...checkPrerequisites(employee(), managers) }
  assert.equal(readiness.missingText(stuck), detail)
  assert.match(readiness.readinessText(stuck), /Line managers .*Omar/)
  assert.equal(readiness.contactOf(readiness.missingOf(stuck)[0]), 'the Zamil administrator')
  // Every check the server can fail has a reason and a way to fix it.
  for (const code of server.PREREQUISITE_CODES) assert.ok(readiness.MISSING[code].fix, code)
})

/* ---- integrations ---- */

test('interfaces and log statuses match the server', () => {
  assert.deepEqual(Object.keys(monitor.INTERFACE_LABEL), [...server.INTERFACE_CODES])
  assert.deepEqual([...monitor.LOG_STATUSES].sort(), [...server.INTEGRATION_LOG_STATUSES].sort())
})

test('the result of a run in words', () => {
  const run = { jobName: 'sync-rates', status: 'OK', rowsRead: 9, rowsChanged: 1, errorText: null }
  assert.deepEqual(monitor.runResult(run), {
    kind: 'success',
    message: 'Exchange rates: 9 rows read, 1 changed.',
  })
  assert.equal(monitor.runResult({ ...run, status: 'SKIPPED' }).kind, 'info')
  assert.deepEqual(monitor.runResult({ ...run, status: 'ERROR', errorText: 'Fusion HTTP 500' }), {
    kind: 'error',
    title: 'Exchange rates failed',
    message: 'No data was changed. Fusion HTTP 500',
  })
})

test('times, durations and log search', () => {
  assert.equal(monitor.scheduleText('01:30'), 'Daily at 01:30, Riyadh time')
  assert.equal(monitor.scheduleText('hourly 07:00–20:00'), 'Hourly 07:00–20:00, Riyadh time')
  assert.deepEqual([null, 850, 12_000, 200_000, 120_000].map(monitor.fmtDuration), [
    '',
    '850 ms',
    '12 s',
    '3 min 20 s',
    '2 min',
  ])
  const entry = {
    interface: 'INT-08',
    httpMethod: 'POST',
    url: '/invoices',
    refType: 'REPORT',
    refId: '15',
    httpStatus: 400,
    retries: 1,
    durationMs: 40,
    status: 'ERROR',
  }
  assert.equal(monitor.httpText(entry), '400 · 1 retry · 40 ms')
  for (const word of ['int-08', 'payables', 'post /inv', 'report 15', 'error', ' '])
    assert.equal(monitor.filterLog([entry], word).length, 1, word)
  assert.equal(monitor.filterLog([entry], 'rates').length, 0)
  assert.equal(monitor.payloadText('{"a":1}'), '{\n  "a": 1\n}')
  assert.equal(monitor.payloadText('{"a":1,"b'), '{"a":1,"b')
})
