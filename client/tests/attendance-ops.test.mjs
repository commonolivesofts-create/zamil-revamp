import test from 'node:test'
import assert from 'node:assert/strict'
import {
  amount,
  checkUploadFile,
  hours,
  totalDelay,
  UPLOAD_MAX_BYTES,
  validateAdjustment,
  validateProcess,
} from '../src/features/attendance/attOps.js'
import {
  EMPTY_FEATURE_FILTERS,
  FEATURE_GROUPS,
  filterFeatures,
  summarize,
} from '../src/features/attendance/functionFeatureCatalogue.js'

test('attendance ops: process dialog checks use the CI3 messages', () => {
  assert.deepEqual(validateProcess({ department: '', fromDate: '', toDate: '' }), {
    department: 'Please select department.',
    fromDate: 'Please select from date.',
    toDate: 'Please select to date.',
  })
  assert.deepEqual(
    validateProcess({
      department: 'IT',
      employeeNumber: '',
      fromDate: '2026-02-01',
      toDate: '2026-01-01',
    }),
    {
      employeeNumber: 'Please select employee.',
      fromDate: 'From date must be less than or equal to to date.',
    },
  )
  assert.deepEqual(
    validateProcess({
      department: 'ALL',
      employeeNumber: 'ALL',
      fromDate: '2026-01-01',
      toDate: '2026-01-31',
    }),
    {},
  )
})

test('attendance ops: upload file checks (type by name, 10 MB)', () => {
  assert.match(checkUploadFile(null), /select a CSV/)
  assert.match(checkUploadFile({ name: 'a.xls', size: 1 }), /Only CSV and XLSX/)
  assert.match(checkUploadFile({ name: 'a.csv', size: UPLOAD_MAX_BYTES + 1 }), /10 MB/)
  assert.equal(checkUploadFile({ name: 'A.XLSX', size: 100 }), '')
})

test('attendance ops: payroll values and adjustment checks', () => {
  assert.equal(hours('.5'), '0.50')
  assert.equal(hours(null), '—')
  assert.equal(amount('4.21333'), '4.21')
  assert.equal(amount('.5'), '0.5')
  assert.equal(amount('x'), '0')
  assert.equal(totalDelay('1.25', '2'), '3.25')
  assert.deepEqual(
    validateAdjustment({
      late: '1',
      early: '0',
      totDelay: '1',
      overtimeHrs: '2.5',
      absenceWo: '1',
    }),
    {},
  )
  assert.deepEqual(
    validateAdjustment({
      late: '-1',
      early: '1.234',
      totDelay: '1',
      overtimeHrs: '',
      absenceWo: '1.5',
    }),
    {
      late: 'Late must be a valid number.',
      early: 'Early must be a valid number.',
      overtimeHrs: 'Overtime Hours must be a valid number.',
      absenceWo: 'Absence WO must be a whole number.',
    },
  )
})

test('attendance ops: Function & Feature catalogue matches the CI3 counts and filters', () => {
  assert.deepEqual(summarize(FEATURE_GROUPS), { total: 35, existing: 16, proposed: 19, high: 24 })
  assert.equal(FEATURE_GROUPS.length, 7)
  const all = filterFeatures(FEATURE_GROUPS, EMPTY_FEATURE_FILTERS)
  assert.equal(all.flatMap((g) => g.features).length, 35)
  const proposedHigh = filterFeatures(FEATURE_GROUPS, {
    ...EMPTY_FEATURE_FILTERS,
    status: 'new',
    priority: 'high',
  })
  assert.ok(
    proposedHigh.every((g) => g.features.every((f) => f.status === 'new' && f.priority === 'high')),
  )
  assert.deepEqual(
    filterFeatures(FEATURE_GROUPS, { ...EMPTY_FEATURE_FILTERS, search: 'zzzz-none' }),
    [],
  )
})
