import { plural } from '../../ehFormat.js'

export const JOB_LABEL = Object.freeze({
  'sync-hcm': 'Employees and payees',
  'sync-coa': 'Chart of accounts',
  'sync-trips-quickpays': 'Business trips and Quick Pays',
  'sync-rates': 'Exchange rates',
  'send-invoices': 'Send invoices (automatic mode)',
  'poll-invoice-status': 'Invoice and payment status',
})
export const INTERFACE_LABEL = Object.freeze({
  'INT-01': 'Employees, assignment and business unit',
  'INT-02': 'Supervisor hierarchy',
  'INT-03': 'Default expense account',
  'INT-04': 'Chart of accounts values',
  'INT-05a': 'Business trips (absences)',
  'INT-05b': 'Quick Pays (payroll)',
  'INT-06': 'Daily corporate rates',
  'INT-07': 'Payee and bank ready flag',
  'INT-08': 'Payables invoice',
  'INT-09': 'Invoice and payment status',
})
export const DIRECTION = Object.freeze({
  IN: { label: 'From Oracle Fusion', icon: 'download' },
  OUT: { label: 'To Oracle Fusion', icon: 'upload' },
})
export const STATUS = Object.freeze({
  OK: { label: 'OK', tone: 'ok' },
  ERROR: { label: 'Error', tone: 'bad' },
  RETRYING: { label: 'Retrying', tone: 'warn' },
  RUNNING: { label: 'Running', tone: 'warn' },
  SKIPPED: { label: 'Skipped', tone: undefined },
})
export const LOG_STATUSES = Object.freeze(['OK', 'ERROR', 'RETRYING'])

/** The API's schedule text ("01:30" or "hourly 07:00–20:00") as a phrase. */
export const scheduleText = (at) =>
  `${/^\d/.test(at) ? `Daily at ${at}` : at.charAt(0).toUpperCase() + at.slice(1)}, Riyadh time`

/** 850 ms, 12 s, 3 min 20 s. */
export function fmtDuration(ms) {
  if (ms === null || ms === undefined) return ''
  if (ms < 1000) return `${ms} ms`
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds} s`
  return `${Math.floor(seconds / 60)} min${seconds % 60 ? ` ${seconds % 60} s` : ''}`
}

/** "24 read, 3 changed"; empty when the run counted nothing. */
export const rowsText = (run) =>
  run?.rowsRead === null || run?.rowsRead === undefined
    ? ''
    : `${run.rowsRead} read, ${run.rowsChanged ?? 0} changed`

/** The message after "Run now": { kind, message, title? } of a finished run. */
export function runResult(run) {
  const job = JOB_LABEL[run.jobName] ?? run.jobName
  if (run.status === 'OK')
    return {
      kind: 'success',
      message: `${job}: ${plural(run.rowsRead ?? 0, 'row')} read, ${run.rowsChanged ?? 0} changed.`,
    }
  if (run.status === 'SKIPPED') return { kind: 'info', message: `${job} is already running.` }
  return {
    kind: 'error',
    title: `${job} failed`,
    message: `No data was changed. ${run.errorText ?? ''}`.trim(),
  }
}

export const callText = (entry) => [entry.httpMethod, entry.url].filter(Boolean).join(' ')
export const httpText = (entry) =>
  [
    entry.httpStatus,
    entry.retries > 0 && plural(entry.retries, 'retry', 'retries'),
    fmtDuration(entry.durationMs),
  ]
    .filter(Boolean)
    .join(' · ')

export function filterLog(entries, search) {
  const term = search.trim().toLowerCase()
  if (!term) return entries
  return entries.filter((entry) =>
    [
      entry.interface,
      INTERFACE_LABEL[entry.interface],
      callText(entry),
      entry.refType,
      entry.refId,
      entry.status,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(term),
  )
}

/** A logged body for reading: JSON on several lines, anything else (or cut-off JSON) as it is. */
export function payloadText(body) {
  if (typeof body !== 'string') return JSON.stringify(body, null, 2)
  try {
    return JSON.stringify(JSON.parse(body), null, 2)
  } catch {
    return body
  }
}
