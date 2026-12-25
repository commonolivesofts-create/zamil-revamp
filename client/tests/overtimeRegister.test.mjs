import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toCsv } from '../src/features/hr/reports/employee-report/employeeReportModel.js'
import {
  EXPORT_COLUMNS,
  MONTHS,
  exportFileName,
  exportRows,
  formatAmount,
  formatHours,
  reportParams,
  sumTotals,
  totalsRow,
  yearProblem,
} from '../src/features/production-planning/overtimeRegister.js'

const row = (employeeNumber, basic, pay) => ({
  organizationName: 'Org A',
  year: '2026',
  payrollName: 'P1',
  employeeNumber,
  fullName: `Employee ${employeeNumber}`,
  basic,
  months: MONTHS.map((month, index) => ({ month, hours: index / 2, payValue: pay })),
  costCenter: 'CC1',
})

test('amounts use 2 decimals with separators, hours up to 2 decimals, missing values blank', () => {
  assert.equal(formatAmount(1234.5), '1,234.50')
  assert.equal(formatAmount('0'), '0.00')
  assert.equal(formatAmount(null), '')
  assert.equal(formatAmount('abc'), '')
  assert.equal(formatHours(7.125), '7.13')
  assert.equal(formatHours(8), '8')
  assert.equal(formatHours(undefined), '')
})

test('year must be a 4-digit year within the API range', () => {
  assert.equal(yearProblem('2026'), '')
  for (const value of ['', '26', '20266', '1989', '2101', '20a6']) assert.ok(yearProblem(value))
})

test('All payrolls and employees are omitted from the query; the year is numeric', () => {
  assert.deepEqual(reportParams({ payroll: '', employeeNumber: '', year: ' 2026 ' }), {
    year: 2026,
  })
  assert.deepEqual(reportParams({ payroll: 'P1', employeeNumber: '1001', year: '2025' }), {
    year: 2025,
    payroll: 'P1',
    employeeNumber: '1001',
  })
  assert.equal(
    exportFileName({ year: 2026, payroll: 'Z 3/P', employeeNumber: '' }),
    'overtime_register_2026_Z_3_P_all',
  )
})

test('totals add Basic and each month pay value (rounded to 2 decimals), not hours', () => {
  const totals = sumTotals([row('1', 1000.105, 0.1), row('2', 2000, 0.2), { months: [] }])
  assert.equal(totals.basic, 3000.11)
  assert.deepEqual(Object.keys(totals.payValues), [...MONTHS])
  assert.equal(totals.payValues.JAN, 0.3)
  const footer = totalsRow(totals)
  assert.equal(footer.isTotal, true)
  assert.equal(footer.months.length, 12)
  assert.ok(footer.months.every((month) => month.hours === null))
})

test('CSV export has the 32 CI3 columns (#..CC), numbered rows and a totals row', () => {
  assert.equal(EXPORT_COLUMNS.length, 32)
  const rows = [row('1001', 1500, 12.5), row('=2+2', 1000, 0)]
  const lines = toCsv(exportRows(rows, sumTotals(rows)), EXPORT_COLUMNS).split('\r\n')
  assert.equal(lines.length, 4)
  const header = lines[0].split(',')
  assert.deepEqual(header.slice(0, 9), [
    '#',
    'Organization Name',
    'Year',
    'Payroll Name',
    'Employee Number',
    'Full Name',
    'Basic',
    'Jan Hours',
    'Jan Pay Value',
  ])
  assert.equal(header[31], 'CC')
  assert.equal(lines[1].split(',')[0], '1')
  assert.equal(lines[1].split(',')[6], '1500.00')
  assert.equal(lines[1].split(',')[8], '12.50')
  // A cell that would start a spreadsheet formula is neutralised.
  assert.equal(lines[2].split(',')[4], "'=2+2")
  const total = lines[3].split(',')
  assert.equal(total[1], 'Total')
  assert.equal(total[6], '2500.00')
  assert.equal(total[7], '')
  assert.equal(total[8], '12.50')
  assert.equal(total[31], '')
})

test('the page reads the source as data when it is unavailable', () => {
  const source = readFileSync(
    new URL('../src/features/production-planning/OvertimeRegisterPage.jsx', import.meta.url),
    'utf8',
  )
  assert.match(source, /SOURCE_UNAVAILABLE/)
  assert.match(source, /retryRead: false/)
  assert.match(source, /'Production & Planning', 'Overtime Register'/)
})
