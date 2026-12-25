import { fmtDate } from '../../ehFormat.js'

export const ROLE_FIELDS = Object.freeze([
  'personId',
  'roleCode',
  'businessUnit',
  'startDate',
  'endDate',
])

/** CURRENT, UPCOMING (starts later) or ENDED on `today` (a Riyadh date). */
export const roleState = (assignment, today) =>
  assignment.current ? 'CURRENT' : assignment.startDate > today ? 'UPCOMING' : 'ENDED'

export const periodText = ({ startDate, endDate }) =>
  endDate ? `${fmtDate(startDate)} to ${fmtDate(endDate)}` : `From ${fmtDate(startDate)}`

const STATE_ORDER = ['CURRENT', 'UPCOMING', 'ENDED']

/** Holders of one role: current, starting later, ended; main holders before backups. */
export const holdersOf = (assignments, roleCode, { today, showEnded }) =>
  assignments
    .filter((row) => row.roleCode === roleCode)
    .map((row) => ({ ...row, state: roleState(row, today) }))
    .filter((row) => showEnded || row.state !== 'ENDED')
    .sort(
      (a, b) =>
        STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) ||
        Number(a.isBackup) - Number(b.isBackup) ||
        a.fullName.localeCompare(b.fullName),
    )

export function assignProblems({ person, startDate, endDate }) {
  const problems = {}
  if (!person) problems.personId = 'Choose an employee.'
  if (!startDate) problems.startDate = 'Choose a start date.'
  if (startDate && endDate && endDate < startDate)
    problems.endDate = 'The end date is before the start date.'
  return problems
}

export const assignBody = ({ person, roleCode, businessUnit, isBackup, startDate, endDate }) => ({
  personId: person.personId,
  roleCode,
  businessUnit: businessUnit || null,
  isBackup,
  startDate,
  endDate: endDate || null,
})

/** The scope select has no preset: covering every unit must be a choice. */
export const EVERY_UNIT = 'ALL'
export function scopeProblems({ person, businessUnit }) {
  const problems = {}
  if (!person) problems.personId = 'Choose an employee.'
  if (!businessUnit) problems.businessUnit = 'Choose a business unit, or all of them.'
  return problems
}
export const scopeBody = ({ person, businessUnit }) => ({
  personId: person.personId,
  businessUnit: businessUnit === EVERY_UNIT ? null : businessUnit,
})
