// Employee Overtime Register (CI3 pmform Emp_overtime) — pure helpers for the report page:
// query parameters, number formatting, the footer totals row and the CSV (Excel) export columns.

export const OVERTIME_REGISTER_BASE = '/production-planning/overtime-register'
export const SOURCE_UNAVAILABLE = 'REPORT_SOURCE_UNAVAILABLE'
export const ALL = ''
export const PAGE_SIZE = 25
export const EXPORT_PAGE_SIZE = 500
export const EXPORT_MAX_PAGES = 40
export const MONTHS = Object.freeze([
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
])
export const MONTH_LABEL = Object.freeze({
  JAN: 'Jan',
  FEB: 'Feb',
  MAR: 'Mar',
  APR: 'Apr',
  MAY: 'May',
  JUN: 'Jun',
  JUL: 'Jul',
  AUG: 'Aug',
  SEP: 'Sep',
  OCT: 'Oct',
  NOV: 'Nov',
  DEC: 'Dec',
})

const isBlank = (value) => value === null || value === undefined || value === ''
const finite = (value) => !isBlank(value) && Number.isFinite(Number(value))

const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const hoursFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

/** Pay value / basic for display: 2 decimals with thousands separators ('' when missing). */
export const formatAmount = (value) => (finite(value) ? money.format(Number(value)) : '')
/** Overtime hours for display: up to 2 decimals ('' when missing). */
export const formatHours = (value) => (finite(value) ? hoursFormat.format(Number(value)) : '')
/** Plain number for spreadsheets: no thousands separators. */
const plain = (value, decimals) => (finite(value) ? Number(value).toFixed(decimals) : '')
const plainHours = (value) => (finite(value) ? String(Math.round(Number(value) * 100) / 100) : '')

export const currentYear = (now = new Date()) => now.getFullYear()

/** Validation message for the year input, or '' when it is a 4-digit year the API accepts. */
export function yearProblem(year) {
  const text = String(year ?? '').trim()
  if (!text) return 'Enter a year.'
  if (!/^\d{4}$/.test(text)) return 'Enter a 4-digit year, for example 2026.'
  const value = Number(text)
  if (value < 1990 || value > 2100) return 'Enter a year between 1990 and 2100.'
  return ''
}

/** API query for the chosen filters; 'All' payrolls / employees are simply omitted. */
export function reportParams({ payroll, employeeNumber, year }) {
  const params = { year: Number(String(year).trim()) }
  if (payroll) params.payroll = payroll
  if (employeeNumber) params.employeeNumber = employeeNumber
  return params
}

export const monthOf = (row, month) => row?.months?.find((item) => item.month === month) ?? {}

/** Footer row (server totals over the whole filtered set): Basic and each month's pay value. */
export function totalsRow(totals) {
  return {
    isTotal: true,
    basic: totals?.basic ?? 0,
    months: MONTHS.map((month) => ({
      month,
      hours: null,
      payValue: totals?.payValues?.[month] ?? 0,
    })),
  }
}

/** Sums Basic and the monthly pay values of the given rows (2 decimals), like the CI3 footer. */
export function sumTotals(rows) {
  const round = (value) => Math.round(value * 100) / 100
  const add = (pick) => round(rows.reduce((sum, row) => sum + (Number(pick(row)) || 0), 0))
  return {
    basic: add((row) => row.basic),
    payValues: Object.fromEntries(
      MONTHS.map((month) => [month, add((row) => monthOf(row, month).payValue)]),
    ),
  }
}

/** The 32 CI3 columns for the CSV export; the totals row fills only Basic and pay values. */
export const EXPORT_COLUMNS = Object.freeze([
  { label: '#', value: (row) => (row.isTotal ? '' : row.index) },
  {
    label: 'Organization Name',
    value: (row) => (row.isTotal ? 'Total' : (row.organizationName ?? '')),
  },
  { label: 'Year', value: (row) => (row.isTotal ? '' : (row.year ?? '')) },
  { label: 'Payroll Name', value: (row) => (row.isTotal ? '' : (row.payrollName ?? '')) },
  { label: 'Employee Number', value: (row) => (row.isTotal ? '' : (row.employeeNumber ?? '')) },
  { label: 'Full Name', value: (row) => (row.isTotal ? '' : (row.fullName ?? '')) },
  { label: 'Basic', value: (row) => plain(row.basic, 2) },
  ...MONTHS.flatMap((month) => [
    {
      label: `${MONTH_LABEL[month]} Hours`,
      value: (row) => (row.isTotal ? '' : plainHours(monthOf(row, month).hours)),
    },
    {
      label: `${MONTH_LABEL[month]} Pay Value`,
      value: (row) => plain(monthOf(row, month).payValue, 2),
    },
  ]),
  { label: 'CC', value: (row) => (row.isTotal ? '' : (row.costCenter ?? '')) },
])

/** Numbered data rows followed by the totals row, ready for the export columns. */
export const exportRows = (rows, totals) => [
  ...rows.map((row, index) => ({ ...row, index: index + 1 })),
  totalsRow(totals),
]

export const exportFileName = ({ year, payroll, employeeNumber }) =>
  ['overtime_register', year, payroll || 'all', employeeNumber || 'all']
    .map((part) => String(part).replace(/[^\w-]+/g, '_'))
    .join('_')
