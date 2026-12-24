import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dashboardView, dayRate, shortDay } from '../src/features/attendance/attDashboard.js'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('attendance dashboard: a payload without figures gives dashes and empty lists, never zeros', () => {
  assert.equal(dashboardView(undefined), undefined, 'still loading')
  const view = dashboardView({})
  for (const key of [
    'coverage',
    'totalEmployees',
    'overtimeHours',
    'lateHours',
    'absentDays',
    'presentPerDay',
    'lowDays',
    'departmentCount',
  ])
    assert.equal(view[key], null, key)
  for (const key of ['trend', 'absenceTypes', 'topOvertime', 'topLate', 'departments'])
    assert.deepEqual(view[key], [], key)
  assert.deepEqual(view.period, {})
})

test('attendance dashboard: the figures of a full payload', () => {
  const view = dashboardView({
    process: { coverage: 88, processedEmployees: 147, assignedEmployees: 168 },
    totalEmployees: 168,
    exceptions: { lateMinutes: 90, absentDays: 0 },
    departments: [{ department: 'A', employeeCount: 3 }],
    trend: [
      { date: '2026-10-21', present: 9, onLeave: 1, absent: 0 },
      { date: '2026-10-22', present: 5, onLeave: 0, absent: 5 },
    ],
  })
  assert.equal(view.lateHours, 1.5)
  assert.equal(view.absentDays, 0, 'a real zero stays a zero')
  assert.equal(view.presentPerDay, 7)
  assert.equal(view.lowDays, 1)
  assert.equal(view.departmentCount, 1)
  assert.equal(dayRate(view.trend[0]), 90)
  assert.equal(shortDay({ date: '2026-10-21', label: '21 Oct 2026' }), '21 Oct')
  assert.equal(shortDay({ date: '', label: 'n/a' }), 'n/a')
})

test('daily attendance: without the punches the cards show a dash and the page says why', () => {
  const page = read('../src/features/attendance/pages/AttDailyAttendancePage.jsx')
  assert.match(page, /data && !data\.ebsAvailable \? \(\s*<NotCounted \/>/)
  assert.match(page, /text=\{notice\}/)
})

test('attendance reports: own type face and column sizing only for the att- variants', () => {
  const css = read('../src/styles/attendance.css')
  const report = read('../src/features/hr/recruitment/shared/components/InsightReport.jsx')
  assert.match(css, /\.zrv-ir\[class\*='zrv-hr--att-'\] \.zrv-ir-num \{\s*font: inherit;/)
  assert.match(report, /const contentSized = variant\?\.startsWith\('att-'\)/)
  assert.match(read('../src/styles/hr-insight-report.css'), /\.zrv-ir-num \{[^}]*monospace/)
})
