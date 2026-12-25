// Pieces shared by the Expense Hub setup pages, on the HR classes.
import { useId } from 'react'
import { EhNote } from '../../components/EhBits.jsx'
import '@/styles/training-hub.css'
import '@/styles/expense-hub-setup.css'

/** The on/off switch of the HR settings pages; `showState` writes On or Off beside it. */
export function Switch({ checked, onChange, showState = false, ...props }) {
  return (
    <span className="th-ds-switch-row th-ds-switch-row--inline">
      <input
        type="checkbox"
        role="switch"
        className="th-ds-switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        {...props}
      />
      {showState && <span aria-hidden="true">{checked ? 'On' : 'Off'}</span>}
    </span>
  )
}

/** A yes/no field of a form dialog: switch, label, optional hint and error. */
export function SwitchField({ label, hint, error, disabled, checked, onChange }) {
  const id = useId()
  const note = error || hint
  return (
    <div className="eh-su-switch">
      <Switch
        id={id}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={note ? `${id}-note` : undefined}
      />
      <span>
        <label htmlFor={id}>{label}</label>
        {note && (
          <small id={`${id}-note`} className={error ? 'th-ds-error' : undefined}>
            {note}
          </small>
        )}
      </span>
    </div>
  )
}

/** For someone who may open the setup pages but not change them. */
export const ViewOnly = ({ canManage }) =>
  canManage ? null : (
    <EhNote icon="lock">
      You can look at this page but not change it. Changes need the Expense Hub setup permission.
    </EhNote>
  )
