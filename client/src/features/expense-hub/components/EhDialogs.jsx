// Dialogs that also work above the report drawer: they are rendered in <body>, so the drawer's
// own dialog styles never apply to them.
import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ConfirmDialog,
  Dialog,
  DialogActions,
  Feedback,
  Field,
} from '@/features/security-administration/components/AdminUi.jsx'

/** AdminUi's Dialog in <body>. */
export const EhDialog = (props) =>
  createPortal(
    <Dialog {...props} className={`eh-dialog ${props.className ?? ''}`.trim()} />,
    document.body,
  )

/** AdminUi's ConfirmDialog in <body>; `action` is a useAdminAction(). */
export const EhConfirm = ({ action, ...props }) =>
  createPortal(
    <ConfirmDialog
      {...props}
      className="eh-dialog"
      pending={action.pending}
      feedback={action.feedback}
    />,
    document.body,
  )

/**
 * Asks for one text (a reason, a comment, a purpose) before an action; `min={0}`: may stay empty.
 * `action` is a useAdminAction(); `onConfirm(text)` gets the trimmed text.
 */
export function ReasonDialog({
  title,
  description,
  label,
  confirmLabel,
  initial = '',
  min = 1,
  max = 500,
  required = 'Enter a reason.',
  danger = false,
  confirmDisabled = false,
  action,
  onConfirm,
  onClose,
  children,
}) {
  const id = useId()
  const [text, setText] = useState(initial)
  const [tried, setTried] = useState(false)
  const value = text.trim()
  const error =
    value.length < min ? required : value.length > max ? `Use at most ${max} characters.` : ''
  const submit = (event) => {
    event.preventDefault()
    event.stopPropagation()
    setTried(true)
    if (!error && !confirmDisabled && !action.pending) onConfirm(value)
  }
  return (
    <EhDialog title={title} description={description} onClose={onClose} busy={action.pending}>
      <form onSubmit={submit} noValidate>
        {children}
        <Field id={id} label={label} error={tried ? error : ''}>
          <textarea
            id={id}
            className="ux-textarea"
            rows={4}
            data-autofocus
            value={text}
            aria-invalid={(tried && Boolean(error)) || undefined}
            aria-describedby={tried && error ? `${id}-error` : undefined}
            onChange={(event) => setText(event.target.value)}
          />
        </Field>
        <Feedback feedback={action.feedback?.kind === 'success' ? null : action.feedback} />
        <DialogActions
          submit
          onCancel={onClose}
          pending={action.pending}
          confirmLabel={confirmLabel}
          confirmDisabled={confirmDisabled}
          danger={danger}
        />
      </form>
    </EhDialog>
  )
}
