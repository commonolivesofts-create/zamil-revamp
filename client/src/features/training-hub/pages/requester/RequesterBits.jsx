// HR-style request record pieces shared by the requester pages (requests, request detail,
// approvals): status pill, request sections, approval route, approver decision panel.
import { useId, useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Feedback } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction } from '@/features/security-administration/useAdminData.js'
import { Pill } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import {
  DetailFacts,
  DetailSection,
} from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { useTrainingHub } from '../../TrainingHubContext.js'
import {
  MAX_REASON,
  MIN_REJECT_REASON,
  REQUEST_PILL_TONE,
  WF2_WORKLIST,
  decisionMessage,
  isWf2Managed,
  requestStatusText,
  sessionFacts,
  useLookups,
} from './requesterShared.js'
import { trainingHubService } from '../../trainingHubService.js'
import { ROLE_LABEL, STEP_STATUS_LABEL, fmtDateTime, fmtDateY } from '../../thFormat.js'
import '@/styles/hr-insight-report.css'

/** Request status as the HR status pill. */
export function RequestPill({ status }) {
  const tone = REQUEST_PILL_TONE[status] ?? 'muted'
  if (tone === 'muted')
    return <span className="zrv-hr-pill th-rq-pill--muted">{requestStatusText(status)}</span>
  return <Pill tone={tone}>{requestStatusText(status)}</Pill>
}

/**
 * The record sections of one request: request, session, business reason and (approvers only)
 * current eligibility problems. `columns`: fact columns; `first`: no divider above the first.
 */
export function RequestSections({ request: r, columns = 2, first = true }) {
  return (
    <>
      <DetailSection
        label="Request"
        icon="clipboard-list"
        title="Request"
        description={`${r.requestNo} · raised ${fmtDateTime(r.createdAt)}`}
        bare={first}
      >
        <DetailFacts
          columns={columns}
          facts={[
            ['Request no.', r.requestNo],
            ['Status', requestStatusText(r.status)],
            ['Employee', r.personName],
            ['Position', r.positionName || 'Not listed'],
            ['Raised by', r.createdByName],
            ['Requested on', fmtDateY(r.createdAt)],
          ]}
        />
      </DetailSection>
      <DetailSection
        label="Training session"
        icon="graduation-cap"
        title="Training session"
        description={[r.session.skillName, r.session.provider].filter(Boolean).join(' · ')}
        tone="mint"
      >
        <DetailFacts columns={columns} facts={sessionFacts(r.session)} />
        {r.session.description && (
          <div className="zrv-ir-detail-text">
            <p className="th-rq-reason">{r.session.description}</p>
          </div>
        )}
        {r.session.status === 'CANCELLED' && (
          <p className="zrv-ir-detail-note th-rq-note--bad" role="note">
            This session was cancelled.
          </p>
        )}
      </DetailSection>
      <DetailSection
        label="Business reason"
        icon="message-square-text"
        title="Business reason"
        description="Why the training is needed"
        tone="amber"
      >
        <div className="zrv-ir-detail-text">
          <p className="th-rq-reason">{r.reason || '—'}</p>
        </div>
        {r.status === 'WAITLISTED' && (
          <p className="zrv-ir-detail-note" role="note">
            Approved and waiting for a seat. The request moves up automatically when one frees.
          </p>
        )}
      </DetailSection>
      {r.eligibilityNow?.length > 0 && (
        <DetailSection
          label="Eligibility now"
          icon="triangle-alert"
          title="Eligibility now"
          description="Rules this request no longer meets. Check before approving."
          tone="amber"
        >
          <ul className="th-rq-issues">
            {r.eligibilityNow.map((issue) => (
              <li key={`${issue.code}-${issue.message}`} className="th-rq-issue th-rq-issue--warn">
                <OrvexaIcon name="triangle-alert" size={14} />
                {issue.message}
              </li>
            ))}
          </ul>
        </DetailSection>
      )}
    </>
  )
}

const STEP_LOOK = Object.freeze({
  APPROVED: ['is-complete', 'circle-check'],
  PENDING: ['is-started', 'hourglass'],
  REJECTED: ['th-rq-step--bad', 'circle-x'],
  SKIPPED: ['th-rq-step--off', 'skip-forward'],
  CANCELLED: ['th-rq-step--off', 'circle-slash'],
  WAITING: ['', 'circle'],
})

const stepWho = (step) =>
  step.approverName ??
  (step.roleCode ? `${ROLE_LABEL[step.roleCode] ?? step.roleCode} (Training Hub HR)` : 'Approver')

const stepWhen = (step) => {
  if (step.status === 'APPROVED' || step.status === 'REJECTED')
    return `${step.actedByName ?? stepWho(step)} · ${fmtDateTime(step.actedAt)}`
  if (step.status === 'PENDING')
    return `${stepWho(step)} · waiting since ${fmtDateTime(step.sinceAt)}`
  if (step.status === 'SKIPPED') return step.comments || 'Not needed'
  if (step.status === 'CANCELLED') return 'Not needed'
  return `${stepWho(step)} · not started`
}

/** The request's approval route, one milestone per step (or the Workflow Manager V2 note). */
export function ApprovalTimeline({ request }) {
  const steps = request.steps ?? []
  if (!steps.length) {
    return (
      <div className="zrv-ir-detail-note th-rq-wf2" role="note">
        <OrvexaIcon name="workflow" size={16} />
        <span>
          {isWf2Managed(request)
            ? 'This request is being approved in Workflow Manager V2. Approvers decide it from '
            : 'This request was approved in Workflow Manager V2. Its history is kept there; see '}
          <Link className="zrv-admin-link" to={WF2_WORKLIST}>
            My approvals
          </Link>
          .
        </span>
      </div>
    )
  }
  return (
    <ol className="zrv-ir-detail-milestones th-rq-route" aria-label="Approval route">
      {steps.map((step) => {
        const [tone, icon] = STEP_LOOK[step.status] ?? STEP_LOOK.WAITING
        return (
          <li key={step.id ?? step.stepNo} className={`zrv-ir-detail-milestone ${tone}`.trim()}>
            <span className="zrv-ir-detail-milestone__dot" aria-hidden="true">
              <OrvexaIcon name={icon} size={13} />
            </span>
            <span className="th-rq-route__body">
              <span className="zrv-ir-detail-milestone__label">
                {step.stepNo}. {step.label}
              </span>
              <small>{stepWhen(step)}</small>
              {(step.delegatedFromName || step.forwardedFromName) && (
                <small>
                  {step.delegatedFromName ? `On behalf of ${step.delegatedFromName}` : ''}
                  {step.delegatedFromName && step.forwardedFromName ? ' · ' : ''}
                  {step.forwardedFromName ? `Forwarded by ${step.forwardedFromName}` : ''}
                </small>
              )}
              {step.comments && step.status !== 'SKIPPED' && (
                <q className="th-rq-route__comment">{step.comments}</q>
              )}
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

/**
 * A person chooser over the Training Hub directory as a native select (safe inside the report
 * drawer, whose layer sits above floating lists).
 */
export function PersonChoice({ id, value, onChange, exclude = [], invalid = false, describedBy }) {
  const lookups = useLookups()
  const people = (lookups.data?.people ?? []).filter((p) => !exclude.includes(p.personId))
  return (
    <select
      id={id}
      className="ux-select zrv-hr-input"
      value={value ?? ''}
      disabled={lookups.status !== 'ready'}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      aria-busy={lookups.status === 'loading' || undefined}
      onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}
    >
      <option value="">
        {lookups.status === 'error'
          ? 'People could not be loaded'
          : lookups.status === 'loading'
            ? 'Loading people…'
            : 'Choose a person'}
      </option>
      {people.map((p) => (
        <option key={p.personId} value={p.personId}>
          {p.fullName}
          {p.personNumber ? ` (${p.personNumber})` : ''}
        </option>
      ))}
    </select>
  )
}

const MODES = Object.freeze([
  ['approve', 'Approve', 'check'],
  ['reject', 'Reject', 'x'],
  ['forward', 'Forward', 'forward'],
])

/**
 * Approve / reject / forward one request on the Training Hub approval chain, inline (report
 * drawer and request page). Rejections need a reason the employee sees; forwards a person.
 * @param {{ request: object, onDone?: (result: object) => void }} props
 */
export function DecisionPanel({ request: r, onDone }) {
  const uid = useId()
  const { reloadMe } = useTrainingHub()
  const action = useAdminAction()
  const [mode, setMode] = useState('approve')
  const [comment, setComment] = useState('')
  const [to, setTo] = useState(null)
  const [tried, setTried] = useState(false)
  const step = r.steps?.find((s) => s.status === 'PENDING')
  const length = comment.trim().length
  const problems = {
    comment:
      mode === 'reject' && length < MIN_REJECT_REASON
        ? `Give the employee a reason (at least ${MIN_REJECT_REASON} characters).`
        : '',
    to: mode === 'forward' && !to ? 'Choose who to forward the request to.' : '',
  }
  const shown = (key) => (tried ? problems[key] : '') || undefined

  const choose = (next) => {
    setMode(next)
    setTried(false)
    action.setFeedback(null)
  }
  const submit = async () => {
    setTried(true)
    if (problems.comment || problems.to) return
    const body =
      mode === 'forward'
        ? { action: 'forward', comment: comment.trim(), forwardTo: to }
        : { action: mode, comment: comment.trim() }
    const outcome = await action.run(() => trainingHubService.decide(r.id, body), {
      success: (result) => decisionMessage(r, result, mode),
    })
    if (outcome.status === 'success') {
      setComment('')
      setTo(null)
      setTried(false)
      reloadMe()
      onDone?.(outcome.value)
    }
  }

  return (
    <div className="th-rq-decide">
      <div className="th-rq-decide__modes" role="radiogroup" aria-label="Decision">
        {MODES.map(([value, label, icon]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            className={`th-rq-decide__mode th-rq-decide__mode--${value}`}
            onClick={() => choose(value)}
            disabled={action.pending}
          >
            <OrvexaIcon name={icon} size={15} />
            {label}
          </button>
        ))}
      </div>
      {step && (
        <p className="th-rq-decide__hint">
          Step {step.stepNo} of {r.steps.length} · {step.label}
          {step.delegatedFromName ? ` · on behalf of ${step.delegatedFromName}` : ''}
        </p>
      )}
      {mode === 'forward' && (
        <HrField id={`${uid}-to`} label="Forward to" required error={shown('to')}>
          <PersonChoice
            id={`${uid}-to`}
            value={to}
            onChange={setTo}
            exclude={[r.personId]}
            invalid={Boolean(shown('to'))}
            describedBy={shown('to') ? `${uid}-to-error` : undefined}
          />
        </HrField>
      )}
      <HrField
        id={`${uid}-comment`}
        label={
          mode === 'reject'
            ? 'Reason (the employee sees this)'
            : mode === 'forward'
              ? 'Note for the next approver'
              : 'Comment (optional)'
        }
        required={mode === 'reject'}
        error={shown('comment')}
      >
        <textarea
          id={`${uid}-comment`}
          className="ux-textarea zrv-hr-input"
          rows={3}
          maxLength={MAX_REASON}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
        />
      </HrField>
      <Feedback feedback={action.feedback} onDismiss={() => action.setFeedback(null)} />
      <div className="th-rq-decide__actions">
        <button
          type="button"
          className={`zrv-ir-btn ${mode === 'reject' ? 'zrv-ir-btn--danger' : 'zrv-ir-btn--primary'}`}
          onClick={submit}
          disabled={action.pending}
        >
          <OrvexaIcon name={MODES.find(([value]) => value === mode)[2]} size={16} />
          {action.pending
            ? 'Saving…'
            : mode === 'approve'
              ? 'Approve request'
              : mode === 'reject'
                ? 'Reject request'
                : 'Forward request'}
        </button>
      </div>
    </div>
  )
}
