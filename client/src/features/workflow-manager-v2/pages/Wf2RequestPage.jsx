import { useState } from 'react'
import { Link, useParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  AdminPage,
  Badge,
  ConfirmDialog,
  DetailList,
  Panel,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { AskInfoDialog, InformationPanel } from '../components/Information.jsx'
import TransferDialog from '../components/TransferDialog.jsx'
import { Callout, Wf2Feedback } from '../components/Wf2Ui.jsx'
import useWf2Action from '../useWf2Action.js'
import { PATHS } from '../wf2Model.js'
import {
  DECISION_LABELS,
  OUTCOME_LABELS,
  REQUEST_STATUS_LABELS,
  REQUEST_STATUS_TONES,
  STAGE_STATUS_LABELS,
  STAGE_STATUS_TONES,
  decisionProblem,
  describeAction,
} from '../wf2RuntimeModel.js'
import { wf2Service } from '../wf2Service.js'
import '@/styles/workflow-manager-v2.css'

const CONFIRM = {
  REJECT: 'The request ends as rejected. The requester can correct it and resubmit if the form allows it.',
  RETURN: 'The request goes back to the requester for correction.',
}

// /workflow-manager-v2/requests/:instanceId (WORKLIST:VIEW; participants and monitors only):
// one request with its levels, history and — for the current holder — the decision panel.
export default function Wf2RequestPage() {
  const { instanceId } = useParams()
  const request = useResource(`wf2-request:${instanceId}`, (signal) => wf2Service.getRequest(instanceId, { signal }))
  const action = useWf2Action()
  // { task, kinds, commentRequired, holderName } while a Forward / Reassign dialog is open.
  const [transfer, setTransfer] = useState(null)
  const [asking, setAsking] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const transferred = (message) => {
    setTransfer(null)
    setAsking(false)
    if (message) action.setFeedback({ kind: 'success', message, details: [] })
    request.reload()
  }

  return (
    <ResourceState resource={request} label="request" empty="Request not found." notFound="This request does not exist or is not shared with you." loadingVariant="form">
      {(r) => (
        <AdminPage
          eyebrow={`Workflow Manager V2 · ${r.formName}${r.cycleNo > 1 ? ` · resubmission ${r.cycleNo}` : ''}`}
          title={`${r.formName} ${r.reference ?? ''}`.trim()}
          description={`Submitted ${formatInstant(r.submittedAt)}${r.submittedByName ? ` by ${r.submittedByName}` : ''}.`}
          actions={
            <>
              <Link className="btn-secondary" to={PATHS.worklist}>
                <OrvexaIcon name="arrow-left" className="size-4" /> My approvals
              </Link>
              {r.recordLink && (
                <Link className="btn-secondary" to={r.recordLink}>
                  <OrvexaIcon name="external-link" className="size-4" /> Open the form
                </Link>
              )}
              {r.canCancel && r.rowVersion && (
                <button type="button" className="btn-secondary zrv-admin-danger" disabled={action.pending} onClick={() => { action.reset(); setReason(''); setCancelling(true) }}>
                  Cancel request
                </button>
              )}
            </>
          }
        >
          <Wf2Feedback feedback={action.feedback} onDismiss={() => action.setFeedback(null)} onReload={request.reload} focus />
          <div className="zrv-wf2-versions-bar">
            <Badge tone={REQUEST_STATUS_TONES[r.status]}>{REQUEST_STATUS_LABELS[r.status]}</Badge>
            {r.route && <span className="zrv-admin-hint">Route: {r.route.name}</span>}
          </div>

          {r.unreadFyiIds.length > 0 && (
            <Callout icon="info">
              <p>This request was shared with you for information. You do not need to act.</p>
              <button
                type="button"
                className="btn-secondary"
                disabled={action.pending}
                onClick={async () => {
                  const outcome = await action.run(() => wf2Service.markFyiRead(r.instanceId))
                  if (outcome.status !== 'ignored') request.reload()
                }}
              >
                Mark as read
              </button>
            </Callout>
          )}
          <InformationPanel request={r} action={action} onChanged={() => request.reload()} />
          {r.myTask && (
            <DecisionPanel
              key={`${r.myTask.taskId}:${r.myTask.rowVersion}`}
              task={r.myTask}
              action={action}
              onDecided={() => request.reload()}
              onAsk={() => setAsking(true)}
              onTransfer={() =>
                setTransfer({ task: r.myTask, kinds: r.myTask.transfers, commentRequired: r.myTask.commentRequired, holderName: null })
              }
            />
          )}
          {transfer && <TransferDialog {...transfer} onClose={() => setTransfer(null)} onDone={transferred} />}
          {cancelling && (
            <ConfirmDialog
              title="Cancel this request?"
              description="All waiting approvals stop and the form is set to cancelled. This cannot be undone; the record can be submitted again later as a new request."
              confirmLabel="Cancel request"
              danger
              pending={action.pending}
              feedback={action.feedback}
              confirmDisabled={!reason.trim()}
              onClose={() => setCancelling(false)}
              onConfirm={async () => {
                const outcome = await action.run(() => wf2Service.cancelRequest(r.instanceId, { comment: reason.trim(), rowVersion: r.rowVersion }), {
                  success: 'The request was cancelled.',
                })
                if (outcome.status !== 'ignored') {
                  setCancelling(false)
                  request.reload()
                }
              }}
            >
              <div className="field zrv-admin-field">
                <label htmlFor="wf2-cancel-reason">Reason (required)</label>
                <textarea id="wf2-cancel-reason" className="ux-input" rows={3} maxLength={4000} value={reason} onChange={(e) => setReason(e.target.value)} />
              </div>
            </ConfirmDialog>
          )}
          {asking && r.myTask && (
            <AskInfoDialog task={r.myTask} requesterName={r.requesterName} onClose={() => setAsking(false)} onDone={transferred} />
          )}

          <Panel title="Request details" description="The values the workflow used when the request was submitted.">
            <DetailList
              items={[
                ['Requester', r.requesterName ? `${r.requesterName}${r.requesterNumber ? ` (${r.requesterNumber})` : ''}` : r.requesterNumber],
                ...r.fields.map((f) => [f.label, f.value]),
                r.completedAt && ['Completed', formatInstant(r.completedAt)],
              ]}
            />
          </Panel>

          <Panel title="Approval levels" description="Who had to act at each level, and what happened.">
            <ol className="zrv-wf2-run">
              {r.stages.map((s) => {
                const tasks = r.tasks.filter((t) => t.stageId === s.stageId)
                const original = r.originalHierarchy[s.stageNo - 1]
                return (
                  <li key={s.stageId} data-status={s.status}>
                    <div className="zrv-wf2-run__head">
                      <b>{s.levelName}</b>
                      {s.iterationNo > 1 && <small className="zrv-admin-sub">after correction (round {s.iterationNo})</small>}{' '}
                      <Badge tone={STAGE_STATUS_TONES[s.status]}>{STAGE_STATUS_LABELS[s.status] ?? s.status}</Badge>
                    </div>
                    {tasks.length ? (
                      <ul className="zrv-wf2-chips">
                        {tasks.map((t) => (
                          <li key={t.taskId}>
                            {t.holderName ?? t.originalNumber}
                            {t.originalName && t.holderName && t.originalName !== t.holderName && ` (for ${t.originalName})`}
                            {' — '}
                            {t.status === 'OPEN' ? (t.dueAt ? `waiting, due ${formatInstant(t.dueAt)}` : 'waiting') : OUTCOME_LABELS[t.outcome] ?? t.outcome}
                            {t.status === 'OPEN' && r.canReassignAny && t.rowVersion && (
                              <>
                                {' '}
                                <button
                                  type="button"
                                  className="zrv-admin-link"
                                  onClick={() =>
                                    setTransfer({ task: t, kinds: ['REASSIGN'], commentRequired: ['REASSIGN'], holderName: t.holderName })
                                  }
                                >
                                  Reassign<span className="sr-only"> the task of {t.holderName}</span>
                                </button>
                              </>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      original && (
                        <small className="zrv-admin-sub">
                          {original.approvers.map((p) => p.fullName ?? p.employeeNumber).join(', ')}
                        </small>
                      )
                    )}
                  </li>
                )
              })}
            </ol>
          </Panel>

          <Panel title="History" description="Everything that happened to this request, oldest first.">
            <ol className="zrv-wf2-history">
              {r.actions.map((a) => (
                <li key={a.actionId}>
                  <b>{describeAction(a)}</b> · {formatInstant(a.actedAt)}
                  {a.comment && <q>{a.comment}</q>}
                </li>
              ))}
            </ol>
          </Panel>
        </AdminPage>
      )}
    </ResourceState>
  )
}

function DecisionPanel({ task, action, onDecided, onTransfer, onAsk }) {
  const [comment, setComment] = useState('')
  const [problem, setProblem] = useState(null)
  const [confirming, setConfirming] = useState(null)

  // Checked before any confirmation, so a missing comment is fixed first.
  const ready = (decision) => {
    const issue = decisionProblem(decision, comment, task.commentRequired)
    setProblem(issue)
    if (issue) document.getElementById('wf2-decision-comment')?.focus()
    return !issue
  }
  const send = async (decision) => {
    const outcome = await action.run(() => wf2Service.decide(task.taskId, { action: decision, comment: comment.trim() || null, rowVersion: task.rowVersion }), {
      success: (saved) =>
        saved.status === 'IN_PROCESS'
          ? 'Approved. The request continues.'
          : `Done. The request is now ${REQUEST_STATUS_LABELS[saved.status].toLowerCase()}.`,
    })
    setConfirming(null)
    if (outcome.status === 'success' || outcome.status === 'unknown') onDecided()
  }

  return (
    <Panel title={`Your decision — ${task.levelName}`} description="Your decision is recorded with your name and the time. Comments are visible to everyone involved in this request.">
      {task.waitingForInformation ? (
        <Callout icon="message-circle-question">
          <p>Information has been requested for this request (see above). You can decide once it has been answered or withdrawn.</p>
        </Callout>
      ) : (
        <div className="zrv-wf2-step">
          <div className="field zrv-admin-field">
            <label htmlFor="wf2-decision-comment">
              Comment{task.commentRequired.length ? ` (required to ${task.commentRequired.map((a) => DECISION_LABELS[a].toLowerCase()).join(' or ')})` : ' (optional)'}
            </label>
            <textarea
              id="wf2-decision-comment"
              className="ux-input"
              rows={3}
              maxLength={4000}
              value={comment}
              aria-invalid={problem ? 'true' : undefined}
              aria-describedby={problem ? 'wf2-decision-problem' : undefined}
              disabled={action.pending}
              onChange={(e) => setComment(e.target.value)}
            />
            {problem && (
              <small id="wf2-decision-problem" className="zrv-auth-field-error">
                {problem}
              </small>
            )}
          </div>
          <div className="zrv-wf2-form-actions zrv-wf2-form-actions--start">
            {task.decisions.map((d) => (
              <button
                key={d}
                type="button"
                className={d === 'APPROVE' ? 'btn-primary' : d === 'REJECT' ? 'btn-secondary zrv-admin-danger' : 'btn-secondary'}
                disabled={action.pending}
                onClick={() => {
                  if (ready(d)) {
                    if (CONFIRM[d]) setConfirming(d)
                    else send(d)
                  }
                }}
              >
                {action.pending ? 'Saving…' : DECISION_LABELS[d]}
              </button>
            ))}
            {task.canRequestInfo && (
              <button type="button" className="btn-secondary" disabled={action.pending} onClick={onAsk}>
                <OrvexaIcon name="message-circle-question" className="size-4" /> Request information…
              </button>
            )}
            {task.transfers.length > 0 && (
              <button type="button" className="btn-secondary" disabled={action.pending} onClick={onTransfer}>
                <OrvexaIcon name="forward" className="size-4" /> {task.transfers.length > 1 ? 'Forward or reassign…' : `${task.transfers[0] === 'FORWARD' ? 'Forward' : 'Reassign'}…`}
              </button>
            )}
          </div>
        </div>
      )}
      {confirming && (
        <ConfirmDialog
          title={`${DECISION_LABELS[confirming]}?`}
          description={CONFIRM[confirming]}
          confirmLabel={DECISION_LABELS[confirming]}
          danger={confirming === 'REJECT'}
          pending={action.pending}
          feedback={action.feedback}
          onClose={() => setConfirming(null)}
          onConfirm={() => send(confirming)}
        >
          {comment.trim() ? <q>{comment.trim()}</q> : <p className="zrv-admin-hint">No comment.</p>}
        </ConfirmDialog>
      )}
    </Panel>
  )
}
