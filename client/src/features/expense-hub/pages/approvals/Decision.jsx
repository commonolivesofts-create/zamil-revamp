import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useAdminAction } from '@/features/security-administration/useAdminData.js'
import { EhConfirm, ReasonDialog } from '../../components/EhDialogs.jsx'
import { fmtMoney, plural } from '../../ehFormat.js'
import { sumSar } from '../../ehRules.js'
import { approvalsService } from '../../services/approvalsService.js'
import ChosenList from './ChosenList.jsx'
import { runEach } from './queueModel.js'

const DECISIONS = Object.freeze({
  approve: {
    title: (step) => `Approve ${step.reportNumber}?`,
    description: (step) =>
      `${fmtMoney(step.totalSar)} for ${step.claimantName}. It goes to the next step, or to Finance for payment when yours is the last.`,
    label: 'Comment (optional)',
    min: 0,
    confirmLabel: 'Approve',
    run: approvalsService.approve,
    success: 'Approved.',
  },
  reject: {
    title: (step) => `Reject ${step.reportNumber}?`,
    description: () =>
      'The claimant sees your reason and can correct the report and submit it again.',
    label: 'Reason',
    confirmLabel: 'Reject',
    danger: true,
    run: approvalsService.reject,
    success: 'Rejected. The claimant has been told.',
  },
  info: {
    title: () => 'Ask for more information',
    description: () => 'The report stays with you. The claimant gets your question by email.',
    label: 'Your question',
    required: 'Enter your question.',
    confirmLabel: 'Send question',
    run: approvalsService.requestInfo,
    success: 'Question sent to the claimant.',
  },
})

/**
 * Asks for one decision and sends it. `step`: { stepId, reportNumber, claimantName, totalSar }.
 * `onDone(kind, ok)` runs after a refusal too: the step may have been decided or withdrawn
 * meanwhile, so what is on screen must be read again.
 */
export function DecisionDialog({ kind, step, onDone, onClose }) {
  const action = useAdminAction()
  const { title, description, run, success, ...dialog } = DECISIONS[kind]
  const confirm = async (text) => {
    const outcome = await action.run(() => run(step.stepId, text), { success })
    if (outcome.status !== 'ignored') onDone(kind, outcome.status === 'success')
  }
  return (
    <ReasonDialog
      {...dialog}
      title={title(step)}
      description={description(step)}
      max={1000}
      action={action}
      onConfirm={confirm}
      onClose={onClose}
    />
  )
}

/** Approves several unflagged reports, one after the other. */
export function BulkApproveDialog({ rows, onDone, onClose }) {
  const action = useAdminAction()
  const [progress, setProgress] = useState(0)
  const approve = async () => {
    const outcome = await action.run(
      () => runEach(rows, (row) => approvalsService.approve(row.stepId), setProgress),
      {
        success: (results) => {
          const failed = results.filter((result) => result.error)
          const done = results.length - failed.length
          if (!failed.length) return `${plural(done, 'report')} approved.`
          return {
            kind: done ? 'warning' : 'error',
            title: done ? 'Some reports were not approved' : 'Nothing was approved',
            message: `${plural(done, 'report')} approved, ${failed.length} not.`,
            details: failed.map(({ row, error }) => `${row.reportNumber}: ${error.message}`),
          }
        },
      },
    )
    if (outcome.status !== 'ignored') onDone()
  }
  return (
    <EhConfirm
      title={`Approve ${plural(rows.length, 'report')}?`}
      description={`${fmtMoney(sumSar(rows.map((row) => row.totalSar)))} in total. None of them is flagged.`}
      confirmLabel={`Approve ${plural(rows.length, 'report')}`}
      action={action}
      onConfirm={approve}
      onClose={onClose}
    >
      <ChosenList
        progress={progress}
        rows={rows.map((row) => ({
          key: row.stepId,
          name: `${row.reportNumber} · ${row.claimantName}`,
          amount: fmtMoney(row.totalSar),
        }))}
      />
    </EhConfirm>
  )
}

/** Approve, reject and ask, below a report the approver has open. */
export function DecisionButtons({ report, onDone }) {
  const [kind, setKind] = useState(null)
  const stepId = report.permissions.actionableStepId
  if (stepId === null) return null
  return (
    <>
      <button
        type="button"
        className="zrv-ir-btn zrv-ir-btn--primary"
        onClick={() => setKind('approve')}
      >
        <OrvexaIcon name="check" size={16} />
        Approve
      </button>
      <button
        type="button"
        className="zrv-ir-btn zrv-ir-btn--danger"
        onClick={() => setKind('reject')}
      >
        <OrvexaIcon name="x" size={16} />
        Reject
      </button>
      <button type="button" className="zrv-ir-btn" onClick={() => setKind('info')}>
        <OrvexaIcon name="message-circle-question" size={16} />
        Ask for information
      </button>
      {kind && (
        <DecisionDialog
          kind={kind}
          step={{
            stepId,
            reportNumber: report.reportNumber,
            claimantName: report.claimant.fullName,
            totalSar: report.totalSar,
          }}
          onDone={(done, ok) => {
            setKind(null)
            onDone(done, ok)
          }}
          onClose={() => setKind(null)}
        />
      )}
    </>
  )
}
