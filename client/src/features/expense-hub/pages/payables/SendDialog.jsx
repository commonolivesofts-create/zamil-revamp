import { useState } from 'react'
import { useAdminAction } from '@/features/security-administration/useAdminData.js'
import { EhConfirm } from '../../components/EhDialogs.jsx'
import ChosenList from '../approvals/ChosenList.jsx'
import { runEach } from '../approvals/queueModel.js'
import { sendFeedback } from './payablesModel.js'

/**
 * Confirms and sends the chosen rows to Oracle Fusion, one request each: the server also sends
 * them one by one, and this way a long list shows its progress and never outlasts a request.
 * `send(row)` answers with one send result; `lineOf(row)`: { key, name, amount }.
 * `onDone` runs whatever the outcome, so the list always shows what Fusion really got.
 */
export default function SendDialog({
  rows,
  title,
  description,
  confirmLabel,
  noun,
  lineOf,
  send,
  onDone,
  onClose,
}) {
  const action = useAdminAction()
  const [progress, setProgress] = useState(0)
  const confirm = async () => {
    const outcome = await action.run(() => runEach(rows, send, setProgress), {
      success: (results) => sendFeedback(results, { noun, nameOf: (row) => lineOf(row).name }),
    })
    if (outcome.status !== 'ignored') onDone()
  }
  return (
    <EhConfirm
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      action={action}
      onConfirm={confirm}
      onClose={onClose}
    >
      <ChosenList rows={rows.map(lineOf)} progress={progress} />
    </EhConfirm>
  )
}
