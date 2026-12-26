// Which sections of a form can be edited. The server decides for a saved record
// (`record.editable`); here is only the rule for a new one and the wording. Pure.
export const OWNERS = Object.freeze({
  TECHNICAL: 'Technical',
  PLANNING: 'Planning',
  PRODUCTION: 'Production',
  QUALITY: 'Quality',
})
export const ownerName = (code) => OWNERS[code] ?? ''

// Section phases: `request` before submission, `department` during approval, `open` both.
export function editableKeys(spec, record, { canCreate = false, canUpdate = false } = {}) {
  if (record) return canUpdate ? record.editable : []
  if (!canCreate) return []
  return spec.sections
    .filter((section) => section.phase !== 'department')
    .map((section) => section.key)
}

// Why a section is read-only, in words ('' when it can be edited).
export function sectionNote(section, record, keys) {
  if (keys.includes(section.key)) return ''
  const status = record?.status
  if (record?.legacy) return 'Read-only'
  if (status === 'APPROVED') return 'Approved: read-only'
  if (status === 'INPROCESS') {
    if (section.phase === 'request') return 'Submitted: read-only'
    return section.owner
      ? `Filled by ${ownerName(section.owner)} at approval`
      : 'Filled during approval'
  }
  return section.phase === 'department'
    ? `${ownerName(section.owner)} fills this after the request is submitted`
    : 'Read-only'
}

// What an in-process request waits for (computed by the server), in form order.
const STAGES = Object.freeze({ RESULTS: 'Results', APPROVAL: 'Approval' })
export const waitingText = (code) => STAGES[code] ?? ownerName(code)
export const waitingOptions = (spec) =>
  [
    ...new Set(
      spec.sections
        .filter((section) => section.phase !== 'request')
        .map((section) => section.owner ?? 'RESULTS'),
    ),
    'APPROVAL',
  ].map((value) => ({ value, label: waitingText(value) }))
