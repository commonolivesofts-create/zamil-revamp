import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('employee report is the CI3 HR employee master report with no contractor data', () => {
  const page = read('../src/features/hr/reports/employee-report/EmployeeReportPage.jsx')
  const text = read('../src/features/hr/recruitment/shared/text/employeeReportText.js')
  const registry = read('../src/config/registry/modules/hrForms.module.js')
  const router = read('../src/app/router.jsx')
  const service = read('../src/features/hr/recruitment/shared/hrRecruitmentService.js')

  // The CI3 reports/employee screen (XX_DIGI_EMP_MASTER) is the Employee report.
  assert.match(page, /service\.employeeReport\(/)
  assert.match(page, /TO_DEPARTMENT|departmentName/)
  assert.match(page, /className="zrv-ir-table zrv-report-table"/, 'the shared report table')
  assert.match(page, /className="zrv-hr zrv-hr--report zrv-ir"/, 'shares the insight-report tokens')
  assert.match(page, /className="zrv-ir-tablewrap"/, 'the shared table wrapper')
  assert.match(page, /chevrons-up-down/, 'the shared sort indicator')
  assert.doesNotMatch(page, /zrv-hr-rp-senior|zrv-hr-rp-gone/, 'no per-row highlight tints')
  assert.doesNotMatch(page, /hrRecruitmentDemo|demo=/, 'real database data only')
  assert.match(service, /reports: createReportService\(\{ client \}\)/, 'report uses the API client')
  assert.doesNotMatch(service, /onboardingClient|selectClient|hrRecruitmentDemo/)
  assert.match(text, /title: 'Employee report'/)
  assert.match(registry, /id: 'hr-employee-report',\s*path: '\/hr\/reports\/employee'/)
  assert.match(router, /path: 'hr\/reports\/employee',\s*handle: \{ routeId: 'hr-employee-report' \}/)

  // No contractor column, filter, card, lookup, service call or report route remains. The
  // Attendance module's own Contractors pages (hr/attendance/contractors...) are not HR reports.
  const hrRouter = router.replace(
    /\bAttContractor\w*|'hr\/attendance\/contractors[^']*'|'att-contractor[^']*'/g,
    '',
  )
  for (const source of [page, text, hrRouter, service]) {
    assert.equal(/contractor/i.test(source), false)
  }
  assert.match(registry, /code: 'EMPLOYEE_REPORT'[\s\S]*?id: 'hr-employee-report'/)
  assert.equal(/contractor-employees/.test(registry), false)
  assert.equal(/path: '\/hr\/reports\/periodwise-employees'/.test(registry), false)
  assert.equal(/hr\/reports\/periodwise-employees/.test(router), false)
  assert.equal(existsSync(new URL('../src/features/hr/reports/employee-report/EmployeeReportPage.jsx', import.meta.url)), true)
  assert.equal(
    existsSync(new URL('../src/features/hr/reports/employee-report/EmployeeReportPrintSheet.jsx', import.meta.url)),
    false,
  )
})
