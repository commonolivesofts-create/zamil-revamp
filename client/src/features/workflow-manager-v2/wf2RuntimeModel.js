// Approvals portal (E2): business labels for request and level states, decisions and history
// entries. Pure JavaScript so Node-native tests load it.

export const REQUEST_STATUS_LABELS = Object.freeze({
  IN_PROCESS: 'In approval',
  RETURNED: 'Returned for correction',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
})
export const REQUEST_STATUS_TONES = Object.freeze({
  IN_PROCESS: 'warn',
  RETURNED: 'warn',
  APPROVED: 'good',
  REJECTED: 'bad',
  CANCELLED: 'neutral',
})
export const STAGE_STATUS_LABELS = Object.freeze({
  PENDING: 'Waiting',
  ACTIVE: 'Now',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  RETURNED: 'Returned',
  SKIPPED: 'Skipped (same approver)',
  CANCELLED: 'Not needed',
})
export const STAGE_STATUS_TONES = Object.freeze({
  PENDING: 'neutral',
  ACTIVE: 'warn',
  APPROVED: 'good',
  REJECTED: 'bad',
  RETURNED: 'warn',
  SKIPPED: 'neutral',
  CANCELLED: 'neutral',
})

export const DECISION_LABELS = Object.freeze({
  APPROVE: 'Approve',
  REJECT: 'Reject',
  RETURN: 'Return for correction',
})
export const TRANSFER_LABELS = Object.freeze({ FORWARD: 'Forward', REASSIGN: 'Reassign' })
export const TRANSFER_HINTS = Object.freeze({
  FORWARD: 'Pass this task to a colleague at the same level. You no longer hold it afterwards.',
  REASSIGN: 'Move this task to another person at the same level. They act on behalf of the original approver.',
})
export const OUTCOME_LABELS = Object.freeze({
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  RETURNED: 'Returned',
  CLOSED: 'Not needed',
  FORWARDED: 'Forwarded',
  REASSIGNED: 'Reassigned',
})

export const WORKLIST_TAB_LABELS = Object.freeze({
  APPROVALS: 'My approvals',
  INFO_REQUESTED: 'Information requested from me',
  WAITING_INFO: 'Waiting for information',
  REQUESTS: 'My requests',
  FYI: 'For my information',
  HISTORY: 'Decided by me',
})

const FORM_STATUS = { IN_PROCESS: 'in approval', APPROVED: 'approved', REJECTED: 'rejected', RETURNED: 'returned', CANCELLED: 'cancelled' }

/** One history entry as a sentence ("Approved by Mahmood User"). */
export function describeAction(action) {
  const by = action.actorName ? ` by ${action.actorName}` : ''
  const level = action.detail?.level ? ` — ${action.detail.level}` : ''
  switch (action.actionCode) {
    case 'SUBMITTED':
      return `Submitted${by}`
    case 'RESUBMITTED':
      return `Resubmitted${by}`
    case 'STAGE_ACTIVATED':
      return `Level started${level}`
    case 'STAGE_SKIPPED':
      return `Level skipped: same approver as the level before${level}`
    case 'TASK_ASSIGNED':
      return `Assigned to ${action.toName ?? 'an approver'}`
    case 'FYI_ADDED':
      return `For information: ${action.toName ?? action.detail?.employeeNumber ?? 'a colleague'}`
    case 'APPROVED':
      return `Approved${by}`
    case 'REJECTED':
      return `Rejected${by}`
    case 'RETURNED':
      return `Returned for correction${by}`
    case 'STAGE_APPROVED':
      return `Level approved${level}`
    case 'STAGE_REJECTED':
      return `Level rejected${level}`
    case 'TASK_DELEGATED':
      return `Delegated to ${action.toName ?? 'a substitute'} (standing delegation)`
    case 'TASK_FORWARDED':
      return `Forwarded${by} to ${action.toName ?? 'a colleague'}`
    case 'TASK_REASSIGNED':
      return `Reassigned${by} to ${action.toName ?? 'a colleague'}${action.detail?.byAdministrator ? ' (administrator)' : ''}`
    case 'RFI_REQUESTED':
      return `Information requested${by} from ${action.toName ?? 'a colleague'}`
    case 'RFI_ANSWERED':
      return `Information provided${by}`
    case 'RFI_WITHDRAWN':
      return `Request for information withdrawn${by}`
    case 'RESUBMITTED_AFTER_CORRECTION':
      return `Corrected and submitted again${by}${level ? ` — continues at${level.replace(' —', '')}` : ''}`
    case 'REQUEST_CANCELLED':
      return `Request cancelled${by}${action.detail?.byAdministrator ? ' (administrator)' : ''}`
    case 'TASK_REMINDED':
      return `Reminder sent to ${action.toName ?? 'the approver'}`
    case 'TASK_ESCALATED':
      return `Escalated${action.detail?.to?.length ? ` to ${action.detail.to.join(', ')}` : ''}`
    case 'REQUEST_APPROVED':
      return 'Request approved'
    case 'REQUEST_REJECTED':
      return 'Request rejected'
    case 'REQUEST_RETURNED':
      return 'Request returned to the requester for correction'
    case 'STATUS_APPLIED':
      return `The form was set to ${FORM_STATUS[action.detail?.status] ?? 'its new status'}`
    default:
      return action.actionCode.toLowerCase().replaceAll('_', ' ')
  }
}

/** Client-side check before sending a decision (the server checks again). */
export function decisionProblem(action, comment, commentRequired) {
  if (commentRequired.includes(action) && !comment.trim()) return 'A comment is required for this action.'
  if (comment.length > 4000) return 'The comment can be at most 4000 characters.'
  return null
}

/** A CSV export as a file the browser saves (the text already carries a byte-order mark). */
export function csvBlob(csv) {
  return new Blob([csv], { type: 'text/csv;charset=utf-8' })
}
