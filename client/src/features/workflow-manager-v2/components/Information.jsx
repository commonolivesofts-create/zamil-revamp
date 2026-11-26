import { useState } from 'react'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  Badge,
  ConfirmDialog,
  Dialog,
  DialogActions,
  Field,
  Panel,
} from '@/features/security-administration/components/AdminUi.jsx'
import PersonPicker from '../delegations/PersonPicker.jsx'
import useWf2Action from '../useWf2Action.js'
import { wf2Service } from '../wf2Service.js'
import { Wf2Feedback } from './Wf2Ui.jsx'

const RFI_STATUS = { OPEN: ['Waiting for the answer', 'warn'], ANSWERED: ['Answered', 'good'], CANCELLED: ['Withdrawn', 'neutral'] }

/**
 * Requests for information of a request (E4): every question and answer, the answer form for the
 * person asked, and Withdraw for the approver who asked (or an administrator).
 * `action` is the page's action runner; `onChanged(message)` reloads the request.
 */
export function InformationPanel({ request, action, onChanged }) {
  const [answer, setAnswer] = useState('')
  const [problem, setProblem] = useState(null)
  const [withdrawing, setWithdrawing] = useState(false)
  const [reason, setReason] = useState('')
  const open = request.openRfi
  if (!request.rfis.length) return null

  const sendAnswer = async () => {
    if (!answer.trim()) {
      setProblem('Write the answer.')
      document.getElementById('wf2-rfi-answer')?.focus()
      return
    }
    setProblem(null)
    const outcome = await action.run(() => wf2Service.answerInfo(open.rfiId, { answer: answer.trim(), rowVersion: open.rowVersion }), {
      success: 'Answer sent. The approver can now decide.',
    })
    if (outcome.status === 'success' || outcome.status === 'unknown') onChanged()
  }

  return (
    <Panel title="Information requested" description="Questions asked by approvers and their answers. While a question is open, the request waits.">
      <ol className="zrv-wf2-rfis">
        {request.rfis.map((q) => (
          <li key={q.rfiId}>
            <div className="zrv-wf2-run__head">
              <b>{q.askedByName ?? 'An approver'}</b> asked <b>{q.askedToName ?? 'a colleague'}</b>
              <Badge tone={RFI_STATUS[q.status][1]}>{RFI_STATUS[q.status][0]}</Badge>
              <small className="zrv-admin-sub">{formatInstant(q.askedAt)}</small>
            </div>
            <q>{q.question}</q>
            {q.answer && (
              <p className="zrv-wf2-rfi-answer">
                <b>Answer</b> ({formatInstant(q.answeredAt)}): {q.answer}
              </p>
            )}
          </li>
        ))}
      </ol>
      {open?.canAnswer && (
        <div className="zrv-wf2-step">
          <div className="field zrv-admin-field">
            <label htmlFor="wf2-rfi-answer">Your answer</label>
            <textarea
              id="wf2-rfi-answer"
              className="ux-input"
              rows={4}
              maxLength={4000}
              value={answer}
              disabled={action.pending}
              aria-invalid={problem ? 'true' : undefined}
              aria-describedby={problem ? 'wf2-rfi-answer-problem' : undefined}
              onChange={(e) => setAnswer(e.target.value)}
            />
            {problem && (
              <small id="wf2-rfi-answer-problem" className="zrv-auth-field-error">
                {problem}
              </small>
            )}
            <small className="zrv-admin-hint">You can answer once. Everyone involved in the request sees the answer.</small>
          </div>
          <div className="zrv-wf2-form-actions zrv-wf2-form-actions--start">
            <button type="button" className="btn-primary" disabled={action.pending} onClick={sendAnswer}>
              {action.pending ? 'Sending…' : 'Send answer'}
            </button>
          </div>
        </div>
      )}
      {open?.canWithdraw && (
        <div className="zrv-wf2-form-actions zrv-wf2-form-actions--start">
          <button type="button" className="btn-secondary" disabled={action.pending} onClick={() => { setReason(''); setWithdrawing(true) }}>
            Withdraw the question
          </button>
        </div>
      )}
      {withdrawing && (
        <ConfirmDialog
          title="Withdraw the question?"
          description="The request continues without the answer; the approver can decide again."
          confirmLabel="Withdraw"
          pending={action.pending}
          feedback={action.feedback}
          onClose={() => setWithdrawing(false)}
          onConfirm={async () => {
            const outcome = await action.run(() => wf2Service.withdrawInfo(open.rfiId, { rowVersion: open.rowVersion, comment: reason.trim() || null }), {
              success: 'Question withdrawn.',
            })
            if (outcome.status !== 'ignored') {
              setWithdrawing(false)
              onChanged()
            }
          }}
        >
          <Field id="wf2-rfi-withdraw-reason" label="Reason (optional)">
            <textarea id="wf2-rfi-withdraw-reason" className="ux-input" rows={2} maxLength={4000} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </ConfirmDialog>
      )}
    </Panel>
  )
}

/** Ask one person (the requester unless another person is chosen) a question about the request. */
export function AskInfoDialog({ task, requesterName, onClose, onDone }) {
  const action = useWf2Action()
  const [person, setPerson] = useState(null)
  const [question, setQuestion] = useState('')
  const [touched, setTouched] = useState(false)
  const problem = question.trim() ? null : 'Write the question.'

  const submit = async () => {
    setTouched(true)
    if (problem) {
      document.getElementById('wf2-rfi-question')?.focus()
      return
    }
    const outcome = await action.run(() =>
      wf2Service.askInfo(task.taskId, { toUserId: person?.userId ?? null, question: question.trim(), rowVersion: task.rowVersion }),
    )
    if (outcome.status === 'success') onDone(`Question sent to ${person?.fullName ?? requesterName ?? 'the requester'}. The request waits for the answer.`)
    else if (outcome.status === 'unknown') onDone(null)
  }

  return (
    <Dialog
      title="Request information"
      description="The request waits until the question is answered. Only that person can answer, once."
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
        <PersonPicker
          id="wf2-rfi-person"
          label="Ask"
          value={person}
          onChange={setPerson}
          disabled={action.pending}
          search={(text) => wf2Service.searchTaskPeople(text)}
          hint={`Leave empty to ask the requester${requesterName ? ` (${requesterName})` : ''}.`}
        />
        <Field id="wf2-rfi-question" label="Question" error={touched ? problem : null}>
          <textarea id="wf2-rfi-question" className="ux-input" rows={4} maxLength={4000} value={question} disabled={action.pending} onChange={(e) => setQuestion(e.target.value)} />
        </Field>
        <Wf2Feedback feedback={action.feedback?.kind === 'success' ? null : action.feedback} focus />
        <DialogActions onCancel={onClose} pending={action.pending} pendingLabel="Sending…" confirmLabel="Send question" submit />
      </form>
    </Dialog>
  )
}
