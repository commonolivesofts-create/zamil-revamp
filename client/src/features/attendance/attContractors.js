// Non-visual helpers of the Contractors and Contractor Employees pages (CI3 /contractor,
// /contractor/employees): option lists, form values and the client checks. The server repeats
// every rule with the CI3 messages (server/src/modules/attendance/contractors.validation.js).
// Pure (no React, no app aliases) so node tests can import it.

const requireFields = (values, labels) => {
  const errors = {}
  for (const [key, label] of Object.entries(labels)) {
    if (!String(values[key] ?? '').trim()) errors[key] = `The ${label} field is required.`
  }
  return errors
}

export const CONTRACTOR_STATUS_OPTIONS = Object.freeze([
  { value: 'Active', label: 'Active' },
  { value: 'Inactive', label: 'Inactive' },
])
/**
 * Divisions as XX_CON_EMPLOYEE_INFO stores them in ADW (Fusion business-unit ids). Rows with the
 * CI3 codes IBM (AAP BU) / Z3P (PKG BU) are the same two divisions: the server labels and filters
 * both forms.
 */
export const CONTRACTOR_DIVISIONS = Object.freeze([
  { value: '300000003618177', label: 'AAP BU' },
  { value: '300000003618190', label: 'PKG BU' },
])
const CI3_DIVISION = Object.freeze({ IBM: '300000003618177', Z3P: '300000003618190' })
/** The division list for a form: a stored CI3 code is kept as it is, under its division's name. */
export const divisionOptions = (stored) =>
  CONTRACTOR_DIVISIONS.map((option) =>
    option.value === CI3_DIVISION[stored] ? { ...option, value: stored } : option,
  )
export const CONTRACTOR_DEPARTMENTS = Object.freeze(
  ['Production', 'QC', 'Maintenance', 'W/H', 'Admin'].map((value) => ({ value, label: value })),
)
export const EMPLOYEE_FLAGS = Object.freeze([
  { key: 'ajeer', label: 'Ajeer' },
  { key: 'sfda', label: 'Sfda' },
  { key: 'blacklist', label: 'Blacklist' },
])

/** CI3 toggleProdDep: these departments have no production department (cleared, disabled). */
const NO_PROD_DEP = new Set(['QC', 'MAINTENANCE', 'W/H', 'ADMIN'])
export const prodDepDisabled = (department) =>
  NO_PROD_DEP.has(
    String(department ?? '')
      .trim()
      .toUpperCase(),
  )

/** The list, plus the stored value when the list does not have it (so an edit never drops it). */
export function withCurrentOption(options, value) {
  const current = String(value ?? '')
  if (!current || options.some((o) => o.value === current)) return options
  return [{ value: current, label: current }, ...options]
}

const NUMERIC = /^[-+]?[0-9]*\.?[0-9]+$/
const numericMessage = (label) => `The ${label} field must contain only numbers.`
const FORM_ERROR = 'Please correct the highlighted errors and try again.'
export { FORM_ERROR as CONTRACTOR_FORM_ERROR }

/* ---- Contractors ---- */

export const EMPTY_CONTRACTOR = Object.freeze({
  conNumber: '',
  conName: '',
  status: '',
  rate: '',
  startDate: '',
  endDate: '',
})

export const contractorToValues = (row) => ({
  conNumber: row.conNumber ?? '',
  conName: row.conName ?? '',
  status: row.status ?? '',
  rate: row.rate ?? '',
  startDate: row.startDate ?? '',
  endDate: row.endDate ?? '',
})

/** CI3 applyContractorValidationRules (client side). */
export function validateContractor(values) {
  const errors = requireFields(values, {
    conNumber: 'Contractor Number',
    conName: 'Contractor Name',
    status: 'Status',
  })
  const conNumber = String(values.conNumber ?? '').trim()
  if (!errors.conNumber && !/^\d+$/.test(conNumber))
    errors.conNumber = numericMessage('Contractor Number')
  const rate = String(values.rate ?? '').trim()
  if (rate && !NUMERIC.test(rate)) errors.rate = numericMessage('Rate')
  if (values.startDate && values.endDate && values.endDate < values.startDate)
    errors.endDate = 'End Date must be on or after Start Date.'
  return errors
}

/* ---- Contractor employees ---- */

export const EMPTY_EMPLOYEE = Object.freeze({
  division: CONTRACTOR_DIVISIONS[0].value,
  conNumber: '',
  conName: '',
  status: '',
  rate: '',
  employeeNumber: '',
  employeeName: '',
  iqamah: '',
  department: '',
  prodDep: '',
  job: '',
  jobTitle: '',
  directBossId: '',
  directBoss: '',
  place: '',
  replacement: '',
  startDate: '',
  endDate: '',
  ajeer: '',
  sfda: '',
  blacklist: '',
  remark: '',
})

export const employeeToValues = (row) => ({
  // CI3 pre-filled the list's label, which matched no option; the stored code is used.
  division: row.divisionCode ?? '',
  conNumber: row.conNumber ?? '',
  conName: row.conName ?? '',
  status: row.status ?? '',
  rate: row.rate ?? '',
  employeeNumber: row.employeeNumber ?? '',
  employeeName: row.employeeName ?? '',
  iqamah: row.iqamah ?? '',
  department: row.department ?? '',
  // CI3 fillForm ends with toggleProdDep(), which clears it for these departments.
  prodDep: prodDepDisabled(row.department) ? '' : (row.prodDep ?? ''),
  job: row.job ?? '',
  jobTitle: row.jobTitle ?? '',
  directBossId: row.directBossId ?? '',
  directBoss: row.directBoss ?? '',
  place: row.place ?? '',
  replacement: row.replacement ?? '',
  startDate: row.startDate ?? '',
  endDate: row.endDate ?? '',
  ajeer: row.ajeer === 'on' ? 'on' : '',
  sfda: row.sfda === 'on' ? 'on' : '',
  blacklist: row.blacklist === 'on' ? 'on' : '',
  remark: row.remark ?? '',
})

/**
 * CI3 fetchContractorForEmployeeForm: picking a contractor fills its name, status and rate;
 * clearing the pick clears all three; an unknown number leaves them as they are (null).
 */
export function contractorPatch(choices, conNumber) {
  if (!conNumber) return { conName: '', status: '', rate: '' }
  const contractor = (choices ?? []).find((c) => c.conNumber === conNumber)
  if (!contractor) return null
  return {
    conName: contractor.conName ?? '',
    status: contractor.status ?? '',
    rate: contractor.rate ?? '',
  }
}

/** CI3 applyEmployeeValidationRules (client side; the start date is required on the form). */
export function validateEmployee(values) {
  const errors = requireFields(values, {
    division: 'Division',
    conNumber: 'Contractor',
    status: 'Status',
    employeeName: 'Employee Name',
    startDate: 'Start Date',
  })
  for (const [key, label] of [
    ['rate', 'Rate'],
    ['replacement', 'Replacement #'],
  ]) {
    const value = String(values[key] ?? '').trim()
    if (value && !NUMERIC.test(value)) errors[key] = numericMessage(label)
  }
  return errors
}

/** The request body: the server assigns the employee number. */
export function employeeBody(values) {
  const body = { ...values }
  delete body.employeeNumber
  return body
}
