import { useState } from 'react'
import { ConfirmDialog } from '@/features/security-administration/components/AdminUi.jsx'
import { Wf2Feedback } from './Wf2Ui.jsx'

const CONFIRM_TEXT = Object.freeze({
  publish: 'Publishing makes this version the one in use. It can never be edited afterwards; changes need a new version.',
  retire: 'Retiring takes this version out of use. Running requests keep the version they started with.',
  'request-changes': 'The version returns to draft. Explain what must change.',
})

// Maker/checker actions of a versioned object (from publicationActions()). `onAction(action,
// comment)` performs the request and resolves to the action outcome.
export default function PublicationBar({ actions, pending, feedback, onAction, onReload, disabled = false, note }) {
  const [dialog, setDialog] = useState(null)
  const [comment, setComment] = useState('')
  if (!actions.length) return note ? <p className="zrv-admin-hint">{note}</p> : null

  const run = async (action, text = null) => {
    const outcome = await onAction(action.action, text)
    if (outcome?.status === 'success') {
      setDialog(null)
      setComment('')
    }
  }

  return (
    <div className="zrv-wf2-publication">
      {note && <p className="zrv-admin-hint">{note}</p>}
      <div className="zrv-wf2-publication__actions">
        {actions.map((action) => (
          <button
            key={action.action}
            type="button"
            className={action.primary ? 'btn-primary' : 'btn-secondary'}
            disabled={pending || disabled}
            onClick={() => (action.comment || action.confirm ? setDialog(action) : run(action))}
          >
            {action.label}
          </button>
        ))}
      </div>
      {dialog && (
        <ConfirmDialog
          title={`${dialog.label}?`}
          description={CONFIRM_TEXT[dialog.action]}
          confirmLabel={dialog.label}
          danger={dialog.danger}
          pending={pending}
          feedback={feedback}
          confirmDisabled={dialog.comment && !comment.trim()}
          onClose={() => setDialog(null)}
          onConfirm={() => run(dialog, comment.trim() || null)}
        >
          <div className="field zrv-admin-field">
            <label htmlFor="wf2-publication-comment">{dialog.comment ? 'What must change' : 'Comment (optional)'}</label>
            <textarea
              id="wf2-publication-comment"
              className="ux-input"
              rows={3}
              maxLength={2000}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
            />
          </div>
        </ConfirmDialog>
      )}
      {!dialog && <Wf2Feedback feedback={feedback?.kind === 'success' ? null : feedback} onReload={onReload} />}
    </div>
  )
}
