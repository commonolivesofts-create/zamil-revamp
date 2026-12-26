import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  APPROVAL_ROLES,
  DIVISION_LABEL,
  MAX_WORK_ASSIGNMENT_BYTES,
  OVERTIME,
  approvalLabel,
  fromRecord,
  isIsoDate,
  lineDuplicate,
  lineIssues,
  lineProblem,
  snapshot,
  statusLabel,
  toPayload,
} from '../src/features/production-planning/overtime/overtimeRequisition.js'

const line = (overrides = {}) => ({
  key: 'k',
  employeeNumber: '1001',
  name: 'Sample Employee',
  department: 'Production',
  jobAssignment: 'Operator',
  workAssignment: 'Line changeover',
  date: '2026-12-26',
  ...overrides,
})

test('the form uses its own path and RBAC resource', () => {
  assert.equal(OVERTIME.base, '/production-planning/overtime-requisition')
  assert.equal(OVERTIME.resource, 'PRODUCTION_PLANNING.OVERTIME_REQUISITION')
  assert.equal(DIVISION_LABEL.AAP, 'AAP BU')
  assert.equal(DIVISION_LABEL.PKG, 'PKG BU')
})

test('a complete line has no issues', () => {
  const [issues] = lineIssues([line()])
  assert.deepEqual(issues, { employeeNumber: '', workAssignment: '', date: '' })
  assert.equal(lineProblem(issues), '')
})

test('employee, work assignment and date are required', () => {
  const [issues] = lineIssues([line({ employeeNumber: '', workAssignment: '   ', date: '' })])
  assert.ok(issues.employeeNumber)
  assert.ok(issues.workAssignment)
  assert.ok(issues.date)
  assert.equal(lineProblem(issues), issues.employeeNumber)
})

test('work assignment is limited to 500 bytes', () => {
  const ok = 'a'.repeat(MAX_WORK_ASSIGNMENT_BYTES)
  assert.equal(lineIssues([line({ workAssignment: ok })])[0].workAssignment, '')
  assert.ok(lineIssues([line({ workAssignment: `${ok}a` })])[0].workAssignment)
  // Multi-byte characters count by their UTF-8 size.
  assert.ok(lineIssues([line({ workAssignment: 'é'.repeat(251) })])[0].workAssignment)
})

test('dates must be real calendar dates in YYYY-MM-DD form', () => {
  assert.equal(isIsoDate('2026-02-28'), true)
  for (const value of ['2026-02-30', '26-12-2026', '2026/12/26', '', null, undefined])
    assert.equal(isIsoDate(value), false, String(value))
  assert.ok(lineIssues([line({ date: '2026-13-01' })])[0].date)
})

test('the same employee may be listed once per date', () => {
  const issues = lineIssues([
    line(),
    line({ key: 'b' }),
    line({ key: 'c', date: '2026-12-27' }),
    line({ key: 'd', employeeNumber: '1002' }),
    line({ key: 'e', employeeNumber: ' 1001 ' }),
  ])
  assert.equal(lineProblem(issues[0]), '')
  assert.ok(lineDuplicate(issues[1]))
  assert.equal(lineProblem(issues[2]), '')
  assert.equal(lineProblem(issues[3]), '')
  assert.ok(lineDuplicate(issues[4]))
  assert.equal(lineDuplicate(issues[0]), false)
})

test('the payload sends only the contract fields, trimmed', () => {
  assert.deepEqual(toPayload('AAP', [line({ employeeNumber: ' 1001 ', workAssignment: ' x ' })]), {
    division: 'AAP',
    lines: [{ employeeNumber: '1001', workAssignment: 'x', date: '2026-12-26' }],
  })
})

test('the dirty snapshot ignores auto-filled details and line keys', () => {
  const before = snapshot('PKG', [line()])
  assert.equal(snapshot('PKG', [line({ key: 'other', name: 'Changed' })]), before)
  assert.notEqual(snapshot('AAP', [line()]), before)
  assert.notEqual(snapshot('PKG', [line({ date: '2026-12-27' })]), before)
})

test('a saved record becomes editable lines; an empty one starts with one blank line', () => {
  const lines = fromRecord({
    lines: [
      {
        line: 1,
        employeeNumber: 1001,
        name: 'Sample Employee',
        workAssignment: 'x',
        date: '2026-12-26',
      },
    ],
  })
  assert.equal(lines.length, 1)
  assert.equal(lines[0].employeeNumber, '1001')
  assert.equal(lines[0].department, '')
  assert.ok(lines[0].key)
  const blank = fromRecord(null)
  assert.equal(blank.length, 1)
  assert.equal(blank[0].employeeNumber, '')
})

test('CI3 approval panel and status labels', () => {
  assert.deepEqual(
    APPROVAL_ROLES.map(([, label]) => label),
    ['Production Manager', 'Operation Manager', 'Administration Manager'],
  )
  assert.equal(approvalLabel('Accept'), 'Accepted')
  assert.equal(approvalLabel('Reject'), 'Rejected')
  assert.equal(approvalLabel('Rejected'), 'Rejected')
  assert.equal(approvalLabel(null), 'Draft')
  assert.equal(approvalLabel(''), 'Draft')
  assert.equal(statusLabel('Inprocess'), 'In process')
  assert.equal(statusLabel('Accepted'), 'Approved')
  assert.equal(statusLabel('Draft'), 'Draft')
})
