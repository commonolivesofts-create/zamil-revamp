// Which sections of a form can be edited. In the CI3 forms each department filled its own
// section, decided by hard-coded names; phase 1 replaces those names with a demo role and
// phase 2 with real permissions. Pure.
export const ROLES = Object.freeze([
  Object.freeze({ code: 'TECHNICAL', name: 'Technical' }),
  Object.freeze({ code: 'PLANNING', name: 'Planning' }),
  Object.freeze({ code: 'PRODUCTION', name: 'Production' }),
  Object.freeze({ code: 'QUALITY', name: 'Quality' }),
  Object.freeze({ code: 'TOOL_ROOM', name: 'Tool room' }),
])
export const roleName = (code) => ROLES.find((role) => role.code === code)?.name ?? ''

// Section phases:
//   request     the requester's part: while the record is new, a draft or rejected;
//   department  a department's part: after the request is submitted;
//   open        any time before approval (Validation has no department ownership).
const PHASES = Object.freeze({
  request: ['NEW', 'DRAFT', 'REJECTED'],
  department: ['INPROCESS'],
  open: ['NEW', 'DRAFT', 'REJECTED', 'INPROCESS'],
})

export function canEditSection(section, status, role) {
  if (!PHASES[section.phase]?.includes(status ?? 'NEW')) return false
  return !section.owner || section.owner === role
}

// Why a section is read-only, in words.
export function sectionNote(section, status, role) {
  if (canEditSection(section, status, role)) return ''
  if (status === 'APPROVED') return 'Approved: read-only'
  if (section.phase === 'department' && status !== 'INPROCESS')
    return `${roleName(section.owner)} fills this after the request is submitted`
  if (section.phase === 'request' && status === 'INPROCESS') return 'Submitted: read-only'
  return section.owner ? `Filled by ${roleName(section.owner)}` : 'Read-only'
}

// What an in-process request waits for (see waitingOn in qtSpec.js), in form order.
const STAGES = Object.freeze({ RESULTS: 'Results', APPROVAL: 'Approval' })
export const waitingText = (code) => STAGES[code] ?? roleName(code)
export const waitingOptions = (spec) =>
  [
    ...new Set(
      spec.sections
        .filter((section) => section.phase !== 'request')
        .map((section) => section.owner ?? 'RESULTS'),
    ),
    'APPROVAL',
  ].map((value) => ({ value, label: waitingText(value) }))
