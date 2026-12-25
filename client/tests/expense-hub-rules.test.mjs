import test from 'node:test'
import assert from 'node:assert/strict'
import * as rules from '../src/features/expense-hub/ehRules.js'
import * as server from '../../server/src/modules/expense-hub/shared/index.js'
import * as format from '../src/features/expense-hub/ehFormat.js'

// ehRules.js is a copy, so the browser needs nothing from server/. These tests fail when the
// server's lists or rules change and the copy does not.

test('fixed lists are the same as the server module', () => {
  for (const name of [
    'PERMISSIONS',
    'REPORT_STATUSES',
    'STEP_STATUSES',
    'POLICY_LEVELS',
    'POLICY_RULES',
    'APPROVER_ROLES',
    'PREREQUISITE_CODES',
    'PAYABLES_QUEUES',
    'EXPENSE_TYPE_ICONS',
  ]) {
    assert.ok(server[name], `${name} exists on the server`)
    assert.deepEqual(
      JSON.parse(JSON.stringify(rules[name])),
      JSON.parse(JSON.stringify(server[name])),
      name,
    )
  }
})

test('money parses, formats and adds like the server', () => {
  for (const text of ['0', '1840.5', '1,840.50', ' 12.30 ', '-5.05', '999999999999.99'])
    assert.equal(rules.parseSar(text), server.parseSar(text), text)
  for (const text of ['', 'abc', '1.234', '--1', '1e3']) {
    assert.throws(() => rules.parseSar(text), RangeError, text)
    assert.throws(() => server.parseSar(text), undefined, text)
  }
  for (const amount of [0, 5, 184000, -505, 99999999999999])
    assert.equal(rules.formatHalalas(amount), server.formatSar(amount), String(amount))
  assert.equal(rules.sumSar(['0.10', '0.20', '1000.05']), '1000.35')
})

test('who approves is decided like on the server', () => {
  for (const capability of server.CAPABILITIES)
    assert.equal(rules.isApprover([capability]), server.isApprover([capability]), capability)
  assert.equal(rules.isApprover([]), false)
  assert.equal(rules.isAccountant(['EMPLOYEE', 'ACCOUNTANT']), true)
  assert.equal(rules.isAccountant(['LINE_MANAGER']), false)
})

test('every status has a label, a tone, a stage and one filter group', () => {
  for (const status of server.REPORT_STATUSES) {
    assert.ok(format.REPORT_STATUS_LABEL[status], `${status} label`)
    assert.ok(status in format.REPORT_STATUS_TONE, `${status} tone`)
    assert.equal(
      rules.REPORT_GROUPS.filter((group) => group.statuses.includes(status)).length,
      1,
      `${status} group`,
    )
    const { done, current } = rules.stageOf(status)
    assert.ok(done >= 0 && done <= rules.STAGES.length)
    assert.ok(current === null || current < rules.STAGES.length)
  }
  for (const status of server.STEP_STATUSES) assert.ok(format.STEP_STATUS_LABEL[status], status)
  for (const rule of server.POLICY_RULES) assert.ok(format.RULE_LABEL[rule], rule)
  for (const level of server.POLICY_LEVELS)
    assert.ok(format.LEVEL_LABEL[level] && format.LEVEL_ICON[level], level)
  for (const code of server.PREREQUISITE_CODES) assert.ok(format.PREREQUISITE_LABEL[code], code)
  assert.equal(rules.stageOf('REJECTED').failed, true)
  assert.equal(rules.isOpenReport({ status: 'REJECTED' }), true)
  assert.equal(rules.isOpenReport({ status: 'PAID' }), false)
  assert.equal(rules.typeIcon('plane'), 'plane')
  assert.equal(rules.typeIcon('unknown'), 'receipt')
})

test('dates, amounts and names are shown the same everywhere', () => {
  assert.equal(format.fmtMoney('1840.5'), 'SAR 1,840.50')
  assert.equal(format.fmtMoney('-1234567.00'), '-SAR 1,234,567.00')
  assert.equal(format.fmtMoney(null), '–')
  assert.equal(format.fmtMoney('450', 'AED'), 'AED 450.00')
  assert.equal(format.fmtDate('2026-10-18'), '18 Oct 2026')
  assert.equal(format.fmtDate(null), '–')
  // 22:30 UTC is already the next day in Riyadh.
  assert.equal(format.riyadhDate('2026-10-18T22:30:00Z'), '2026-10-19')
  assert.equal(format.fmtRelative('2026-10-17T08:00:00Z', '2026-10-18T08:00:00Z'), 'yesterday')
  assert.equal(format.plural(1, 'report'), '1 report')
  assert.equal(format.plural(2, 'report'), '2 reports')
  for (const [rate, shown] of [
    ['0.7500', '0.75'],
    ['400.00', '400.00'],
    ['0.1250', '0.125'],
  ])
    assert.equal(format.trimRate(rate), shown)
})
