// Display helpers for the Attendance pages, the same output as the standalone app (lib/format.ts)
// and the CI3 screens.

export const ATT_BREADCRUMB = Object.freeze(['Human resources', 'Attendance'])

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

/** Empty values render as an em dash. */
export const display = (value) =>
  value === null || value === undefined || value === '' ? '—' : String(value)

/** '2024-03-01' → '01 Mar 2024'; anything else is shown as stored. */
export function formatIsoDate(value) {
  if (!value) return '—'
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return value
  return DATE_FORMAT.format(new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])))
}

/** "Monday" for a YYYY-MM-DD date (CI3 Attendance Day). */
export function weekdayName(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '')
  if (!match) return '—'
  return new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])).toLocaleDateString('en-US', {
    weekday: 'long',
    timeZone: 'UTC',
  })
}

/** CI3 number_format: thousands separators, fixed decimals. */
export const numberFormat = (value, decimals = 0) =>
  (Number.isFinite(value) ? value : 0).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })

const pad = (n) => String(n).padStart(2, '0')
/** Local calendar date as YYYY-MM-DD. */
export const toIsoDate = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

const PAYROLL_PERIOD_START_DAY = 21
/** The payroll period ending this month: the 21st of last month to the 20th of this month. */
export function payrollPeriodEndingThisMonth(date = new Date()) {
  const year = date.getFullYear()
  const month = date.getMonth()
  return {
    from: toIsoDate(new Date(year, month - 1, PAYROLL_PERIOD_START_DAY)),
    to: toIsoDate(new Date(year, month, PAYROLL_PERIOD_START_DAY - 1)),
  }
}

/** The 1st of this month to today (CI3 Alerts default range). */
export function monthToDate(date = new Date()) {
  return {
    from: toIsoDate(new Date(date.getFullYear(), date.getMonth(), 1)),
    to: toIsoDate(date),
  }
}

/** `<prefix>_YYYYMMDD_HHMMSS.csv`, the CI3 export file name. */
export function csvFileName(prefix, date = new Date()) {
  const stamp =
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  return `${prefix}_${stamp}.csv`
}

/** "HH:MM" → minutes, anything else → null (CI3 parseTimeToMinutes). */
export function minutes(value) {
  const [h, m] = String(value ?? '').split(':')
  if (m === undefined) return null
  const hours = parseInt(h, 10)
  const mins = parseInt(m, 10)
  return Number.isNaN(hours) || Number.isNaN(mins) ? null : hours * 60 + mins
}

/** True when time `a` is later than time `b` (both "HH:MM"). */
export function isAfter(a, b) {
  const x = minutes(a)
  const y = minutes(b)
  return x !== null && y !== null && x > y
}

/** Saves a downloaded Blob under `filename` (same-origin object URL, revoked afterwards). */
export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
