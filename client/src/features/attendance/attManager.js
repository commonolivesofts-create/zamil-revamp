// Manager View rules (pure, so node tests can import it): what each figure and team row may say.
// Today's status and this period's late days and overtime come from the biometric punches. When
// the server could not read them (`ebsAvailable` is not true) it sends null for those; they are
// missing data, not zeros.
import { formatStoredDate, numberFormat } from './attFormat.js'

export const punchesAvailable = (data) => data?.ebsAvailable === true

const count = (value) => (Number.isFinite(value) ? value : 0)

/** The summary cards; `value: null` is "Not available". */
export function managerTiles(data) {
  const summary = data?.summary ?? {}
  const punches = punchesAvailable(data)
  const ofPunches = (value) => (punches ? count(value) : null)
  return [
    { key: 'team', label: 'Team Size', icon: 'users', value: count(summary.teamSize) },
    {
      key: 'present',
      label: 'Present Today',
      icon: 'user-check',
      value: ofPunches(summary.presentToday),
    },
    { key: 'late', label: 'Late Today', icon: 'clock', value: ofPunches(summary.lateToday) },
    { key: 'absent', label: 'Absent Today', icon: 'user-x', value: ofPunches(summary.absentToday) },
    {
      key: 'pending',
      label: 'Pending Approvals',
      icon: 'hourglass',
      value: count(summary.pendingApprovals),
    },
  ]
}

const TODAY_TONES = Object.freeze({
  present: 'good',
  late: 'warn',
  absent: 'bad',
  leave: 'neutral',
})

/** Today's status of a team member, or null when there are no punches to tell it from. */
export function todayOf(employee, punches) {
  const { key, label } = employee?.todayStatus ?? {}
  if (!punches || !label) return null
  return { label, tone: TODAY_TONES[key] ?? 'neutral' }
}

/**
 * CI3 "This Period" cell: absences first, then late days, then overtime, else 0. Without punches
 * only the absences (approved leave) are known, so the zero says what it counts.
 */
export function periodOf(employee, punches) {
  const absences = Math.trunc(count(employee?.periodAbsenceDays))
  if (absences > 0)
    return {
      kind: 'absence',
      text: `${numberFormat(absences)} ${absences === 1 ? 'absence' : 'absences'}`,
    }
  if (!punches) return { kind: 'none', text: '0 absences' }
  if (employee?.periodLateDays > 0)
    return { kind: 'late', text: `${numberFormat(employee.periodLateDays)} late days` }
  if (parseFloat(employee?.periodOvertimeHours || '0') > 0)
    return { kind: 'overtime', text: `${employee.periodOvertimeHours} OT hrs` }
  return { kind: 'none', text: '0' }
}

/** Rows a manager should notice among many zeros: absences this period or a pending request. */
export const needsAttention = (employee) =>
  Math.trunc(count(employee?.periodAbsenceDays)) > 0 || count(employee?.pendingCount) > 0

/** '01 Apr 2026 – 16 Apr 2026 · 12 days' (one date for a single day). */
export function requestDates({ leaveStartDate, leaveEndDate, totalDays }) {
  const from = formatStoredDate(leaveStartDate)
  const to = formatStoredDate(leaveEndDate)
  const range = from === to ? from : `${from} – ${to}`
  return totalDays ? `${range} · ${totalDays} ${Number(totalDays) === 1 ? 'day' : 'days'}` : range
}
