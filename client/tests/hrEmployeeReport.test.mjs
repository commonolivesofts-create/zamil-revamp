import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const sheet = () =>
  read('../src/features/hr/reports/employee-report/EmployeeReportPrintSheet.jsx')
const page = () => read('../src/features/hr/reports/employee-report/EmployeeReportPage.jsx')
const insight = () =>
  read('../src/features/hr/recruitment/shared/components/InsightReport.jsx')
const css = () => read('../src/styles/hr-employee-report-print.css')

test('employee report print: snapshot portal over all filtered rows, real panels only', () => {
  const p = page()
  const s = sheet()
  const i = insight()

  // The print path: the page receives the current filtered/sorted snapshot,
  // loads every matching row in order, recomputes the screen's own stats,
  // and prints only the redesigned portal sheet (released on afterprint).
  for (const needle of [
    'onPrint={handlePrint}',
    'loadAllRows(list',
    'pagination.total',
    'topOf(realOptions(',
    'startGroups(today)[0].items.map',
    'createPortal(',
    'zrv-hr-er-print-cover',
    'EmployeeReportPrintSheet',
    'hr-employee-report-print.css',
    "addEventListener('afterprint'",
    'row.employeeNumber',
    'row.contractorNumber',
    'row.productionSection',
    'row.jobTitle',
  ]) {
    assert.ok(p.includes(needle), `page must contain ${needle}`)
  }
  // InsightReport keeps its old behaviour unless a page opts in.
  assert.ok(i.includes('onPrint = null'), 'InsightReport onPrint must default to null')
  assert.ok(
    i.includes('onPrint ? onPrint({ query, sort }) : window.print()'),
    'InsightReport must fall back to window.print()',
  )

  // Stored report fields only, in the sheet's own mappings.
  for (const needle of [
    'headcount',
    'departments',
    'contractors',
    'breakdownItems',
    'row.employeeNumber',
    'row.name',
    'row.division',
    'row.department',
    'row.productionSection',
    'row.jobTitle',
    'row.contractorName',
    'row.contractorNumber',
    'row.startDate',
    'row.endDate',
    'row.status',
    'Generated on:',
    'ZAMIL DIGITALIZATION / HUMAN RESOURCES',
    'O.activeShare(percent(active, total))',
  ]) {
    assert.ok(s.includes(needle), `sheet must contain ${needle}`)
  }
  // Reference-only panels/fields and sample values must never be invented.
  for (const banned of [
    'Male',
    'Female',
    'Joiners',
    'Resignations',
    'Promotions',
    'Terminations',
    'Top Nationalities',
    'Nationality',
    'Demographics',
    'Attrition',
    'Average Salary',
    'Salary',
    'Contract Type',
    'ZPL-EMP',
    'MOHAMMED HUSSAIN',
    'SHAHID AHMED',
    '1,286',
    '01 / 04',
    '1,012',
  ]) {
    assert.ok(!s.includes(banned), `print sheet must not contain ${banned}`)
    assert.ok(!p.includes(banned), `page must not contain ${banned}`)
  }

  const c = css()
  for (const needle of [
    '@page employee-report',
    'counter(page)',
    'counter(pages)',
    'body:has(.zrv-hr-er-print-cover)',
    'visibility: visible !important',
    'break-inside: avoid',
    '.zrv-hr-er-print-cover {\n  display: none !important;',
  ]) {
    assert.ok(c.includes(needle), `print CSS must contain ${needle}`)
  }
})
