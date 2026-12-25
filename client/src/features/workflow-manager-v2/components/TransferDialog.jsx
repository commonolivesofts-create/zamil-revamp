import { useState } from 'react'
import { Dialog, DialogActions, Field } from '@/features/security-administration/components/AdminUi.jsx'
import PersonPicker from '../delegations/PersonPicker.jsx'
import useWf2Action from '../useWf2Action.js'
import { TRANSFER_HINTS, TRANSFER_LABELS } from '../wf2RuntimeModel.js'
import { wf2Service } from '../wf2Service.js'
import { Wf2Feedback } from './Wf2Ui.jsx'

// Forward / Reassign one task to another person (E3). `kinds` are the transfers offered;
// `commentRequired` lists the kinds that need a comment (an administrator always gives one).
export default function TransferDialog({ task, kinds, commentRequired, holderName, onClose, onDone }) {
  const action = useWf2Action()
  const [kind, setKind] = useState(kinds[0])
  const [person, setPerson] = useState(null)
  const [comment, setComment] = useState('')
  const [touched, setTouched] = useState(false)
  const needsComment = commentRequired.includes(kind)
  const errors = {
    person: person ? null : 'Choose who receives the task.',
    comment: needsComment && !comment.trim() ? 'A comment is required for this action.' : null,
  }

  const submit = async () => {
    setTouched(true)
    if (errors.person || errors.comment) {
      document.getElementById(errors.person ? 'wf2-transfer-person' : 'wf2-transfer-comment')?.focus()
      return
    }
    const outcome = await action.run(() =>
      wf2Service.transfer(task.taskId, { kind, toUserId: person.userId, comment: comment.trim() || null, rowVersion: task.rowVersion }),
    )
    if (outcome.status === 'success') onDone(`${kind === 'FORWARD' ? 'Forwarded' : 'Reassigned'} to ${person.fullName ?? person.employeeNumber}.`, outcome)
    else if (outcome.status === 'unknown') onDone(null)
  }

  return (
    <Dialog
      title={kinds.length > 1 ? 'Pass the task on' : `${TRANSFER_LABELS[kind]} the task`}
      description={holderName ? `Currently with ${holderName}. ${TRANSFER_HINTS[kind]}` : TRANSFER_HINTS[kind]}
      onClose={onClose}
      busy={action.pending}
    >
      <form
        className="zrv-wf2-step"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {kinds.length > 1 && (
          <fieldset className="zrv-wf2-rules">
            <legend>Action</legend>
            <div className="zrv-wf2-checks">
              {kinds.map((k) => (
                <label key={k} className="zrv-wf2-check">
                  <input type="radio" name="wf2-transfer-kind" checked={kind === k} onChange={() => setKind(k)} />
                  {TRANSFER_LABELS[k]}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <PersonPicker
          id="wf2-transfer-person"
          label="New holder"
          value={person}
          onChange={setPerson}
          disabled={action.pending}
          search={(text) => wf2Service.searchTaskPeople(text)}
          error={touched ? errors.person : null}
          hint="Only people who can sign in are offered."
        />
        <Field id="wf2-transfer-comment" label={needsComment ? 'Reason' : 'Reason (optional)'} error={touched ? errors.comment : null}>
          <textarea id="wf2-transfer-comment" className="ux-input" rows={3} maxLength={4000} value={comment} disabled={action.pending} onChange={(e) => setComment(e.target.value)} />
        </Field>
        <Wf2Feedback feedback={action.feedback?.kind === 'success' ? null : action.feedback} focus />
        <DialogActions onCancel={onClose} pending={action.pending} pendingLabel="Saving…" confirmLabel={TRANSFER_LABELS[kind]} submit />
      </form>
    </Dialog>
  )
}
