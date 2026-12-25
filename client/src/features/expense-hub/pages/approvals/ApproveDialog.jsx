import { useState } from 'react'
import { useAdminAction } from '@/features/security-administration/useAdminData.js'
import { EhNote } from '../../components/EhBits.jsx'
import { EhConfirm } from '../../components/EhDialogs.jsx'
import { fmtMoney, plural } from '../../ehFormat.js'
import { sumSar } from '../../ehRules.js'
import { requestActions } from '../../services/requestActions.js'
import ChosenList from '../queue/ChosenList.jsx'
import { FLAG_LABEL, approvalFeedback, decideEach } from './approvalsModel.js'

const approve = (row) => requestActions.decide(row, 'APPROVE')

/**
 * Confirms and approves the chosen claims, one decision each. `onDone` runs whatever the outcome,
 * so the list always shows what is really still waiting.
 */
export default function ApproveDialog({ rows, onDone, onClose }) {
  const action = useAdminAction()
  const [progress, setProgress] = useState(0)
  const flags = [...new Set(rows.flatMap((row) => row.flags))]
  const confirm = async () => {
    const outcome = await action.run(() => decideEach(rows, approve, setProgress), {
      success: approvalFeedback,
    })
    if (outcome.status !== 'ignored') onDone()
  }
  return (
    <EhConfirm
      title={
        rows.length === 1
          ? `Approve ${rows[0].reportNumber}?`
          : `Approve ${plural(rows.length, 'claim')}?`
      }
      description={`${fmtMoney(sumSar(rows.map((row) => row.totalSar)))} in total. An approved claim goes to the next step, or to payment after the last one.`}
      confirmLabel={rows.length === 1 ? 'Approve' : `Approve ${plural(rows.length, 'claim')}`}
      action={action}
      onConfirm={confirm}
      onClose={onClose}
    >
      {flags.length > 0 && (
        <EhNote icon="triangle-alert" tone="warn" title="This claim is flagged">
          <p>{flags.map((flag) => FLAG_LABEL[flag] ?? flag).join(', ')}.</p>
        </EhNote>
      )}
      <ChosenList
        rows={rows.map((row) => ({
          key: row.taskId,
          name: `${row.reportNumber} · ${row.claimantName}`,
          amount: fmtMoney(row.totalSar),
        }))}
        progress={progress}
      />
    </EhConfirm>
  )
}
