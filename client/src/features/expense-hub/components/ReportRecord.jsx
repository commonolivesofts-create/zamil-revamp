import { useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import {
  DetailFacts,
  DetailSection,
  DetailSkeleton,
} from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { describeFailure } from '@/features/security-administration/adminFeedback.js'
import { ApiError } from '@/services/api/apiClient.js'
import { PATHS as WF2_PATHS } from '@/features/workflow-manager-v2/wf2Model.js'
import { REQUEST_STATUS_LABELS } from '@/features/workflow-manager-v2/wf2RuntimeModel.js'
import { useExpenseHub } from '../ExpenseHubContext.js'
import {
  CONTACT_LABEL,
  expenseTitle,
  fmtDate,
  fmtDateTime,
  fmtMoney,
  holderText,
  plural,
  reportTitle,
} from '../ehFormat.js'
import { PERMISSIONS } from '../ehRules.js'
import { EH_PATHS } from '../expenseHubPaths.js'
import { latestRound, roundSummary, sentBack } from '../reportModel.js'
import { claimsService } from '../services/claimsService.js'
import { requestActions } from '../services/requestActions.js'
import { useCanOpen } from '../useCanOpen.js'
import AccountingPreview from './AccountingPreview.jsx'
import AddExpensesDialog from './AddExpensesDialog.jsx'
import { ApprovalTimeline, HistoryList } from './ApprovalTimeline.jsx'
import { EhNote, StageTrack, StatusPill } from './EhBits.jsx'
import { EhConfirm, ReasonDialog } from './EhDialogs.jsx'
import ReportLines from './ReportLines.jsx'
import WaitingForYou from './WaitingForYou.jsx'

const LOADING = Object.freeze([
  { title: 'Expense report', icon: 'file-text', columns: 2, rows: 2 },
  { title: 'Expenses', icon: 'receipt', tone: 'mint', columns: 1, rows: 3 },
  { title: 'Approval steps', icon: 'route', tone: 'amber', columns: 1, rows: 3 },
])
// Submitting is refused for a reason only an administrator can remove: it stays on the page.
const ROUTE_REFUSALS = Object.freeze({
  APPROVAL_NOT_LIVE:
    'Approvals for expense reports are not switched on yet. Your administrator does this in Workflow Manager V2.',
  WORKFLOW_CANNOT_START:
    'The approval route could not be worked out, so the report is still a draft. Show your administrator this message.',
})
/** The toast says it in one line: the reasons stay on the report, where they can be read again. */
const shortRefusal = (error) => {
  if (!ROUTE_REFUSALS[error?.code]) throw error
  throw Object.assign(
    new ApiError('The report was not submitted. The reason is shown on the report.', {
      code: error.code,
      status: error.status,
    }),
    { cause: error },
  )
}
const NOT_FOUND = 'This report does not exist, or you do not have access to it.'

/**
 * One expense report in full, with every action the signed-in person has on it: figures, progress,
 * expenses with their receipts, approval steps, accounting preview and history. Used in the
 * report drawer (`layout="drawer"`, one column) and on the report page (`layout="page"`).
 * Someone whose decision it waits for is led to the approval request or to the audit.
 *
 * `onChanged(report)` after a change (lists reload), `onGone()` after the draft was deleted.
 */
export default function ReportRecord({ reportId, layout = 'page', onChanged, onGone }) {
  const report = useResource(`expense-hub:report:${reportId}`, (signal) =>
    claimsService.report(reportId, signal),
  )
  if (report.status === 'loading' && !report.data)
    return (
      <div className={layout === 'page' ? 'zrv-hr-card eh-panel' : undefined}>
        <DetailSkeleton sections={LOADING} />
      </div>
    )
  return (
    <ResourceState resource={report} label="the report" notFound={NOT_FOUND} empty={NOT_FOUND}>
      {(data) => (
        <Record
          report={data}
          layout={layout}
          reload={report.reload}
          onChanged={onChanged}
          onGone={onGone}
        />
      )}
    </ResourceState>
  )
}

function Record({ report, layout, reload, onChanged, onGone }) {
  const { me, units } = useExpenseHub()
  const canOpen = useCanOpen()
  const action = useAdminAction()
  const [dialog, setDialog] = useState(null)
  const [refusal, setRefusal] = useState(null)
  const { permissions: may } = report
  const lineIds = report.lines.map((line) => line.expenseId)
  const own = report.claimant.personId === me.user.personId
  const page = layout === 'page'

  const finish = () => {
    setDialog(null)
    setRefusal(null)
    reload()
    onChanged?.(report)
  }
  const run = async (operation, success) => {
    const outcome = await action.run(operation, { success })
    if (outcome.status === 'success') finish()
    return outcome
  }
  const save = (body, success) =>
    run(
      () =>
        claimsService.updateReport(report.reportId, {
          purpose: report.purpose,
          version: report.version,
          ...body,
        }),
      success,
    )
  const submit = async () => {
    const outcome = await run(
      () => claimsService.submitReport(report.reportId, report.version).catch(shortRefusal),
      'Submitted for approval.',
    )
    if (outcome.status !== 'failed') return
    // Kept beside the report: what is missing also shows in lists this page already has (the
    // profile's checks and the report's lines), which are read again.
    const { message, details } = describeFailure(outcome.error?.cause ?? outcome.error)
    setRefusal({
      code: outcome.error?.code,
      details: [...new Set(details.length ? details : [message])],
    })
    reload()
  }
  const withdraw = async (reason) => {
    const outcome = await run(
      () => requestActions.withdraw(report.workflow.current, reason),
      'Report withdrawn. It is a draft again.',
    )
    // Refused: an approver was faster, so the page shows what happened instead.
    if (outcome.status === 'failed') {
      setDialog(null)
      reload()
    }
  }
  const { question } = report.workflow
  const answer = async (text) => {
    const outcome = await run(
      () => requestActions.answer(question, text),
      'Answer sent. The approver can now decide.',
    )
    // Refused: the question was answered or withdrawn meanwhile, so the page shows that instead.
    if (outcome.status === 'failed') {
      setDialog(null)
      reload()
    }
  }
  const remove = async () => {
    const outcome = await action.run(() => claimsService.deleteReport(report.reportId), {
      success: 'Draft deleted. Its expenses are back in My expenses.',
    })
    if (outcome.status === 'success') onGone?.()
  }

  const back = sentBack(report)
  const refusedRoute = ROUTE_REFUSALS[refusal?.code]
  const mayWithdraw = may.canWithdraw && canOpen(WF2_PATHS.worklist)
  // An accountant may look at an audit that waits for someone else.
  const seesAudit =
    !may.canAudit &&
    report.status === 'PENDING_AUDIT' &&
    units(PERMISSIONS.AUDIT_MANAGE).includes(report.businessUnit)
  const missing = may.canSubmit && own ? me.prerequisites.checks.filter((check) => !check.ok) : []
  const blocked = may.canSubmit
    ? report.lines.filter((line) =>
        line.violations.some((violation) => violation.level === 'BLOCK'),
      )
    : []

  const mayAnswer = question?.canAnswer && canOpen(WF2_PATHS.worklist)
  const notes = (
    <>
      {question && (
        <EhNote
          icon="message-circle-question"
          tone="warn"
          title={
            question.canAnswer
              ? `${question.askedBy ?? 'An approver'} asks you`
              : `${question.askedBy ?? 'An approver'} asked ${question.askedTo ?? 'a colleague'}`
          }
        >
          <p>{question.text}</p>
          {may.canCompleteLines && (
            <p>
              Until you answer you can add receipts and change the descriptions. Amounts, types and
              dates stay as submitted.
            </p>
          )}
          {question.canAnswer && !mayAnswer && (
            <p>To answer you need access to My approvals. Ask your administrator for it.</p>
          )}
        </EhNote>
      )}
      {back && (
        <EhNote
          icon={back.outcome === 'REJECTED' ? 'circle-x' : 'undo-2'}
          tone={back.outcome === 'REJECTED' ? 'bad' : 'warn'}
          title={`${back.outcome === 'REJECTED' ? 'Rejected' : 'Sent back for correction'} by ${back.name} (${back.levelName})`}
        >
          {back.comment && <p>{back.comment}</p>}
        </EhNote>
      )}
      {(refusedRoute || (may.canSubmit && !report.workflow.live)) && (
        <EhNote
          icon="workflow"
          tone={refusedRoute ? 'bad' : 'warn'}
          title={refusedRoute ? 'The report was not submitted' : 'You cannot submit yet'}
        >
          <p>{refusedRoute ?? ROUTE_REFUSALS.APPROVAL_NOT_LIVE}</p>
          {refusal?.code === 'WORKFLOW_CANNOT_START' && (
            <ul>
              {refusal.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          )}
        </EhNote>
      )}
      {missing.length > 0 && (
        <EhNote icon="shield-alert" tone={refusal ? 'bad' : 'warn'} title="You cannot submit yet">
          <ul>
            {missing.map((check) => (
              <li key={check.code}>
                {check.message}
                {check.contact && ` ${CONTACT_LABEL[check.contact]}.`}
              </li>
            ))}
          </ul>
        </EhNote>
      )}
      {blocked.length > 0 && (
        <EhNote icon="circle-x" tone="bad" title="Some expenses break a blocking rule">
          <ul>
            {blocked.map((line) => (
              <li key={line.expenseId}>
                {expenseTitle(line)}:{' '}
                {line.violations.find((violation) => violation.level === 'BLOCK').message}
              </li>
            ))}
          </ul>
        </EhNote>
      )}
    </>
  )

  const summary = (
    <DetailSection
      label="Expense report"
      icon="file-text"
      title={reportTitle(report)}
      description={report.purpose}
      bare
    >
      <div className="eh-figure">
        <span>
          <b>{fmtMoney(report.netPayableSar)}</b>
          <small>
            Net payable · {plural(report.lineCount, 'expense')} · VAT {fmtMoney(report.vatSar)}
          </small>
        </span>
        <span className="eh-figure__pills">
          <StatusPill status={report.status} />
        </span>
      </div>
      {report.status !== 'DRAFT' && (
        <StageTrack status={report.status} holder={holderText(report.waitingOn)} />
      )}
      <DetailFacts
        facts={[
          ['Employee', report.claimant.fullName],
          ['Business unit', report.businessUnit],
          ['Report date', fmtDate(report.reportDate)],
          ['Submitted', report.submittedAt ? fmtDateTime(report.submittedAt) : 'Not submitted yet'],
          ...(report.fusion?.invoiceNumber
            ? [
                [
                  'Fusion invoice',
                  [report.fusion.invoiceNumber, report.fusion.status].filter(Boolean).join(' · '),
                ],
                [
                  'Payment',
                  report.fusion.paymentRef
                    ? [
                        report.fusion.paymentRef,
                        report.fusion.paidAt && fmtDateTime(report.fusion.paidAt),
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : 'Not paid yet',
                ],
              ]
            : []),
        ]}
      />
      {notes}
      {report.fusion?.syncError && (
        <EhNote icon="triangle-alert" tone="bad" title="Oracle Fusion reported a problem">
          <p>{report.fusion.syncError}</p>
        </EhNote>
      )}
    </DetailSection>
  )

  const actions = (
    <div className="eh-actions">
      {may.canSubmit && (
        <button
          type="button"
          className="zrv-ir-btn zrv-ir-btn--primary"
          onClick={submit}
          disabled={action.pending}
        >
          <OrvexaIcon name="send" size={16} />
          {action.pending ? 'Working…' : 'Submit for approval'}
        </button>
      )}
      {mayAnswer && (
        <button
          type="button"
          className="zrv-ir-btn zrv-ir-btn--primary"
          onClick={() => setDialog('answer')}
          disabled={action.pending}
        >
          <OrvexaIcon name="send" size={16} />
          Answer
        </button>
      )}
      {may.canCorrect && (
        <button
          type="button"
          className="zrv-ir-btn zrv-ir-btn--primary"
          disabled={action.pending}
          onClick={() =>
            run(
              () => claimsService.correctReport(report.reportId, report.version),
              'Report reopened. Make your changes and submit it again.',
            )
          }
        >
          <OrvexaIcon name="rotate-ccw" size={16} />
          Correct and resubmit
        </button>
      )}
      {seesAudit && (
        <Link className="zrv-ir-btn" to={EH_PATHS.auditReport(report.reportId)}>
          <OrvexaIcon name="shield-check" size={16} />
          Open the audit
        </Link>
      )}
      {may.canEditPurpose && (
        <button type="button" className="zrv-ir-btn" onClick={() => setDialog('purpose')}>
          <OrvexaIcon name="pencil" size={16} />
          Edit purpose
        </button>
      )}
      {mayWithdraw && (
        <button type="button" className="zrv-ir-btn" onClick={() => setDialog('withdraw')}>
          <OrvexaIcon name="undo-2" size={16} />
          Withdraw
        </button>
      )}
      {may.canDelete && (
        <button
          type="button"
          className="zrv-ir-btn zrv-ir-btn--danger"
          onClick={() => setDialog('delete')}
        >
          <OrvexaIcon name="trash-2" size={16} />
          Delete draft
        </button>
      )}
      {!page && (
        <Link className="zrv-ir-btn" to={EH_PATHS.report(report.reportId)}>
          <OrvexaIcon name="external-link" size={16} />
          Open report page
        </Link>
      )}
      {may.canWithdraw && !mayWithdraw && (
        <p className="eh-quiet">
          To withdraw this report you need access to My approvals. Ask your administrator for it.
        </p>
      )}
    </div>
  )

  const expenses = (
    <DetailSection
      label="Expenses"
      icon="receipt"
      title="Expenses"
      description={plural(report.lineCount, 'expense')}
      tone="mint"
      bare={page}
    >
      <ReportLines
        lines={report.lines}
        canOpen={may.canEdit || may.canCompleteLines}
        busy={action.pending}
        onRemove={
          may.canEdit
            ? (expenseId) =>
                save(
                  { expenseIds: lineIds.filter((id) => id !== expenseId) },
                  'Expense removed from the report. It is back in My expenses.',
                )
            : undefined
        }
      />
      {may.canEdit && (
        <button type="button" className="zrv-ir-btn eh-start" onClick={() => setDialog('add')}>
          <OrvexaIcon name="plus" size={16} />
          Add expenses
        </button>
      )}
    </DetailSection>
  )
  const accounting = (
    <Disclosure icon="landmark" title="Accounting preview" bare={page}>
      <AccountingPreview reportId={report.reportId} version={report.version} />
    </Disclosure>
  )
  const round = latestRound(report)
  const route = (
    <DetailSection
      label="Approval steps"
      icon="route"
      title="Approval steps"
      description={round ? roundSummary(round, REQUEST_STATUS_LABELS) : 'Set when you submit'}
      tone="amber"
      bare={page}
    >
      <ApprovalTimeline workflow={report.workflow} />
    </DetailSection>
  )
  const history = (
    <DetailSection label="History" icon="history" title="History" bare={page}>
      <HistoryList history={report.history} />
    </DetailSection>
  )

  return (
    <>
      {page && <WaitingForYou report={report} />}
      {page ? (
        <div className="eh-record">
          <div className="eh-record__col">
            <section className="zrv-hr-card eh-panel">
              {summary}
              {actions}
            </section>
            <section className="zrv-hr-card eh-panel">{expenses}</section>
            <section className="zrv-hr-card eh-panel">{accounting}</section>
          </div>
          <div className="eh-record__col">
            <section className="zrv-hr-card eh-panel">{route}</section>
            <section className="zrv-hr-card eh-panel">{history}</section>
          </div>
        </div>
      ) : (
        <div className="eh-record-stack">
          <WaitingForYou report={report} />
          {summary}
          {expenses}
          {route}
          {accounting}
          {history}
          {actions}
        </div>
      )}
      {dialog === 'purpose' && (
        <ReasonDialog
          title="Edit purpose"
          label="Business purpose"
          initial={report.purpose}
          min={3}
          required="Enter the business purpose (at least 3 characters)."
          confirmLabel="Save"
          action={action}
          onConfirm={(purpose) => save({ purpose }, 'Purpose updated.')}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'add' && (
        <AddExpensesDialog
          action={action}
          onAdd={(ids) =>
            save(
              { expenseIds: [...lineIds, ...ids] },
              `${plural(ids.length, 'expense')} added to the report.`,
            )
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'answer' && (
        <ReasonDialog
          title="Answer the question"
          description={`${question?.text ?? ''} You can answer once, so add missing receipts first.`}
          label="Your answer"
          max={1000}
          required="Write your answer."
          confirmLabel="Send answer"
          action={action}
          onConfirm={answer}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'withdraw' && (
        <ReasonDialog
          title="Withdraw this report?"
          description="Its approval stops and the report is a draft again. You can change it and submit it once more."
          label="Reason"
          max={1000}
          confirmLabel="Withdraw"
          action={action}
          onConfirm={withdraw}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'delete' && (
        <EhConfirm
          title="Delete this draft?"
          description="The report is removed and its expenses go back to My expenses."
          confirmLabel="Delete draft"
          danger
          action={action}
          onConfirm={remove}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  )
}

/** A section that loads its content only when it is opened. */
function Disclosure({ icon, title, bare, children }) {
  const [open, setOpen] = useState(false)
  return (
    <DetailSection
      label={title}
      icon={icon}
      title={title}
      description="The entries Oracle Fusion gets for this report"
      bare={bare}
    >
      <button
        type="button"
        className="zrv-ir-btn eh-start"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <OrvexaIcon name={open ? 'chevron-up' : 'chevron-down'} size={15} />
        {open ? 'Hide entries' : 'Show entries'}
      </button>
      {open && children}
    </DetailSection>
  )
}
