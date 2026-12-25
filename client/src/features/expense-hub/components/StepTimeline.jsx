// The approval route and the history of one report (report pages, approvals and audit).
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import {
  HISTORY_LABEL,
  STEP_NOTE,
  STEP_STATUS_LABEL,
  fmtDateTime,
  fmtRelative,
} from '../ehFormat.js'
import '@/styles/report-drawer.css'

const LOOK = Object.freeze({
  APPROVED: ['is-complete', 'circle-check'],
  PENDING: ['is-started', 'hourglass'],
  REJECTED: ['eh-step--bad', 'circle-x'],
  SKIPPED: ['eh-step--off', 'skip-forward'],
  CANCELLED: ['eh-step--off', 'circle-slash'],
  WAITING: ['', 'circle'],
})

function whoAndWhen(step) {
  if (step.status === 'SKIPPED') return STEP_NOTE.BELOW_THRESHOLD
  const who = step.actedByName ?? step.assigneeName
  if (step.actedAt) return `${who} · ${fmtDateTime(step.actedAt)}`
  if (step.status === 'PENDING' && step.pendingSince)
    return `${who} · waiting since ${fmtDateTime(step.pendingSince)} (${fmtRelative(step.pendingSince)})`
  return who
}

/** Every step: who, what, when, the comment, and why a step was skipped or moved. */
export function StepTimeline({ steps }) {
  if (!steps?.length)
    return <p className="eh-quiet">The approval steps appear when you submit the report.</p>
  return (
    <ol className="zrv-ir-detail-milestones eh-route" aria-label="Approval steps">
      {steps.map((step) => {
        const [tone, icon] = LOOK[step.status] ?? LOOK.WAITING
        return (
          <li key={step.stepId} className={`zrv-ir-detail-milestone ${tone}`.trim()}>
            <span className="zrv-ir-detail-milestone__dot" aria-hidden="true">
              <OrvexaIcon name={icon} size={13} />
            </span>
            <span className="eh-route__body">
              <span className="zrv-ir-detail-milestone__label">
                {step.stepName}
                {step.isAuditStep && ' (audit)'}
              </span>
              <small>{whoAndWhen(step)}</small>
              {step.note === 'SELF_APPROVAL' && <small>{STEP_NOTE.SELF_APPROVAL}</small>}
              {step.comment && <q>{step.comment}</q>}
            </span>
            <span className="zrv-ir-detail-milestone__state">
              {STEP_STATUS_LABEL[step.status] ?? step.status}
            </span>
          </li>
        )
      })}
    </ol>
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
