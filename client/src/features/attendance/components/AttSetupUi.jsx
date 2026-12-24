// Shared components of the Attendance setup pages (Shifts, Sub Shifts, Timetable, Occasions):
// status badges, the row Edit / Delete actions, the HR form dialog and the delete confirmation.
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import {
  Badge,
  ConfirmDialog,
  Dialog,
  DialogActions,
} from '@/features/security-administration/components/AdminUi.jsx'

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
        className="zrv-ir-btn zrv-ir-btn--utility"
        title={`Delete ${label}`}
        aria-label={`Delete ${label}`}
        onClick={stop(onDelete)}
      >
        <OrvexaIcon name="trash-2" size={15} />
      </button>
    </span>
  )
}

/** The add / edit dialog: an HR field grid, a form-level error and Cancel / Save. */
export function AttFormDialog({
  title,
  description,
  submitLabel,
  pending,
  formError,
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
        {formError && (
          <p className="zrv-admin-feedback zrv-admin-feedback--error" role="alert">
            {formError}
          </p>
        )}
        <DialogActions
          onCancel={onClose}
          pending={pending}
          pendingLabel="Saving…"
          confirmLabel={submitLabel}
          submit
        />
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
