// My Delegations / delegation administration: labels, the editable draft, local date-time
// conversion and client-side checks (the server re-checks everything, including overlaps and
// cycles). Pure JavaScript so Node-native tests load it.
import { ACTION_LABELS } from './wf2DesignModel.js'

export { ACTION_LABELS }
export const DELEGATION_PHASES = Object.freeze(['ACTIVE', 'UPCOMING', 'EXPIRED', 'REVOKED'])
export const PHASE_LABELS = Object.freeze({
  ACTIVE: 'Active now',
  UPCOMING: 'Upcoming',
  EXPIRED: 'Ended',
  REVOKED: 'Revoked',
})
export const PHASE_TONES = Object.freeze({ ACTIVE: 'good', UPCOMING: 'warn', EXPIRED: 'neutral', REVOKED: 'neutral' })
export const SCOPE_LABELS = Object.freeze({ ALL: 'All forms', FORM: 'One form', WORKFLOW: 'One workflow' })
export const DEFAULT_ACTIONS = Object.freeze(['APPROVE', 'REJECT', 'RETURN', 'RFI'])

const pad = (n) => String(n).padStart(2, '0')

/** ISO instant → value of an <input type="datetime-local"> in the browser's time zone. */
export function toLocalInput(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** datetime-local value (local time) → ISO instant, or null. */
export function fromLocalInput(value) {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** A new rule: starts now, ends in seven days at 17:00. */
export function newDraft(now = new Date()) {
  const end = new Date(now.getTime() + 7 * 86400000)
  end.setHours(17, 0, 0, 0)
  return {
    delegationId: null,
    delegatorUserId: null,
    delegator: null,
    delegate: null,
    scopeType: 'ALL',
    formId: '',
    workflowId: '',
    allowedActions: [...DEFAULT_ACTIONS],
    start: toLocalInput(now.toISOString()),
    end: toLocalInput(end.toISOString()),
    reason: '',
    rowVersion: null,
    phase: null,
  }
}

/** Editable draft of an existing rule. */
export function draftOf(rule) {
  return {
    delegationId: rule.delegationId,
    delegatorUserId: rule.delegatorUserId,
    delegator: { userId: rule.delegatorUserId, fullName: rule.delegatorName },
    delegate: { userId: rule.delegateUserId, fullName: rule.delegateName },
    scopeType: rule.scopeType,
    formId: rule.formId ?? '',
    workflowId: rule.workflowId ?? '',
    allowedActions: [...rule.allowedActions],
    start: toLocalInput(rule.startAt),
    // A started rule keeps its exact start (the server compares it), so remember the instant.
    startAt: rule.startAt,
    end: toLocalInput(rule.endAt),
    reason: rule.reason ?? '',
    rowVersion: rule.rowVersion,
    phase: rule.phase,
  }
}

/** A started rule keeps its substitute, scope and start. */
export const isLocked = (draft) => draft.phase === 'ACTIVE'

/**
 * Client-side checks. `admin` requires a delegator and a reason.
 * @returns {Record<string, string>} field → message
 */
export function draftErrors(draft, { admin = false, now = new Date(), maxDurationDays = 366, selfUserId = null } = {}) {
  const errors = {}
  if (admin && !draft.delegator) errors.delegator = 'Choose whose tasks are delegated.'
  if (!draft.delegate) errors.delegate = 'Choose a substitute.'
  const delegatorId = admin ? draft.delegator?.userId : selfUserId
  if (draft.delegate && delegatorId && draft.delegate.userId === delegatorId) {
    errors.delegate = 'A person cannot delegate to themselves.'
  }
  if (draft.scopeType === 'FORM' && !draft.formId) errors.formId = 'Choose the form.'
  if (draft.scopeType === 'WORKFLOW' && !draft.workflowId) errors.workflowId = 'Choose the workflow.'
  if (!draft.allowedActions.includes('APPROVE')) errors.allowedActions = 'The substitute must at least be allowed to approve.'
  const start = startInstant(draft)
  const end = fromLocalInput(draft.end)
  if (!start) errors.start = 'Enter the start.'
  else if (!isLocked(draft) && Date.parse(start) < now.getTime() - 5 * 60000) errors.start = 'The start cannot be in the past.'
  if (!end) errors.end = 'Enter the end.'
  else if (start && Date.parse(end) <= Date.parse(start)) errors.end = 'The end must be after the start.'
  else if (Date.parse(end) <= now.getTime()) errors.end = 'The end must be in the future.'
  else if (start && Date.parse(end) - Date.parse(start) > maxDurationDays * 86400000) {
    errors.end = `A delegation can last at most ${maxDurationDays} days.`
  }
  if (admin && !draft.reason.trim()) errors.reason = 'Give a reason; the person did not make this change themselves.'
  return errors
}

// An unchanged started rule sends its exact stored start (minutes in the input lose seconds).
const startInstant = (draft) =>
  draft.startAt && toLocalInput(draft.startAt) === draft.start ? draft.startAt : fromLocalInput(draft.start)

/** Request body of a draft. */
export function requestOf(draft, { admin = false } = {}) {
  return {
    ...(admin && !draft.delegationId ? { delegatorUserId: draft.delegator.userId } : {}),
    delegateUserId: draft.delegate.userId,
    scopeType: draft.scopeType,
    formId: draft.scopeType === 'FORM' ? draft.formId : null,
    workflowId: draft.scopeType === 'WORKFLOW' ? draft.workflowId : null,
    allowedActions: [...draft.allowedActions],
    startAt: startInstant(draft),
    endAt: fromLocalInput(draft.end),
    reason: draft.reason.trim() || null,
  }
}

export function describeScope(rule) {
  if (rule.scopeType === 'FORM') return rule.formName ?? 'One form'
  if (rule.scopeType === 'WORKFLOW') return `Workflow: ${rule.workflowName ?? '—'}`
  return 'All forms'
}

export const describeActions = (actions) =>
  actions.length === Object.keys(ACTION_LABELS).length ? 'All actions' : actions.map((a) => ACTION_LABELS[a] ?? a).join(', ')
