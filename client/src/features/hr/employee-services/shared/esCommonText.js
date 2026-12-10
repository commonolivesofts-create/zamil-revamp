// Text shared by every employee-services screen: the breadcrumb and the common labels and
// formatters. Kept apart from the per-form text (hrEmployeeServicesText.js re-exports it), so
// the letter and simple forms that use only this do not download every form's text.

export const money = (value) =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(
    Number(value) || 0,
  )
export const signed = (value, format = money) =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${format(Math.abs(value))}`

export const EMPLOYEE_SERVICES_BREADCRUMB = Object.freeze(['Human resources', 'Employee Services'])

export const ES_COMMON_TEXT = Object.freeze({
  breadcrumb: Object.freeze(['Human resources', 'Talent Management']),
  performanceBreadcrumb: Object.freeze(['Human resources', 'Performance']),
  money,
  signed,
  sr: (value) => `${money(value)} SR`,
  home: 'Home',
  save: 'Save draft',
  print: 'Print',
  saving: 'Saving…',
  notSelected: 'Not selected',
  select: 'Select',
  generated: 'Generated automatically',
  fillsFromEmployee: 'Fills from employee',
  noChange: 'No change',
  changed: 'Changed',
  reset: (label) => `Reset ${label} to current`,
  resetTitle: 'Reset to current',
  chooseEmployeeFirst: 'Choose the employee first',
  searchingEmployees: 'Search by employee number or name',
  reviewProblems: (count) =>
    count === 1 ? 'One item needs attention.' : `${count} items need attention.`,
  counter: (length, max) => `${length} / ${max}`,
  // Step hints of the compact forms: progress instead of a description.
  step: Object.freeze({
    done: 'Done',
    open: 'To do',
    changed: (count) => `${count} changed`,
    rated: (count, total) => `${count}/${total} rated`,
    files: (count) => (count === 1 ? '1 file' : `${count} files`),
  }),
  status: Object.freeze({
    NEW: 'New',
    DRAFT: 'Draft',
    INPROCESS: 'In process',
    SUBMITTED: 'Submitted',
    APPROVED: 'Approved',
    REJECTED: 'Rejected',
  }),
  approval: Object.freeze({
    DRAFT: 'After submit',
    PENDING: 'Pending',
    WAITING: 'Waiting',
    APPROVED: 'Approved',
    REJECTED: 'Rejected',
  }),
  list: Object.freeze({
    all: 'All',
    statusLabel: 'Status',
    shown: (count) => `${count} shown`,
    found: (count) => `${count} found`,
    sortBy: (label) => `Sort by ${label}`,
    empty: 'No records match.',
    open: (number) => `Open ${number}`,
  }),
  uploadNote: 'The personal status API does not support document uploads yet.',
})
