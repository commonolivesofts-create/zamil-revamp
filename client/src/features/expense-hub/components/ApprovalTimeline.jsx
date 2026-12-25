// The approval rounds and the history of one report (report pages, drawers).
import { useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { PATHS as WF2_PATHS } from '@/features/workflow-manager-v2/wf2Model.js'
import {
  OUTCOME_LABELS,
  REQUEST_STATUS_LABELS,
  STAGE_STATUS_LABELS,
} from '@/features/workflow-manager-v2/wf2RuntimeModel.js'
import { HISTORY_LABEL, fmtDate, fmtDateTime, fmtRelative, namesText } from '../ehFormat.js'
import { stillToDecide } from '../reportModel.js'
import { useCanOpen } from '../useCanOpen.js'
import '@/styles/report-drawer.css'

const LOOK = Object.freeze({
  PENDING: ['', 'circle'],
  ACTIVE: ['is-started', 'hourglass'],
  APPROVED: ['is-complete', 'circle-check'],
  REJECTED: ['eh-step--bad', 'circle-x'],
  RETURNED: ['eh-step--bad', 'undo-2'],
  SKIPPED: ['eh-step--off', 'skip-forward'],
  CANCELLED: ['eh-step--off', 'circle-slash'],
})
// The step's own state already says these.
const SAME_AS_STEP = Object.freeze(['APPROVED', 'REJECTED', 'RETURNED'])

function Decision({ decision, stage }) {
  const { name, outcome, at, comment } = decision
  const said =
    outcome === stage.status && SAME_AS_STEP.includes(outcome)
      ? ''
      : `${OUTCOME_LABELS[outcome] ?? outcome} · `
  return (
    <>
      <small>
        {said}
        {name ?? 'System'} · {fmtDateTime(at)}
      </small>
      {comment && <q>{comment}</q>}
    </>
  )
}

function Step({ stage }) {
  const [tone, icon] = LOOK[stage.status] ?? LOOK.PENDING
  const open = ['ACTIVE', 'PENDING'].includes(stage.status)
  const people = open ? stillToDecide(stage) : []
  return (
    <li className={`zrv-ir-detail-milestone ${tone}`.trim()}>
      <span className="zrv-ir-detail-milestone__dot" aria-hidden="true">
        <OrvexaIcon name={icon} size={13} />
      </span>
      <span className="eh-route__body">
        <span className="zrv-ir-detail-milestone__label">{stage.levelName}</span>
        {stage.decisions.map((decision, index) => (
          <Decision key={index} decision={decision} stage={stage} />
        ))}
        {people.length > 0 && <small title={people.join(', ')}>{namesText(people, 3)}</small>}
        {stage.status === 'ACTIVE' && stage.activatedAt && (
          <small>
            Waiting since {fmtDateTime(stage.activatedAt)} ({fmtRelative(stage.activatedAt)})
          </small>
        )}
      </span>
      <span className="zrv-ir-detail-milestone__state">
        {STAGE_STATUS_LABELS[stage.status] ?? stage.status}
      </span>
    </li>
  )
}

const Steps = ({ round, label }) => (
  <ol className="zrv-ir-detail-milestones eh-route" aria-label={label}>
    {round.stages.map((stage, index) => (
      <Step key={index} stage={stage} />
    ))}
  </ol>
)

/** The newest round in full, the ones before it behind one button. */
export function ApprovalTimeline({ workflow }) {
  const canOpen = useCanOpen()
  const [showEarlier, setShowEarlier] = useState(false)
  const [latest, ...earlier] = workflow.cycles
  if (!latest)
    return <p className="eh-quiet">The approval steps appear when you submit the report.</p>
  const request = WF2_PATHS.request(latest.instanceId)
  return (
    <>
      <Steps round={latest} label="Approval steps" />
      {(canOpen(request) || earlier.length > 0) && (
        <div className="eh-actions">
          {canOpen(request) && (
            <Link className="zrv-ir-btn" to={request}>
              <OrvexaIcon name="external-link" size={15} />
              Open approval request
            </Link>
          )}
          {earlier.length > 0 && (
            <button
              type="button"
              className="zrv-ir-btn"
              aria-expanded={showEarlier}
              onClick={() => setShowEarlier((value) => !value)}
            >
              <OrvexaIcon name={showEarlier ? 'chevron-up' : 'chevron-down'} size={15} />
              {showEarlier ? 'Hide' : 'Show'} earlier {earlier.length === 1 ? 'round' : 'rounds'}
            </button>
          )}
        </div>
      )}
      {showEarlier &&
        earlier.map((round) => (
          <section key={round.instanceId} className="eh-round">
            <h4>
              Round {round.cycleNo}
              <span>
                {REQUEST_STATUS_LABELS[round.status] ?? round.status} · submitted{' '}
                {fmtDate(round.submittedAt)}
              </span>
            </h4>
            <Steps round={round} label={`Approval steps of round ${round.cycleNo}`} />
          </section>
        ))}
    </>
  )
}

/** Everything that happened to a report, newest first as the server sends it. */
export function HistoryList({ history }) {
  return (
    <ol className="eh-history">
      {history.map((entry) => (
        <li key={entry.historyId}>
          <b>
            {HISTORY_LABEL[entry.action] ?? entry.action}
            {entry.stepName && <span> · {entry.stepName}</span>}
          </b>
          <small>
            {entry.actorName ?? 'System'} · {fmtDateTime(entry.at)}
          </small>
          {entry.comment && <q>{entry.comment}</q>}
        </li>
      ))}
    </ol>
  )
}
