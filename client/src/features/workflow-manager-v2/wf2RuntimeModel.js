// Approvals portal (E2): business labels for request and level states, decisions and history
// entries. Pure JavaScript so Node-native tests load it.

export const REQUEST_STATUS_LABELS = Object.freeze({
  IN_PROCESS: 'In approval',
  RETURNED: 'Returned for correction',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  WITHDRAWN: 'Withdrawn by requester',
  SUPERSEDED: 'Resubmitted as a new round',
})
export const REQUEST_STATUS_TONES = Object.freeze({
  IN_PROCESS: 'warn',
  RETURNED: 'warn',
  APPROVED: 'good',
  REJECTED: 'bad',
  CANCELLED: 'neutral',
  WITHDRAWN: 'neutral',
  SUPERSEDED: 'neutral',
})
export const STAGE_STATUS_LABELS = Object.freeze({
  PENDING: 'Waiting',
  ACTIVE: 'Now',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  RETURNED: 'Returned',
  SKIPPED: 'Skipped',
  CANCELLED: 'Not needed',
})
/** Why a level was skipped, in words. */
export const describeSkip = (reason) =>
  reason === 'NO_SUPERVISOR' ? 'there is no such manager' : 'same approver as the level before'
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
  REASSIGN:
    'Move this task to another person at the same level. They act on behalf of the original approver.',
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

const FORM_STATUS = {
  IN_PROCESS: 'in approval',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  RETURNED: 'returned',
  CANCELLED: 'cancelled',
  WITHDRAWN: 'back to draft (withdrawn)',
}

/** One history entry as a sentence ("Approved by Manager User"). */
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
      return `Level skipped: ${describeSkip(action.detail?.reason)}${level}`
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
    case 'RESUBMITTED_AS_NEW_ROUND':
      return `Corrected and submitted again${by} — approval starts again from the first level`
    case 'REQUEST_CANCELLED':
      return `Request cancelled${by}${action.detail?.byAdministrator ? ' (administrator)' : ''}`
    case 'REQUEST_WITHDRAWN':
      return `Request withdrawn${by}`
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
  if (commentRequired.includes(action) && !comment.trim())
    return 'A comment is required for this action.'
  if (comment.length > 4000) return 'The comment can be at most 4000 characters.'
  return null
}

/**
 * The decisions of the panel that need a comment, in words ("reject or return for correction"),
 * or null. Transfers (Forward, Reassign) are left out: their own dialog asks for the comment.
 */
export function commentHint(task) {
  const words = task.commentRequired
    .filter((a) => task.decisions.includes(a) && DECISION_LABELS[a])
    .map((a) => DECISION_LABELS[a].toLowerCase())
  return words.length ? words.join(' or ') : null
}

/** A CSV export as a file the browser saves (the text already carries a byte-order mark). */
export function csvBlob(csv) {
  return new Blob([csv], { type: 'text/csv;charset=utf-8' })
}

const ACTION_TONES = {
  good: ['APPROVED', 'STAGE_APPROVED', 'REQUEST_APPROVED', 'RFI_ANSWERED'],
  bad: ['REJECTED', 'STAGE_REJECTED', 'REQUEST_REJECTED', 'REQUEST_CANCELLED', 'TASK_ESCALATED'],
  warn: ['RETURNED', 'REQUEST_RETURNED', 'RFI_REQUESTED', 'TASK_REMINDED', 'REQUEST_WITHDRAWN'],
  accent: ['SUBMITTED', 'RESUBMITTED', 'RESUBMITTED_AFTER_CORRECTION', 'RESUBMITTED_AS_NEW_ROUND'],
}

/** Colour of a history entry on the timeline: good, bad, warn, accent or neutral. */
export function actionTone(actionCode) {
  return (
    Object.keys(ACTION_TONES).find((tone) => ACTION_TONES[tone].includes(actionCode)) ?? 'neutral'
  )
}

const listNames = (names) =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

/**
 * Where a request stands and who has to act, for the banner on the request page:
 * { tone, icon, title, detail, dueAt, overdue, at }. `now` (ms) is passed in for tests.
 */
export function requestNow(request, now = Date.now()) {
  const total = request.stages.reduce((max, s) => Math.max(max, s.stageNo), 0)
  switch (request.status) {
    case 'APPROVED':
      return {
        tone: 'good',
        icon: 'circle-check',
        title: 'Approved',
        detail: 'Every level approved. The form was updated.',
        at: request.completedAt,
      }
    case 'REJECTED':
      return {
        tone: 'bad',
        icon: 'circle-x',
        title: 'Rejected',
        detail: 'The request ended at a rejection.',
        at: request.completedAt,
      }
    case 'CANCELLED':
      return {
        tone: 'neutral',
        icon: 'circle-slash',
        title: 'Cancelled',
        detail: 'All waiting approvals were stopped.',
        at: request.completedAt,
      }
    case 'RETURNED':
      return {
        tone: 'warn',
        icon: 'undo-2',
        title: 'Returned for correction',
        detail: `Waiting for ${request.requesterName ?? 'the requester'} to correct it and submit again.`,
      }
    default: {
      const stage = request.stages.findLast((s) => s.status === 'ACTIVE')
      const open = stage
        ? request.tasks.filter((t) => t.stageId === stage.stageId && t.status === 'OPEN')
        : []
      const names = [...new Set(open.map((t) => t.holderName ?? t.originalNumber).filter(Boolean))]
      const rfi = (request.rfis ?? []).find((q) => q.status === 'OPEN')
      const due =
        open
          .map((t) => t.dueAt)
          .filter(Boolean)
          .sort()[0] ?? null
      const where = stage ? `${stage.levelName} · level ${stage.stageNo} of ${total}` : ''
      if (rfi) {
        return {
          tone: 'warn',
          icon: 'message-circle-question',
          title: `Waiting for information from ${rfi.askedToName ?? 'a colleague'}`,
          detail: `${rfi.askedByName ?? 'An approver'} asked a question${where ? ` · ${where}` : ''}.`,
        }
      }
      return {
        tone: 'accent',
        icon: 'hourglass',
        title: names.length ? `Waiting for ${listNames(names)}` : 'In approval',
        detail: where,
        dueAt: due,
        overdue: Boolean(due && Date.parse(due) < now),
      }
    }
  }
}

/**
 * The people of one level for the journey: its tasks (holder, on whose behalf, state), or —
 * before the level starts — the approvers resolved at submission.
 */
export function stagePeople(request, stage) {
  const tasks = request.tasks.filter((t) => t.stageId === stage.stageId)
  if (tasks.length) {
    return tasks.map((t) => ({
      key: t.taskId,
      task: t,
      name: t.holderName ?? t.originalNumber ?? 'Approver',
      forName:
        t.originalName && t.holderName && t.originalName !== t.holderName ? t.originalName : null,
      state: t.status === 'OPEN' ? 'waiting' : (t.outcome ?? 'CLOSED'),
    }))
  }
  const original = request.originalHierarchy[stage.stageNo - 1]
  return (original?.approvers ?? []).map((p, i) => ({
    key: `${stage.stageId}:${i}`,
    task: null,
    name: p.fullName ?? p.employeeNumber,
    forName: null,
    state: 'planned',
  }))
}
