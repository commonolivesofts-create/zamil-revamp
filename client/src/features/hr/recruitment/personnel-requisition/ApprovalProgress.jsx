import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { hrRecruitmentServices } from '../shared/hrRecruitmentService.js'
import { APPROVAL_ACTION_LABELS, APPROVAL_STATUS, approvalSummary, stageState, visibleActions } from './approvalModel.js'

const service = hrRecruitmentServices.requisitions
const STAGE_ICONS = { done: 'circle-check', current: 'loader', waiting: 'circle', skipped: 'circle-minus', stopped: 'circle-x' }
const when = (iso) =>
  iso
    ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : ''

/**
 * Approval progress of a saved requisition (Workflow Manager V2): its current cycle level by
 * level, who holds it now, and the history of decisions with comments. `version` changes after a
 * submit, so the progress reloads.
 */
export function ApprovalProgress({ requisitionId, version = 0 }) {
  const approval = useResource(requisitionId ? `hr-requisition-approval:${requisitionId}:${version}` : null, (signal) =>
    service.getApproval(requisitionId, { signal }),
  )
  if (!requisitionId || approval.status === 'idle') return null
  if (approval.status === 'loading') {
    return (
      <section className="zrv-hr-approval" aria-busy="true" aria-label="Approval progress">
        <p className="zrv-hr-approval__muted">Loading approval progress…</p>
      </section>
    )
  }
  if (approval.status === 'error') {
    return (
      <section className="zrv-hr-approval" aria-label="Approval progress">
        <p className="zrv-hr-approval__muted">
          Approval progress could not be loaded.{' '}
          <button type="button" className="zrv-admin-link" onClick={approval.reload}>
            Retry
          </button>
        </p>
      </section>
    )
  }
  const { live, cycles } = approval.data
  const cycle = cycles.at(-1) ?? null
  if (!cycle) {
    return (
      <section className="zrv-hr-approval" aria-label="Approval progress">
        <header className="zrv-hr-approval__head">
          <OrvexaIcon name="route" className="size-4" />
          <b>Approval</b>
        </header>
        <p className="zrv-hr-approval__muted">
          {live
            ? 'Not submitted yet. Select Submit for Approval when the requisition is ready.'
            : 'Online approval is not switched on for requisitions yet.'}
        </p>
      </section>
    )
  }
  const status = APPROVAL_STATUS[cycle.status] ?? { label: cycle.status, tone: 'warn' }
  const actions = visibleActions(cycle.actions)
  return (
    <section className="zrv-hr-approval" aria-label="Approval progress">
      <header className="zrv-hr-approval__head">
        <OrvexaIcon name="route" className="size-4" />
        <b>Approval</b>
        <span className={`zrv-hr-pill zrv-hr-is-${status.tone}`}>{status.label}</span>
      </header>
      <p className="zrv-hr-approval__summary">{approvalSummary(cycle)}</p>
      <ol className="zrv-hr-approval__levels">
        {cycle.stages.map((stage) => {
          const state = stageState(cycle, stage)
          const holders = cycle.tasks.filter((task) => task.stageNo === stage.stageNo && task.holderName)
          const names = [...new Set(holders.map((task) => task.holderName))]
          return (
            <li key={stage.stageNo} data-state={state}>
              <OrvexaIcon name={STAGE_ICONS[state]} className="size-4" />
              <span>
                <b>{stage.levelName}</b>
                {names.length > 0 && <small>{names.join(', ')}</small>}
              </span>
            </li>
          )
        })}
      </ol>
      {actions.length > 0 && (
        <details className="zrv-hr-approval__history">
          <summary>History ({actions.length})</summary>
          <ul>
            {actions.map((action, index) => (
              <li key={`${action.actedAt}-${index}`}>
                <b>{APPROVAL_ACTION_LABELS[action.actionCode]}</b>
                {action.actorName && <> · {action.actorName}</>}
                {action.toName && <> → {action.toName}</>}
                <small>{when(action.actedAt)}</small>
                {action.comment && <q>{action.comment}</q>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {cycles.length > 1 && <p className="zrv-hr-approval__muted">Approval round {cycle.cycleNo} (resubmitted after rejection).</p>}
    </section>
  )
}
