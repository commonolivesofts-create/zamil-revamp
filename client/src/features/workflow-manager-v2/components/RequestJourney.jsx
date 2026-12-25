import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  OUTCOME_LABELS,
  REQUEST_STATUS_LABELS,
  STAGE_STATUS_LABELS,
  actionTone,
  describeAction,
  describeSkip,
  requestNow,
  stagePeople,
} from '../wf2RuntimeModel.js'

// Request page pictures: the "now" banner, the journey from submission to outcome, and the
// history as a timeline. Text carries every state, so colour is never the only signal.

const STAGE_ICONS = {
  PENDING: 'circle',
  ACTIVE: 'hourglass',
  APPROVED: 'circle-check',
  REJECTED: 'circle-x',
  RETURNED: 'undo-2',
  SKIPPED: 'skip-forward',
  CANCELLED: 'circle-slash',
}
const END = {
  APPROVED: ['good', 'circle-check'],
  REJECTED: ['bad', 'circle-x'],
  CANCELLED: ['neutral', 'circle-slash'],
  WITHDRAWN: ['neutral', 'circle-slash'],
  SUPERSEDED: ['neutral', 'rotate-ccw'],
  RETURNED: ['warn', 'undo-2'],
  IN_PROCESS: ['pending', 'flag'],
}
// In the journey a level that has not started yet is "Not started" (not "Waiting", which is
// what the person on the current level is doing).
const JOURNEY_STAGE_LABELS = { ...STAGE_STATUS_LABELS, PENDING: 'Not started', ACTIVE: 'In progress' }
const PERSON_STATE = (state, task) => {
  if (state === 'planned') return 'Will be asked'
  if (state !== 'waiting') return OUTCOME_LABELS[state] ?? state
  if (!task?.dueAt) return 'Waiting'
  return Date.parse(task.dueAt) < Date.now() ? `Overdue since ${formatInstant(task.dueAt)}` : `Waiting · due ${formatInstant(task.dueAt)}`
}

/** Banner: where the request is now and who has to act. */
export function RequestNow({ request }) {
  const now = requestNow(request)
  return (
    <div className="zrv-wf2-now" data-tone={now.tone} role="status">
      <span className="zrv-wf2-now__icon" aria-hidden="true">
        <OrvexaIcon name={now.icon} />
      </span>
      <div className="zrv-wf2-now__text">
        <b>{now.title}</b>
        {now.detail && <span>{now.detail}</span>}
      </div>
      {(now.dueAt || now.at) && (
        <span className={`zrv-wf2-now__when${now.overdue ? ' is-overdue' : ''}`}>
          {now.at ? formatInstant(now.at) : `${now.overdue ? 'Overdue since' : 'Due'} ${formatInstant(now.dueAt)}`}
        </span>
      )}
    </div>
  )
}

/**
 * Horizontal journey: Submitted → each level (people and their state) → outcome.
 * `renderTaskAction(task)` adds a control under an open task (administrator reassign).
 */
export function RequestJourney({ request, renderTaskAction }) {
  const [endTone, endIcon] = END[request.status] ?? END.IN_PROCESS
  return (
    <ol className="zrv-wf2-journey-flow" aria-label="Approval journey">
      <li className="zrv-wf2-jnode zrv-wf2-jnode--start" data-state="done">
        <span className="zrv-wf2-jnode__icon" aria-hidden="true">
          <OrvexaIcon name="send" />
        </span>
        <span className="zrv-wf2-jnode__step">Start</span>
        <b>Submitted</b>
        <small>
          {request.submittedByName ?? request.requesterName ?? 'Requester'} · {formatInstant(request.submittedAt)}
        </small>
      </li>
      {request.stages.map((stage) => (
        <li key={stage.stageId} className="zrv-wf2-jnode" data-state={stage.status}>
          <span className="zrv-wf2-jnode__icon" aria-hidden="true">
            <OrvexaIcon name={STAGE_ICONS[stage.status] ?? 'circle'} />
          </span>
          <span className="zrv-wf2-jnode__step">
            Level {stage.stageNo}
            {stage.iterationNo > 1 && ` · round ${stage.iterationNo}`}
          </span>
          <b>{stage.levelName}</b>
          <span className="zrv-wf2-jnode__status">
            {JOURNEY_STAGE_LABELS[stage.status] ?? stage.status}
            {stage.status === 'SKIPPED' && `: ${describeSkip(request.originalHierarchy[stage.stageNo - 1]?.skipReason)}`}
          </span>
          <ul className="zrv-wf2-jnode__people">
            {stagePeople(request, stage).map((person) => (
              <li
                key={person.key}
                data-state={person.state}
                data-overdue={person.state === 'waiting' && person.task?.dueAt && Date.parse(person.task.dueAt) < Date.now() ? 'true' : undefined}
              >
                <span className="zrv-wf2-jnode__name">
                  {person.name}
                  {person.forName && <small> for {person.forName}</small>}
                </span>
                <small>{PERSON_STATE(person.state, person.task)}</small>
                {person.task && person.state === 'waiting' && renderTaskAction?.(person.task)}
              </li>
            ))}
          </ul>
        </li>
      ))}
      <li className="zrv-wf2-jnode zrv-wf2-jnode--end" data-state={endTone}>
        <span className="zrv-wf2-jnode__icon" aria-hidden="true">
          <OrvexaIcon name={endIcon} />
        </span>
        <span className="zrv-wf2-jnode__step">Outcome</span>
        <b>{request.status === 'IN_PROCESS' ? 'Decision' : REQUEST_STATUS_LABELS[request.status]}</b>
        <small>
          {request.completedAt
            ? formatInstant(request.completedAt)
            : request.status === 'RETURNED'
              ? 'After correction the request continues'
              : 'The form is updated and the requester informed'}
        </small>
      </li>
    </ol>
  )
}

/** History as a vertical timeline, newest last. */
export function HistoryTimeline({ actions }) {
  return (
    <ol className="zrv-wf2-timeline">
      {actions.map((a) => (
        <li key={a.actionId} data-tone={actionTone(a.actionCode)}>
          <span className="zrv-wf2-timeline__dot" aria-hidden="true" />
          <div>
            <b>{describeAction(a)}</b>
            <time dateTime={a.actedAt}>{formatInstant(a.actedAt)}</time>
            {a.comment && <q>{a.comment}</q>}
          </div>
        </li>
      ))}
    </ol>
  )
}
