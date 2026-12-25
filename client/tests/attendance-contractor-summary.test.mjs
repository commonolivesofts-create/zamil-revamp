import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  SUMMARY_VIEWS,
  summaryDefaults,
  summaryPrintHtml,
  summaryTableOf,
  tablePage,
  validateSummaryFilters,
} from '../src/features/attendance/attContractorSummary.js'
import {
  contractorSummaryTable,
  SUMMARY_VIEWS as SERVER_VIEWS,
} from '../../server/src/modules/attendance/domain/contractorSummary.js'
import { ATT_PATHS } from '../src/features/attendance/attendancePaths.js'
import { resolveNavigationEntries } from '../src/config/appNavigation.js'
import { registry } from '../src/config/registry/index.js'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

const employee = (over) => ({
  division: 'AAP BU',
  conNo: '10',
  conName: 'Alpha',
  dep: 'Printing',
  employeeNumber: '1',
  employeeName: 'Ali',
  iqamah: '24',
  rate: '10',
  totHrs: '10.5',
  totCost: '105',
  ...over,
})
const RESULT = {
  summary: [
    employee(),
    employee({ employeeNumber: '2', totHrs: null, totCost: 'x' }),
    employee({ employeeNumber: '3', division: 'PKG BU', totHrs: '.25', totCost: '2.5' }),
    employee({ employeeNumber: '4', division: null, conNo: '20', totHrs: '1', totCost: '10' }),
  ],
  records: [
    { tDate: '21-NOV-26', conNo: '10', conName: 'Alpha', empNo: '1', actHrs: '9' },
    { tDate: '22-NOV-26', conNo: '10', conName: 'Alpha', empNo: '1', actHrs: '11.5' },
  ],
  stats: [
    { conNo: '10', conName: 'Alpha', totalEmp: '3', totalCost: '107.5' },
    { conNo: '20', conName: null, totalEmp: null, totalCost: null },
  ],
}

test('contractor summary: opens on this month and checks the dates with the CI3 messages', () => {
  assert.deepEqual(summaryDefaults(new Date(2028, 1, 10)), {
    div: '',
    cont: '',
    dept: '',
    from: '2028-02-01',
    to: '2028-02-29',
  })
  const both = 'Please select both From and To dates.'
  assert.deepEqual(validateSummaryFilters({ from: '', to: '2026-11-01' }), { from: both })
  assert.deepEqual(validateSummaryFilters({ from: '2026-11-01', to: '' }), { to: both })
  assert.deepEqual(validateSummaryFilters({ from: '2026-11-02', to: '2026-11-01' }), {
    from: 'From date must be less than or equal to To date.',
  })
  assert.deepEqual(validateSummaryFilters({ from: '2026-11-01', to: '2026-11-01' }), {})
})

test('contractor summary: subtotal per contractor and division, totals on every tab', () => {
  const { rows, foot, records } = summaryTableOf('summary', RESULT)
  assert.equal(records, 4)
  assert.deepEqual(
    rows.map((r) => (r.subtotal ? [r.cells[5], ...r.cells.slice(9)] : r.cells[0])),
    [1, 2, [2, '10.50', '105.00'], 3, [1, '0.25', '2.50'], 4, [1, '1.00', '10.00']],
  )
  assert.deepEqual(foot.slice(8), ['Total', '11.75', '117.50'])
  assert.deepEqual(summaryTableOf('report', RESULT).foot.slice(9), ['Total', '20.50'])
  assert.deepEqual(summaryTableOf('group', RESULT).foot, ['', '', 'Total', 3, '107.50'])
  // CI3 keeps the totals row when a tab is empty.
  const empty = { summary: [], records: [], stats: [] }
  assert.deepEqual(summaryTableOf('summary', empty).foot.slice(8), ['Total', '0.00', '0.00'])
  assert.deepEqual(summaryTableOf('group', empty).foot, ['', '', 'Total', 0, '0.00'])
})

test('contractor summary: the Excel files (server) hold the same tables as the page', () => {
  const sources = { summary: 'summary', report: 'records', group: 'stats' }
  assert.deepEqual(
    SUMMARY_VIEWS.map((v) => [v.value, v.file]),
    Object.entries(SERVER_VIEWS),
  )
  for (const [view, key] of Object.entries(sources))
    for (const data of [RESULT, { summary: [], records: [], stats: [] }]) {
      const { records, ...table } = summaryTableOf(view, data)
      assert.equal(records, data[key].length)
      assert.deepEqual(table, contractorSummaryTable(view, data[key]), view)
    }
})

test('contractor summary: pages of the table and an escaped print document', () => {
  const rows = Array.from({ length: 101 }, (_, i) => i)
  assert.deepEqual(tablePage(rows, 3, 50), { page: 3, pages: 3, rows: [100] })
  assert.equal(tablePage(rows, 9, 50).page, 3, 'never past the end')
  assert.deepEqual(tablePage([], 1, 50), { page: 1, pages: 1, rows: [] })

  const table = summaryTableOf('summary', {
    summary: [employee({ conName: '<img src=x onerror=alert(1)>' })],
  })
  const html = summaryPrintHtml('A & B', table)
  assert.match(html, /<title>A &amp; B<\/title>/)
  assert.doesNotMatch(html, /<img/)
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/)
  assert.match(html, /<tfoot>.*<th>Total<\/th><th>10\.50<\/th>/)
})

test('contractor summary: own permission, the module switch, and one active entry per path', () => {
  const entries = (env) => resolveNavigationEntries(registry.entries, env)
  const find = (env) => entries(env).find((e) => e.id === 'att-contractor-summary')
  const on = find({ VITE_FEATURE_ATTENDANCE_MODULE: 'true' })
  assert.equal(on.path, ATT_PATHS.contractorSummary)
  assert.equal(on.permission, 'ATTENDANCE.CONTRACTOR_SUMMARY:VIEW')
  assert.equal(on.subgroup, 'hr-attendance')
  assert.equal(on.implemented, true, 'on without the contractors switch')
  assert.equal(find({ VITE_FEATURE_ATTENDANCE_CONTRACTORS: 'true' }).implemented, false)
  // /contractors is an exact match, so it is not highlighted on /contractors/summary.
  assert.equal(entries({}).find((e) => e.id === 'att-contractors').exact, true)
})

test('contractor summary: route, lazy page, service paths and HR blocks', () => {
  assert.match(
    read('../src/app/router.jsx'),
    /path: 'hr\/attendance\/contractors\/summary',\s*handle: \{ routeId: 'att-contractor-summary' \},\s*element: <AttContractorSummaryPage \/>/,
  )
  assert.match(
    read('../src/routes/RouteComponents.jsx'),
    /export const AttContractorSummaryPage = lazy\(/,
  )
  const service = read('../src/features/attendance/attendanceContractorService.js')
  for (const path of ['options', 'run', 'export'])
    assert.ok(service.includes(`/contractor-summary/${path}\``), path)

  const page = read('../src/features/attendance/pages/AttContractorSummaryPage.jsx')
  assert.match(page, /<AttPage title="Contractor Summary" bare>/)
  assert.match(page, /'ATTENDANCE\.CONTRACTOR_SUMMARY:EXPORT'/)
  assert.match(page, /<ResourceState/)
  assert.match(page, /ebsAvailable === false/, 'shows the server notice when the mirror is missing')
  assert.match(page, /role="tablist"/)
  assert.doesNotMatch(page, /exceljs|XX_EBS_|ZPI\.|#[0-9a-f]{6}/i)
  assert.doesNotMatch(read('../package.json'), /exceljs/)
})
