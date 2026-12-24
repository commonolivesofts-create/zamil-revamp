// Pure helpers of the Attendance Card, processing and Payroll File pages (client-side checks with
// the CI3 messages; the server repeats every rule). Kept out of the component files for Fast Refresh
// and for the node tests.
/** CI3's department/employee value meaning "every department" / "every employee". */
export const ALL = 'ALL'
/** Upload limit (the server enforces the same). */
export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024

const DECIMAL = /^\d+(\.\d{1,2})?$/

/** CI3 dialog checks, in its order. */
export function validateProcess(values) {
  const errors = {}
  if (!values.department) errors.department = 'Please select department.'
  else if (values.department !== ALL && !values.employeeNumber)
    errors.employeeNumber = 'Please select employee.'
  if (!values.fromDate) errors.fromDate = 'Please select from date.'
  if (!values.toDate) errors.toDate = 'Please select to date.'
  if (values.fromDate && values.toDate && values.fromDate > values.toDate)
    errors.fromDate = 'From date must be less than or equal to to date.'
  return errors
}

/** Client check before sending (CI3 messages). */
export function checkUploadFile(file) {
  if (!file) return 'Please select a CSV or XLSX file.'
  if (!/\.(csv|xlsx)$/i.test(file.name ?? ''))
    return 'Only CSV and XLSX files are supported. Please save old XLS files as XLSX.'
  if (file.size > UPLOAD_MAX_BYTES) return 'File size must not exceed 10 MB.'
  return ''
}

/** CI3 showed overtime with toFixed(2). */
export const hours = (value) => {
  const n = Number(value)
  return value === null || value === undefined || value === '' || !Number.isFinite(n)
    ? '—'
    : n.toFixed(2)
}

/**
 * Fixed (parity report): CI3 pre-filled the raw Oracle text (".5", "4.2133…"), which its own
 * validation then rejected. Values are pre-filled as numbers with at most 2 decimals.
 */
export const amount = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? String(Math.round((n + Number.EPSILON) * 100) / 100) : '0'
}

export const totalDelay = (late, early) =>
  ((parseFloat(late) || 0) + (parseFloat(early) || 0)).toFixed(2)

/** CI3 save_adjustment checks (the server repeats them). */
export function validateAdjustment(values) {
  const errors = {}
  const rules = {
    late: 'Late must be a valid number.',
    early: 'Early must be a valid number.',
    totDelay: 'Total Delay must be a valid number.',
    overtimeHrs: 'Overtime Hours must be a valid number.',
  }
  for (const [key, message] of Object.entries(rules))
    if (!DECIMAL.test(String(values[key] ?? '').trim())) errors[key] = message
  if (!/^\d+$/.test(String(values.absenceWo ?? '').trim()))
    errors.absenceWo = 'Absence WO must be a whole number.'
  return errors
}
