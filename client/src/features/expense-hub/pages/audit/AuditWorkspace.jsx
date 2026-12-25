import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import { PATHS as WF2_PATHS } from '@/features/workflow-manager-v2/wf2Model.js'
import {
  DetailFacts,
  DetailSection,
} from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import AccountingPreview from '../../components/AccountingPreview.jsx'
import { EhNote, EhPill, StatusPill } from '../../components/EhBits.jsx'
import { ReasonDialog } from '../../components/EhDialogs.jsx'
import {
  expenseTitle,
  fmtDateTime,
  fmtMoney,
  holderText,
  plural,
  reportTitle,
} from '../../ehFormat.js'
import { EH_PATHS } from '../../expenseHubPaths.js'
import { auditService } from '../../services/auditService.js'
import { claimsService } from '../../services/claimsService.js'
import { requestActions } from '../../services/requestActions.js'
import { useCanOpen } from '../../useCanOpen.js'
import { REASON_LABEL } from '../queue/queueModel.js'
import AuditLine from './AuditLine.jsx'
import { isChanged, receiptCount } from './auditModel.js'

const NOT_FOUND = 'This report does not exist, or you do not have access to it.'

export default function AuditWorkspace({ reportId }) {
  const report = useResource(`expense-hub:audit:${reportId}`, (signal) =>
    claimsService.report(reportId, signal),
  )
  return (
    <ResourceState
      resource={report}
      label="the report"
      loadingVariant="detail"
      notFound={NOT_FOUND}
      empty={NOT_FOUND}
    >
      {(data) => <Workspace report={data} reload={report.reload} />}
    </ResourceState>
  )
}

function Workspace({ report, reload }) {
  const canOpen = useCanOpen()
  const navigate = useNavigate()
  const action = useAdminAction()
  const [drafts, setDrafts] = useState({})
  const [dialog, setDialog] = useState(null)
  const mayAct = report.permissions.canAudit
  // The decision itself is a workflow action, which has its own permission.
  const mayDecide = mayAct && canOpen(WF2_PATHS.worklist)
  const receipts = receiptCount(report.lines)
  const unsaved = report.lines.filter((line) => isChanged(line, drafts[line.expenseId]))

  const setDraft = (expenseId, draft) =>
    setDrafts((current) => ({ ...current, [expenseId]: draft }))
  const act = async (operation, success) => {
    const outcome = await action.run(operation, { success })
    // Read it again after a refusal too: someone else may have finished the audit.
    if (outcome.status !== 'ignored') reload()
    return outcome.status === 'success'
  }
  const verify = (receiptId) =>
    act(() => auditService.verifyReceipt(report.reportId, receiptId), 'Receipt verified.')
  const adjust = async (expenseId, body) => {
    const saved = await act(
      () => auditService.adjustLine(report.reportId, expenseId, body),
      Number(body.approvedAmount) === 0
        ? 'Expense disallowed. The claimant has been told.'
        : 'Amount adjusted. The claimant has been told.',
    )
    // Equal to what was saved, so it stops counting as a change when the report is read again.
    if (saved) setDraft(expenseId, { amount: body.approvedAmount, reason: body.reason })
  }
  const decide = async (decision, comment, success) => {
    const outcome = await action.run(
      () => requestActions.decide(report.workflow.myTask, decision, comment),
      { success },
    )
    if (outcome.status === 'success') navigate(EH_PATHS.audit)
    // The dialog stays open only when its own field is what is missing.
    else if (outcome.status !== 'ignored' && outcome.error?.code !== 'COMMENT_REQUIRED') {
      setDialog(null)
      reload()
    }
  }

  const facts = (
    <dl className="eh-ap-sums">
      <div>
        <dt>Claimed</dt>
        <dd>{fmtMoney(report.totalSar)}</dd>
      </div>
      <div>
        <dt>Approved</dt>
        <dd>{fmtMoney(report.cashSar)}</dd>
      </div>
      <div className="eh-ap-sums__net">
        <dt>Net payable</dt>
        <dd>{fmtMoney(report.netPayableSar)}</dd>
      </div>
      <div>
        <dt>Receipts</dt>
        <dd>
          {receipts.total ? `${receipts.done} of ${receipts.total} verified` : 'None attached'}
        </dd>
      </div>
    </dl>
  )
  const buttons = (
    <>
      <button
        type="button"
        className="zrv-ir-btn zrv-ir-btn--danger"
        disabled={action.pending}
        onClick={() => setDialog('reject')}
      >
        Reject
      </button>
      <button
        type="button"
        className="zrv-ir-btn zrv-ir-btn--primary"
        disabled={action.pending}
        onClick={() => setDialog('release')}
      >
        <OrvexaIcon name="badge-check" size={16} />
        Release for payment
      </button>
    </>
  )

  return (
    <div className="eh-ap-audit">
      <section className="zrv-hr-card eh-panel eh-ap-audit__head">
        <DetailSection
          label="Expense report"
          icon="shield-check"
          title={reportTitle(report)}
          description={report.purpose}
          bare
        >
          <DetailFacts
            columns={4}
            facts={[
              ['Employee', `${report.claimant.fullName} · ${report.claimant.personNumber}`],
              ['Business unit', report.businessUnit],
              ['Submitted', fmtDateTime(report.submittedAt)],
              ['Expenses', plural(report.lineCount, 'expense')],
            ]}
          />
        </DetailSection>
        <div className="eh-ap-why">
          <StatusPill status={report.status} />
          {report.audit && (
            <>
              <span>Selected because</span>
              {report.audit.reasons.map((reason) => (
                <EhPill key={reason} tone="warn">
                  {REASON_LABEL[reason] ?? reason}
                </EhPill>
              ))}
              {report.audit.outcome && (
                <span>
                  {report.audit.outcome === 'RELEASED' ? 'Released' : 'Rejected'} by{' '}
                  {report.audit.auditorName ?? 'the accountant'}
                </span>
              )}
            </>
          )}
          <span className="eh-ap-why__links">
            <Link className="zrv-ir-btn" to={EH_PATHS.audit}>
              <OrvexaIcon name="arrow-left" size={15} />
              Audit queue
            </Link>
            <Link className="zrv-ir-btn" to={EH_PATHS.report(report.reportId)}>
              <OrvexaIcon name="route" size={15} />
              Approvals and history
            </Link>
          </span>
        </div>
        {!mayAct && (
          <EhNote icon="lock" title="You can look at this report but not change it">
            <p>
              {report.status === 'PENDING_AUDIT' && report.waitingOn
                ? `${holderText(report.waitingOn)}.`
                : 'It is not in audit.'}
            </p>
          </EhNote>
        )}
        {mayAct && !mayDecide && (
          <EhNote icon="lock" tone="warn" title="You cannot release or reject yet">
            <p>You need access to My approvals to decide. Ask your administrator for it.</p>
          </EhNote>
        )}
      </section>

      <div className="eh-ap-audit__main">
        <ul className="eh-ap-audit__lines" aria-label="Expenses">
          {report.lines.map((line) => (
            <li key={line.expenseId}>
              <AuditLine
                line={line}
                mayAct={mayAct}
                busy={action.pending}
                draft={drafts[line.expenseId]}
                onDraft={(draft) => setDraft(line.expenseId, draft)}
                onVerify={verify}
                onAdjust={adjust}
                action={action}
              />
            </li>
          ))}
        </ul>
        <section className="zrv-hr-card eh-panel">
          <DetailSection
            label="Accounting preview"
            icon="landmark"
            title="Accounting preview"
            description="The entries Oracle Fusion gets for this report"
            bare
          >
            <AccountingPreview reportId={report.reportId} version={report.version} />
          </DetailSection>
        </section>
      </div>

      <aside className="eh-ap-audit__side" aria-label="Totals and decision">
        <section className="zrv-hr-card eh-panel">
          {facts}
          {mayDecide && <div className="eh-ap-decide">{buttons}</div>}
        </section>
      </aside>

      {mayDecide && (
        <div className="eh-savebar eh-ap-savebar">
          <span>
            <b>{fmtMoney(report.netPayableSar)}</b>
          </span>
          <div className="eh-ap-decide">{buttons}</div>
        </div>
      )}

      {dialog === 'release' && (
        <ReasonDialog
          title="Release this report?"
          description={`It becomes ready for payment with a net payable of ${fmtMoney(report.netPayableSar)}. The claimant is told.`}
          label="Comment (optional)"
          min={0}
          max={1000}
          confirmLabel="Release for payment"
          confirmDisabled={unsaved.length > 0}
          action={action}
          onConfirm={(comment) => decide('APPROVE', comment, 'Released. Ready for payment.')}
          onClose={() => setDialog(null)}
        >
          {unsaved.length > 0 ? (
            <EhNote icon="triangle-alert" tone="bad" title="Some changes are not saved">
              <p>
                Save or undo the amount and reason of {unsaved.map(expenseTitle).join(', ')} first.
              </p>
            </EhNote>
          ) : (
            receipts.done < receipts.total && (
              <EhNote icon="info" tone="warn">
                <p>
                  {plural(receipts.total - receipts.done, 'receipt')} not marked as verified yet.
                </p>
              </EhNote>
            )
          )}
        </ReasonDialog>
      )}
      {dialog === 'reject' && (
        <ReasonDialog
          title={`Reject ${reportTitle(report)}?`}
          description="The claimant sees your reason and can correct the report and submit it again."
          label="Reason"
          max={1000}
          confirmLabel="Reject"
          danger
          action={action}
          onConfirm={(reason) => decide('REJECT', reason, 'Rejected. The claimant has been told.')}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}
