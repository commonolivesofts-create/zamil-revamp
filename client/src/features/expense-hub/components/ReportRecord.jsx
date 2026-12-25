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
import { EH_PATHS } from '../expenseHubPaths.js'
import { claimsService } from '../services/claimsService.js'
import AccountingPreview from './AccountingPreview.jsx'
import AddExpensesDialog from './AddExpensesDialog.jsx'
import { EhNote, EhPill, StageTrack, StatusPill } from './EhBits.jsx'
import { EhConfirm, ReasonDialog } from './EhDialogs.jsx'
import ReportLines from './ReportLines.jsx'
import { HistoryList, StepTimeline } from './StepTimeline.jsx'

const LOADING = Object.freeze([
  { title: 'Expense report', icon: 'file-text', columns: 2, rows: 2 },
  { title: 'Expenses', icon: 'receipt', tone: 'mint', columns: 1, rows: 3 },
  { title: 'Approval steps', icon: 'route', tone: 'amber', columns: 1, rows: 3 },
])
const NOT_FOUND = 'This report does not exist, or you do not have access to it.'

/**
 * One expense report in full, with every action the signed-in person has on it: figures, progress,
 * expenses with their receipts, approval steps, accounting preview and history. Used in the
 * report drawer (`layout="drawer"`, one column) and on the report page (`layout="page"`).
 *
 * `onChanged(report)` after a change (lists reload), `onGone()` after the draft was deleted.
 * `decision(report, reload)`: what an approver may do here; the approvals page passes its own
 * buttons. Without it an approver or accountant gets a link to that page.
 */
export default function ReportRecord({ reportId, layout = 'page', onChanged, onGone, decision }) {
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
          decision={decision}
        />
      )}
    </ResourceState>
  )
}

function Record({ report, layout, reload, onChanged, onGone, decision }) {
  const { me } = useExpenseHub()
  const action = useAdminAction()
  const [dialog, setDialog] = useState(null)
  const [refused, setRefused] = useState(false)
  const { permissions: may } = report
  const lineIds = report.lines.map((line) => line.expenseId)
  const own = report.claimant.personId === me.user.personId
  const page = layout === 'page'

  const finish = () => {
    setDialog(null)
    setRefused(false)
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
      () => claimsService.submitReport(report.reportId, report.version),
      'Submitted for approval.',
    )
    // The refusal lists live on data this page already has: the profile and the report's lines.
    if (['PREREQUISITE_MISSING', 'POLICY_BLOCK'].includes(outcome.error?.code)) {
      setRefused(true)
      reload()
    }
  }
  const remove = async () => {
    const outcome = await action.run(() => claimsService.deleteReport(report.reportId), {
      success: 'Draft deleted. Its expenses are back in My expenses.',
    })
    if (outcome.status === 'success') onGone?.()
  }

  const question =
    report.infoRequested && report.history.find((entry) => entry.action === 'INFO_REQUESTED')
  const rejection =
    report.status === 'REJECTED' && report.history.find((entry) => entry.action === 'REJECTED')
  const missing = may.canSubmit && own ? me.prerequisites.checks.filter((check) => !check.ok) : []
  const blocked = may.canSubmit
    ? report.lines.filter((line) =>
        line.violations.some((violation) => violation.level === 'BLOCK'),
      )
    : []

  const notes = (
    <>
      {question && (
        <EhNote
          icon="message-circle-question"
          tone="warn"
          title={`${question.actorName ?? 'The approver'} asked for more information`}
        >
          <p>{question.comment}</p>
          {may.canReplyInfo && (
            <p>Reply here. You can also edit an expense to add a receipt or its justification.</p>
          )}
        </EhNote>
      )}
      {rejection && (
        <EhNote
          icon="circle-x"
          tone="bad"
          title={`Rejected by ${rejection.actorName ?? 'the approver'}${rejection.stepName ? ` (${rejection.stepName})` : ''}`}
        >
          <p>{rejection.comment}</p>
        </EhNote>
      )}
      {missing.length > 0 && (
        <EhNote icon="shield-alert" tone={refused ? 'bad' : 'warn'} title="You cannot submit yet">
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
          {report.infoRequested && <EhPill tone="warn">Information requested</EhPill>}
        </span>
      </div>
      {report.status !== 'DRAFT' && (
        <StageTrack status={report.status} holder={holderText(report.currentStep)} />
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
      {may.canReplyInfo && (
        <button
          type="button"
          className="zrv-ir-btn zrv-ir-btn--primary"
          onClick={() => setDialog('reply')}
        >
          <OrvexaIcon name="reply" size={16} />
          Reply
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
      {decision
        ? decision(report, finish)
        : may.actionableStepId !== null && (
            <Link
              className="zrv-ir-btn zrv-ir-btn--primary"
              to={EH_PATHS.approval(report.reportId)}
            >
              <OrvexaIcon name="clipboard-check" size={16} />
              Open in Expense approvals
            </Link>
          )}
      {may.canAudit && (
        <Link className="zrv-ir-btn" to={EH_PATHS.auditReport(report.reportId)}>
          <OrvexaIcon name="shield-check" size={16} />
          Open audit
        </Link>
      )}
      {may.canEditPurpose && (
        <button type="button" className="zrv-ir-btn" onClick={() => setDialog('purpose')}>
          <OrvexaIcon name="pencil" size={16} />
          Edit purpose
        </button>
      )}
      {may.canWithdraw && (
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
        canOpen={may.canEdit || may.canReplyInfo}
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
  const route = (
    <DetailSection
      label="Approval steps"
      icon="route"
      title="Approval steps"
      description={
        report.steps.length
          ? `${report.steps.filter((step) => step.status === 'APPROVED').length} of ${report.steps.length} approved`
          : 'Set when you submit'
      }
      tone="amber"
      bare={page}
    >
      <StepTimeline steps={report.steps} />
    </DetailSection>
  )
  const history = (
    <DetailSection label="History" icon="history" title="History" bare={page}>
      <HistoryList history={report.history} />
    </DetailSection>
  )

  return (
    <>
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
      {dialog === 'reply' && (
        <ReasonDialog
          title="Reply to the approver"
          description={question?.comment}
          label="Your answer"
          max={1000}
          required="Enter your answer."
          confirmLabel="Send reply"
          action={action}
          onConfirm={(text) =>
            run(() => claimsService.replyInfo(report.reportId, text), 'Reply sent.')
          }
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
      {dialog === 'withdraw' && (
        <EhConfirm
          title="Withdraw this report?"
          description="It goes back to Draft and the approver is told. You can change it and submit it again."
          confirmLabel="Withdraw"
          action={action}
          onConfirm={() =>
            run(
              () => claimsService.withdrawReport(report.reportId, report.version),
              'Report withdrawn.',
            )
          }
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
