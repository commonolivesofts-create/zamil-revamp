import { lazy, Suspense, useState } from 'react'
import { Link, useParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  ConfirmDialog,
  Dialog,
  DetailList,
  Panel,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import '@/styles/wf2-interview-review.css'
import { AskInfoDialog, InformationPanel } from '../components/Information.jsx'
import { HistoryTimeline, RequestJourney, RequestNow } from '../components/RequestJourney.jsx'
import TransferDialog from '../components/TransferDialog.jsx'
import { Callout, Wf2Feedback, Wf2Page } from '../components/Wf2Ui.jsx'
import useWf2Action from '../useWf2Action.js'
import { PATHS } from '../wf2Model.js'
import {
  DECISION_LABELS,
  REQUEST_STATUS_LABELS,
  commentHint,
  decisionProblem,
} from '../wf2RuntimeModel.js'
import { wf2Service } from '../wf2Service.js'
import '@/styles/workflow-manager-v2.css'

const InterviewAssessmentReviewDrawer = lazy(
  () =>
    import('@/features/hr/recruitment/interview-assessment/InterviewAssessmentReviewDrawer.jsx'),
)

const ExpenseClaimReview = lazy(() => import('@/features/expense-hub/components/ClaimReview.jsx'))

const CONFIRM = {
  REJECT:
    'The request ends as rejected. The requester can correct it and resubmit if the form allows it.',
  RETURN: 'The request goes back to the requester for correction.',
}

// /workflow-manager-v2/requests/:instanceId (WORKLIST:VIEW; participants and monitors only):
// one request with its levels, history and — for the current holder — the decision panel.
export default function Wf2RequestPage() {
  const { instanceId } = useParams()
  const request = useResource(`wf2-request:${instanceId}`, (signal) =>
    wf2Service.getRequest(instanceId, { signal }),
  )
  const action = useWf2Action()
  // { task, kinds, commentRequired, holderName } while a Forward / Reassign dialog is open.
  const [transfer, setTransfer] = useState(null)
  const [asking, setAsking] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const [viewingAssessmentId, setViewingAssessmentId] = useState(null)
  // Every step answers with the request as it is now; it is read again only when it did not.
  const changed = (outcome) =>
    outcome?.status === 'success' && outcome.value?.instanceId === instanceId
      ? request.replace(outcome.value)
      : request.reload()
  const transferred = (message, outcome) => {
    setTransfer(null)
    setAsking(false)
    if (message) action.setFeedback({ kind: 'success', message, details: [] })
    changed(outcome)
  }

  return (
    <ResourceState
      resource={request}
      label="request"
      empty="Request not found."
      notFound="This request does not exist or is not shared with you."
      loadingVariant="form"
    >
      {(r) => (
        <Wf2Page
          eyebrow={`Workflow Manager V2 · ${r.formName}${r.cycleNo > 1 ? ` · resubmission ${r.cycleNo}` : ''}`}
          title={`${r.formName} ${r.reference ?? ''}`.trim()}
          description={`Submitted ${formatInstant(r.submittedAt)}${r.submittedByName ? ` by ${r.submittedByName}` : ''}.`}
          actions={
            <>
              <Link className="btn-secondary" to={PATHS.worklist}>
                <OrvexaIcon name="arrow-left" className="size-4" /> My approvals
              </Link>
              {interviewAssessmentId(r) && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setViewingAssessmentId(interviewAssessmentId(r))}
                >
                  <OrvexaIcon name="eye" className="size-4" /> View
                </button>
              )}
              {r.recordLink && (
                <Link className="btn-secondary" to={r.recordLink}>
                  <OrvexaIcon name="external-link" className="size-4" /> Open the form
                </Link>
              )}
              {r.canCancel && r.rowVersion && (
                <button
                  type="button"
                  className="btn-secondary zrv-admin-danger"
                  disabled={action.pending}
                  onClick={() => {
                    action.reset()
                    setReason('')
                    setCancelling(true)
                  }}
                >
                  {r.cancelAs === 'CANCEL' ? 'Cancel request' : 'Withdraw request'}
                </button>
              )}
            </>
          }
        >
          <Wf2Feedback
            feedback={action.feedback}
            onDismiss={() => action.setFeedback(null)}
            onReload={request.reload}
            focus
          />
          <RequestNow request={r} />

          {r.unreadFyiIds.length > 0 && (
            <Callout icon="info">
              <p>This request was shared with you for information. You do not need to act.</p>
              <button
                type="button"
                className="btn-secondary"
                disabled={action.pending}
                onClick={async () => {
                  const outcome = await action.run(() => wf2Service.markFyiRead(r.instanceId))
                  if (outcome.status !== 'ignored') changed(outcome)
                }}
              >
                Mark as read
              </button>
            </Callout>
          )}
          {expenseClaimId(r) && (
            <Suspense fallback={<p role="status">Loading the claim…</p>}>
              <ExpenseClaimReview
                key={`${r.rowVersion}:${r.openRfi?.rfiId ?? ''}`}
                reportId={expenseClaimId(r)}
              />
            </Suspense>
          )}
          <InformationPanel request={r} action={action} onChanged={changed} />
          {r.myTask && (
            <DecisionPanel
              key={`${r.myTask.taskId}:${r.myTask.rowVersion}`}
              task={r.myTask}
              action={action}
              onDecided={changed}
              onAsk={() => setAsking(true)}
              onTransfer={() =>
                setTransfer({
                  task: r.myTask,
                  kinds: r.myTask.transfers,
                  commentRequired: r.myTask.commentRequired,
                  holderName: null,
                })
              }
            />
          )}
          {transfer && (
            <TransferDialog {...transfer} onClose={() => setTransfer(null)} onDone={transferred} />
          )}
          {cancelling && (
            <ConfirmDialog
              {...(r.cancelAs === 'CANCEL'
                ? {
                    title: 'Cancel this request?',
                    description:
                      'All waiting approvals stop and the approvers are told. The form goes back to Draft; it can be submitted again later, and approval then starts from the first level.',
                    confirmLabel: 'Cancel request',
                  }
                : {
                    title: 'Withdraw your request?',
                    description:
                      'All waiting approvals stop and the approvers are told. The form goes back to Draft so you can change it; when you submit it again, approval starts from the first level.',
                    confirmLabel: 'Withdraw request',
                  })}
              danger
              pending={action.pending}
              confirmDisabled={!reason.trim()}
              onClose={() => setCancelling(false)}
              onConfirm={async () => {
                const outcome = await action.run(
                  () =>
                    wf2Service.cancelRequest(r.instanceId, {
                      comment: reason.trim(),
                      rowVersion: r.rowVersion,
                    }),
                  {
                    success:
                      r.cancelAs === 'CANCEL'
                        ? 'The request was cancelled.'
                        : 'Your request was withdrawn. You can change the form and submit it again.',
                  },
                )
                if (outcome.status !== 'ignored') {
                  setCancelling(false)
                  changed(outcome)
                }
              }}
            >
              <div className="field zrv-admin-field">
                <label htmlFor="wf2-cancel-reason">Reason (required)</label>
                <textarea
                  id="wf2-cancel-reason"
                  className="ux-input"
                  rows={3}
                  maxLength={4000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            </ConfirmDialog>
          )}
          {asking && r.myTask && (
            <AskInfoDialog
              task={r.myTask}
              requesterName={r.requesterName}
              onClose={() => setAsking(false)}
              onDone={transferred}
            />
          )}

          <Panel
            title="Approval journey"
            description={`From submission to decision${r.route ? ` · route “${r.route.name}”` : ''}. Levels run in order.`}
          >
            <RequestJourney
              request={r}
              renderTaskAction={(t) =>
                r.canReassignAny &&
                t.rowVersion && (
                  <button
                    type="button"
                    className="zrv-admin-link zrv-wf2-jnode__action"
                    onClick={() =>
                      setTransfer({
                        task: t,
                        kinds: ['REASSIGN'],
                        commentRequired: ['REASSIGN'],
                        holderName: t.holderName,
                      })
                    }
                  >
                    Reassign<span className="sr-only"> the task of {t.holderName}</span>
                  </button>
                )
              }
            />
          </Panel>

          <div className="zrv-wf2-split">
            <Panel
              title="Request details"
              description="The values the workflow used when the request was submitted."
            >
              <DetailList
                items={[
                  [
                    'Requester',
                    r.requesterName
                      ? `${r.requesterName}${r.requesterNumber ? ` (${r.requesterNumber})` : ''}`
                      : r.requesterNumber,
                  ],
                  ...r.fields.map((f) => [f.label, f.value]),
                  r.completedAt && ['Completed', formatInstant(r.completedAt)],
                ]}
              />
            </Panel>
            <Panel title="History" description="Everything that happened, oldest first.">
              <HistoryTimeline actions={r.actions} />
            </Panel>
          </div>
          {viewingAssessmentId === interviewAssessmentId(r) && viewingAssessmentId && (
            <Suspense
              fallback={
                <InterviewAssessmentReviewLoading onClose={() => setViewingAssessmentId(null)} />
              }
            >
              <InterviewAssessmentReviewDrawer
                assessmentId={viewingAssessmentId}
                onClose={() => setViewingAssessmentId(null)}
              />
            </Suspense>
          )}
        </Wf2Page>
      )}
    </ResourceState>
  )
}

function interviewAssessmentId(request) {
  if (request.formCode !== 'INTERVIEW_ASSESSMENTS' || !request.recordLink) return null
  const path = request.recordLink.split(/[?#]/, 1)[0]
  return /^\/hr\/recruitment\/interview\/(\d+)\/?$/.exec(path)?.[1] ?? null
}

/** The claim of an expense request this person may open: its expenses are shown on the page. */
function expenseClaimId(request) {
  if (request.formCode !== 'EXPENSE_CLAIM' || !request.recordLink) return null
  const path = request.recordLink.split(/[?#]/, 1)[0]
  const id = /^\/hr\/expense-hub\/reports\/(\d+)\/?$/.exec(path)?.[1]
  return id ? Number(id) : null
}

function InterviewAssessmentReviewLoading({ onClose }) {
  return (
    <div className="zrv-hr zrv-hr-rp-drawer zrv-wf2-interview-review-drawer">
      <Dialog title="Loading interview assessment" onClose={onClose}>
        <button
          type="button"
          className="zrv-hr-rp-drawer__x"
          onClick={onClose}
          aria-label="Close interview assessment"
        >
          <OrvexaIcon name="x" size={18} />
        </button>
        <p role="status">Loading assessment details…</p>
      </Dialog>
    </div>
  )
}

function DecisionPanel({ task, action, onDecided, onTransfer, onAsk }) {
  const [comment, setComment] = useState('')
  const [problem, setProblem] = useState(null)
  const [confirming, setConfirming] = useState(null)
  // The decision being saved: only its button says "Saving…"; the others are just disabled.
  const [sending, setSending] = useState(null)
  // Only the decisions on this panel; Forward/Reassign ask for their comment in their own dialog.
  const required = commentHint(task)

  // Checked before any confirmation, so a missing comment is fixed first.
  const ready = (decision) => {
    const issue = decisionProblem(decision, comment, task.commentRequired)
    setProblem(issue)
    if (issue) document.getElementById('wf2-decision-comment')?.focus()
    return !issue
  }
  const send = async (decision) => {
    setSending(decision)
    const outcome = await action.run(
      () =>
        wf2Service.decide(task.taskId, {
          action: decision,
          comment: comment.trim() || null,
          rowVersion: task.rowVersion,
        }),
      {
        success: (saved) =>
          saved.status === 'IN_PROCESS'
            ? 'Approved. The request continues.'
            : `Done. The request is now ${REQUEST_STATUS_LABELS[saved.status].toLowerCase()}.`,
      },
    )
    setSending(null)
    setConfirming(null)
    if (outcome.status === 'success' || outcome.status === 'unknown') onDecided(outcome)
  }

  return (
    <Panel
      title={`Your decision — ${task.levelName}`}
      description="Your decision is recorded with your name and the time. Comments are visible to everyone involved in this request."
    >
      {task.waitingForInformation ? (
        <Callout icon="message-circle-question">
          <p>
            Information has been requested for this request (see above). You can decide once it has
            been answered or withdrawn.
          </p>
        </Callout>
      ) : task.decideOn ? (
        <div className="zrv-wf2-step">
          <p>
            This step is an audit. Check the receipts and amounts on the audit page, then release or
            reject there.
          </p>
          <div className="zrv-wf2-form-actions zrv-wf2-form-actions--start">
            <Link className="btn-primary" to={task.decideOn}>
              <OrvexaIcon name="shield-check" className="size-4" /> Open the audit
            </Link>
            {task.canRequestInfo && (
              <button
                type="button"
                className="btn-secondary"
                disabled={action.pending}
                onClick={onAsk}
              >
                Request information…
              </button>
            )}
            {task.transfers.length > 0 && (
              <button
                type="button"
                className="btn-secondary"
                disabled={action.pending}
                onClick={onTransfer}
              >
                Forward or reassign…
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="zrv-wf2-step">
          <div className="field zrv-admin-field">
            <label htmlFor="wf2-decision-comment">
              Comment{required ? ` (required to ${required})` : ' (optional)'}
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
                className={
                  d === 'APPROVE'
                    ? 'btn-primary'
                    : d === 'REJECT'
                      ? 'btn-secondary zrv-admin-danger'
                      : 'btn-secondary'
                }
                disabled={action.pending}
                onClick={() => {
                  if (ready(d)) {
                    if (CONFIRM[d]) setConfirming(d)
                    else send(d)
                  }
                }}
              >
                {action.pending && sending === d ? 'Saving…' : DECISION_LABELS[d]}
              </button>
            ))}
            {task.canRequestInfo && (
              <button
                type="button"
                className="btn-secondary"
                disabled={action.pending}
                onClick={onAsk}
              >
                <OrvexaIcon name="message-circle-question" className="size-4" /> Request
                information…
              </button>
            )}
            {task.transfers.length > 0 && (
              <button
                type="button"
                className="btn-secondary"
                disabled={action.pending}
                onClick={onTransfer}
              >
                <OrvexaIcon name="forward" className="size-4" />{' '}
                {task.transfers.length > 1
                  ? 'Forward or reassign…'
                  : `${task.transfers[0] === 'FORWARD' ? 'Forward' : 'Reassign'}…`}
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
          onClose={() => setConfirming(null)}
          onConfirm={() => send(confirming)}
        >
          {comment.trim() ? <q>{comment.trim()}</q> : <p className="zrv-admin-hint">No comment.</p>}
        </ConfirmDialog>
      )}
    </Panel>
  )
}
