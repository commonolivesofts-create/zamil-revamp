// Shared components of the Attendance setup pages (Shifts, Sub Shifts, Timetable, Occasions):
// status badges, the row Edit / Delete actions, the HR form dialog and the delete confirmation.
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import {
  Badge,
  ConfirmDialog,
  Dialog,
} from '@/features/security-administration/components/AdminUi.jsx'
import '@/styles/attendance-ops.css'

/** ACTIVE / INACTIVE badge (CI3 status pill). */
export function StatusBadge({ status }) {
  const value = String(status ?? '')
    .trim()
    .toUpperCase()
  if (!value) return '—'
  return <Badge tone={value === 'ACTIVE' ? 'good' : 'neutral'}>{value}</Badge>
}

/** Y / N as a Yes / No badge (CI3). */
export function YesNoBadge({ value }) {
  if (value === 'Y') return <Badge tone="good">Yes</Badge>
  if (value === 'N') return <Badge tone="neutral">No</Badge>
  return '—'
}

/** Edit / Delete buttons for a row; clicks do not open the row's drawer. */
export function AttRowActions({ label, onEdit, onDelete }) {
  const stop = (handler) => (event) => {
    event.stopPropagation()
    handler()
  }
  return (
    <span className="att-row-actions">
      <button
        type="button"
        className="zrv-ir-btn zrv-ir-btn--utility"
        title={`Edit ${label}`}
        aria-label={`Edit ${label}`}
        onClick={stop(onEdit)}
      >
        <OrvexaIcon name="pencil" size={15} />
      </button>
      <button
        type="button"
        className="zrv-ir-btn zrv-ir-btn--utility att-row-actions__delete"
        title={`Delete ${label}`}
        aria-label={`Delete ${label}`}
        onClick={stop(onDelete)}
      >
        <OrvexaIcon name="trash-2" size={15} />
      </button>
    </span>
  )
}

const NOTICE = Object.freeze({
  error: { className: 'zrv-admin-feedback--error', icon: 'circle-alert' },
  success: { className: 'zrv-admin-feedback--success', icon: 'circle-check' },
  warn: { className: 'att-notice--warn', icon: 'triangle-alert' },
})

/** A form-level message: error, success, or a warning to confirm. */
export function AttNotice({ tone = 'error', children }) {
  return (
    <div
      className={`zrv-admin-feedback ${NOTICE[tone].className}`}
      role={tone === 'success' ? 'status' : 'alert'}
    >
      <OrvexaIcon name={NOTICE[tone].icon} className="zrv-admin-feedback__icon" />
      <div>{children}</div>
    </div>
  )
}

/**
 * The add / edit dialog: an HR field grid, a form-level error (or the page's own `notice`) and
 * Cancel / Save, which stay in view while a long form scrolls.
 */
export function AttFormDialog({
  title,
  description,
  submitLabel,
  pendingLabel = 'Saving…',
  cancelLabel = 'Cancel',
  pending,
  formError,
  notice = null,
  onSubmit,
  onClose,
  columns = 2,
  children,
}) {
  return (
    <Dialog title={title} description={description} onClose={onClose} busy={pending} wide>
      <form
        className="zrv-hr att-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        <div className={`zrv-hr-grid zrv-hr-is-${columns}`}>{children}</div>
        <div className="att-form__foot">
          {formError && <AttNotice>{formError}</AttNotice>}
          {notice}
          <div className="zrv-dialog__actions">
            <button type="button" className="btn-secondary" onClick={onClose} disabled={pending}>
              {cancelLabel}
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={pending}
              aria-busy={pending || undefined}
            >
              {pending ? pendingLabel : submitLabel}
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  )
}

/** "Delete …?" confirmation (CI3 SweetAlert "Yes, delete"). */
export function AttConfirmDelete({ title, description, pending, onConfirm, onClose }) {
  return (
    <ConfirmDialog
      title={title}
      description={description}
      confirmLabel="Yes, delete"
      danger
      pending={pending}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  )
}
