// Overtime Requisition Slip (CI3 OTR) — shared constants and pure helpers (unit-tested in
// tests/overtimeRequisition.test.mjs). Division labels are the material forms' business units.
import { DIVISION_LABEL } from '../disposalDraft.js'

export { DIVISION_LABEL }

export const OVERTIME = Object.freeze({
  base: '/production-planning/overtime-requisition',
  resource: 'PRODUCTION_PLANNING.OVERTIME_REQUISITION',
  title: 'Overtime Requisition Slip',
  short: 'Overtime Requisition',
  noun: 'overtime requisition',
  plural: 'overtime requisitions',
  icon: 'timer',
})

export const MAX_LINES = 100
export const MAX_WORK_ASSIGNMENT_BYTES = 500
export const DIVISIONS = Object.freeze(['AAP', 'PKG'])
export const STATUSES = Object.freeze(['Draft', 'Inprocess', 'Accepted', 'Rejected'])
export const STATUS_LABEL = Object.freeze({
  Draft: 'Draft',
  Inprocess: 'In process',
  Accepted: 'Approved',
  Rejected: 'Rejected',
})
export const statusLabel = (status) => STATUS_LABEL[status] ?? status ?? '—'

// CI3 approval panel (updateotr.php), in order.
export const APPROVAL_ROLES = Object.freeze([
  ['productionManager', 'Production Manager'],
  ['operationManager', 'Operation Manager'],
  ['adminManager', 'Administration Manager'],
])

// CI3: 'Accept' → "Accepted", 'Reject' → "Rejected", anything else → "Draft".
export function approvalLabel(value) {
  const text = String(value ?? '')
    .trim()
    .toLowerCase()
  if (text === 'accept' || text === 'accepted' || text === 'approved') return 'Accepted'
  if (text === 'reject' || text === 'rejected') return 'Rejected'
  return 'Draft'
}

export const newLine = () => ({
  key: globalThis.crypto.randomUUID(),
  employeeNumber: '',
  name: '',
  department: '',
  jobAssignment: '',
  workAssignment: '',
  date: '',
})

const utf8Bytes = (text) => new TextEncoder().encode(String(text ?? '')).length

export function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/**
 * Per-line field problems ('' when fine): { employeeNumber, workAssignment, date }.
 * The same employee may be listed on several dates, but only once per date.
 */
export function lineIssues(lines) {
  const seen = new Set()
  return lines.map((line) => {
    const employee = String(line.employeeNumber ?? '').trim()
    const work = String(line.workAssignment ?? '').trim()
    const issues = {
      employeeNumber: employee ? '' : 'Select an employee.',
      workAssignment: !work
        ? 'Enter the work assignment.'
        : utf8Bytes(work) > MAX_WORK_ASSIGNMENT_BYTES
          ? `Use ${MAX_WORK_ASSIGNMENT_BYTES} characters or fewer.`
          : '',
      date: !line.date
        ? 'Enter the overtime date.'
        : isIsoDate(line.date)
          ? ''
          : 'Enter a valid date.',
    }
    if (employee && isIsoDate(line.date)) {
      const key = `${employee}|${line.date}`
      if (seen.has(key)) issues.date = 'This employee is already listed for this date.'
      seen.add(key)
    }
    return issues
  })
}

export const lineProblem = (issues) =>
  issues.employeeNumber || issues.workAssignment || issues.date || ''

export const lineDuplicate = (issues) => issues.date.startsWith('This employee is already')

/** The save body of the API contract. */
export const toPayload = (division, lines) => ({
  division,
  lines: lines.map(({ employeeNumber, workAssignment, date }) => ({
    employeeNumber: String(employeeNumber).trim(),
    workAssignment: String(workAssignment).trim(),
    date,
  })),
})

/** Dirty-tracking fingerprint of what Save sends. */
export const snapshot = (division, lines) => JSON.stringify(toPayload(division, lines))

/** Draft lines from a saved record. */
export const fromRecord = (record) =>
  record?.lines?.length
    ? record.lines.map((line) => ({
        ...newLine(),
        employeeNumber: String(line.employeeNumber ?? ''),
        name: line.name ?? '',
        department: line.department ?? '',
        jobAssignment: line.jobAssignment ?? '',
        workAssignment: line.workAssignment ?? '',
        date: line.date ?? '',
      }))
    : [newLine()]
