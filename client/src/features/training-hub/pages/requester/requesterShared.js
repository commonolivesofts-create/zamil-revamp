// Non-component helpers shared by the requester pages (kept apart from RequesterBits.jsx so
// fast refresh works): validation limits, request status tones and the request shape helpers.
import { useNavigate } from 'react-router'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { useTrainingHub } from '../../TrainingHubContext.js'
import { loadLookups } from '../../trainingHubLookups.js'
import { TH_PATHS } from '../../trainingHubPaths.js'
import { trainingHubService } from '../../trainingHubService.js'
import {
  ACTIVE_STATUSES,
  DELIVERY_MODE_LABEL,
  REQUEST_STATUS_LABEL,
  SESSION_TYPE_LABEL,
  fmtRange,
  fmtSar,
} from '../../thFormat.js'
import { bandLabel } from '../catalog/sessionModel.js'

export const MAX_REASON = 1000
export const DEFAULT_MIN_REASON = 15
/** Server limits (validation/requests.validation.js). */
export const MAX_WITHDRAW_NOTE = 500
export const MIN_REJECT_REASON = 5
export const MAX_BULK_APPROVE = 100

/** Workflow Manager V2 worklist: new training requests are approved there. */
export const WF2_WORKLIST = '/workflow-manager-v2/worklist'

/** HR Pill tone per request status (ok | warn | bad | muted). */
export const REQUEST_PILL_TONE = Object.freeze({
  PENDING: 'warn',
  APPROVED: 'ok',
  WAITLISTED: 'warn',
  REJECTED: 'bad',
  WITHDRAWN: 'muted',
  ATTENDED: 'ok',
  NO_SHOW: 'bad',
  COMPLETED: 'ok',
  NOT_PASSED: 'bad',
})
export const requestStatusText = (status) => REQUEST_STATUS_LABEL[status] ?? status ?? '—'

/** Status groups of the reports' overview (query key `state`). */
export const REQUEST_STATES = Object.freeze([
  { key: 'approval', label: 'In approval', tone: 'progress', statuses: ['PENDING'] },
  { key: 'approved', label: 'Approved', tone: 'ok', statuses: ['APPROVED', 'WAITLISTED'] },
  { key: 'completed', label: 'Completed', tone: 'mint', statuses: ['ATTENDED', 'COMPLETED'] },
  {
    key: 'closed',
    label: 'Closed',
    tone: 'bad',
    statuses: ['REJECTED', 'WITHDRAWN', 'NO_SHOW', 'NOT_PASSED'],
  },
])
export const stateOf = (status) =>
  REQUEST_STATES.find((state) => state.statuses.includes(status))?.key ?? 'closed'

export const isOpenRequest = (request) => ACTIVE_STATUSES.includes(request.status)

/** The request list's Stage filter: `open` is everything not finished yet, else one stage. */
export const inState = (request, state) =>
  !state || (state === 'open' ? isOpenRequest(request) : stateOf(request.status) === state)

/**
 * A pending request with no current local step is approved in Workflow Manager V2 (requests
 * submitted after the move); its local `steps` are empty.
 */
export const isWf2Managed = (request) =>
  request.status === 'PENDING' && (request.currentStepNo ?? null) === null

/** The step waiting for a decision, if any. */
export const currentStep = (request) =>
  request.steps?.find((step) => step.status === 'PENDING') ?? null

/** Calendar day (YYYY-MM-DD) of an instant in Riyadh, the business time zone. */
const RIYADH_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' })
export const riyadhDay = (iso) => (iso ? RIYADH_DAY.format(new Date(iso)) : '')

/** Shared reference data (categories, skills, people), cached by trainingHubLookups. */
export const useLookups = () => useResource('training-hub:lookups', loadLookups)

/** Reason validation shared by the dialog and the new-request wizard. */
export function reasonProblem(reason, min, touched) {
  const length = reason.trim().length
  if (length > MAX_REASON) return 'Keep the reason to 1,000 characters or fewer.'
  if (length === 0 && touched) return 'Enter a business reason to continue.'
  if (length > 0 && length < min) return `Add ${min - length} more characters to meet the minimum.`
  return ''
}

/** Feedback text for an approver decision (the server answers with the request's new status). */
export function decisionMessage(request, result, mode) {
  if (result?.status === 'REJECTED') return `${request.requestNo} rejected.`
  if (mode === 'forward') return `${request.requestNo} forwarded.`
  if (result?.status === 'PENDING')
    return `${request.requestNo} approved and moved to the next step.`
  if (result?.status === 'WAITLISTED') return `${request.requestNo} approved and waitlisted (full).`
  return `${request.requestNo} approved.`
}

/**
 * Employee search over Training Hub people, shaped for the HR EmployeePicker
 * (`{ items: [{ employeeId, name, employeeNumber, position }] }`).
 * @param {Array<{ personId: number, fullName: string, personNumber?: string,
 *   jobName?: string, positionName?: string }>} people
 */
export function peopleSearch(people, { exclude = [], limit = 80 } = {}) {
  const rows = people
    .filter((person) => !exclude.includes(person.personId))
    .map((person) => ({
      employeeId: person.personId,
      personId: person.personId,
      name: person.fullName,
      employeeNumber: person.personNumber ?? '',
      position: person.positionName ?? person.jobName ?? '',
      text: `${person.fullName} ${person.personNumber ?? ''} ${person.positionName ?? person.jobName ?? ''}`.toLocaleLowerCase(),
    }))
  return async (term) => {
    const needle = term.trim().toLocaleLowerCase()
    const items = needle ? rows.filter((row) => row.text.includes(needle)) : rows
    return { items: items.slice(0, limit) }
  }
}

/**
 * Submits a training request through Workflow Manager V2, then opens it. Resolves to the outcome.
 * @param {{ run: Function }} action useAdminAction()
 */
export function useSubmitRequest(action) {
  const navigate = useNavigate()
  const { reloadMe } = useTrainingHub()
  return async ({ personId, sessionId, reason }) => {
    const outcome = await action.run(
      () => trainingHubService.submitRequest({ personId, sessionId, reason: reason.trim() }),
      { success: 'Training request submitted for approval.' },
    )
    if (outcome.status === 'success') {
      reloadMe()
      navigate(TH_PATHS.request(outcome.value.recordId))
    }
    return outcome
  }
}

const time = (session) =>
  session.startTime && session.endTime ? `${session.startTime}–${session.endTime}` : ''
const seats = (session) =>
  session.capacity
    ? `${session.seatsLeft ?? 0} of ${session.capacity} left${session.waitlist ? ` · ${session.waitlist} waiting` : ''}`
    : ''

/** Facts of a training session (request drawer, request detail, new request review). */
export const sessionFacts = (session) => [
  ['Session', session.title],
  ['Skill', session.skillName],
  ['Training dates', fmtRange(session.startDate, session.endDate)],
  ['Time', time(session)],
  ['Type', SESSION_TYPE_LABEL[session.sessionType] ?? session.sessionType],
  ['Level band', bandLabel(session)],
  ['Delivery', DELIVERY_MODE_LABEL[session.deliveryMode] ?? session.deliveryMode],
  ['Provider', session.provider],
  ['Trainer', session.trainerName],
  ['Location', session.location],
  ['Cost', fmtSar(session.costSar)],
  ['Seats', seats(session)],
]
