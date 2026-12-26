import test from 'node:test'
import assert from 'node:assert/strict'
import {
  csvFileName,
  display,
  formatIsoDate,
  isAfter,
  monthToDate,
  payrollPeriodEndingThisMonth,
  weekdayName,
} from '../src/features/attendance/attFormat.js'

test('attendance: CI3 default periods', () => {
  assert.deepEqual(payrollPeriodEndingThisMonth(new Date(2026, 10, 25)), {
    from: '2026-10-21',
    to: '2026-11-20',
  })
  assert.deepEqual(payrollPeriodEndingThisMonth(new Date(2026, 0, 5)), {
    from: '2025-12-21',
    to: '2026-01-20',
  })
  assert.deepEqual(monthToDate(new Date(2026, 11, 24)), { from: '2026-12-01', to: '2026-12-24' })
})

test('attendance: CI3 export file names and display formats', () => {
  assert.equal(
    csvFileName('timesheet_data', new Date(2026, 0, 2, 3, 4, 5)),
    'timesheet_data_20260102_030405.csv',
  )
  assert.equal(formatIsoDate('2024-03-01'), '01 Mar 2024')
  assert.equal(formatIsoDate(''), '—')
  assert.equal(display(null), '—')
  assert.equal(display(0), '0')
  assert.equal(weekdayName('2026-12-24'), 'Thursday')
  assert.equal(isAfter('08:05', '08:00'), true)
  assert.equal(isAfter('07:55', '08:00'), false)
  assert.equal(isAfter('', '08:00'), false)
})
