import { useState } from 'react'
import { fieldProps } from '@/features/security-administration/adminForms.js'
import { Feedback, Field } from '@/features/security-administration/components/AdminUi.jsx'
import { TRIGGER_EVENTS } from '../wf2Contract.js'
import { EVENT_LABELS, formPayload, validateForm } from '../wf2Model.js'

const EMPTY = Object.freeze({
  formCode: '',
  formName: '',
  moduleCode: '',
  businessOwner: '',
  detailRoute: '',
  description: '',
  triggerEvents: ['SUBMIT'],
})

const fromForm = (form) => ({
  formCode: form.formCode,
  formName: form.formName,
  moduleCode: form.moduleCode,
  businessOwner: form.businessOwner ?? '',
  detailRoute: form.detailRoute ?? '',
  description: form.description ?? '',
  triggerEvents: [...form.triggerEvents],
})

// Register (form = null) or edit a form. The form code is chosen once and never changes.
// `onSubmit(payload)` performs the request; server field errors arrive through `serverErrors`.
export default function Wf2FormEditor({ form, modules, pending, feedback, serverErrors = {}, onSubmit, onCancel }) {
  const isNew = !form
  const [values, setValues] = useState(() => (form ? fromForm(form) : { ...EMPTY }))
  const [errors, setErrors] = useState({})
  const shown = { ...serverErrors, ...errors }

  const set = (name) => (event) => {
    const value = event.target.value
    setValues((current) => ({ ...current, [name]: name === 'formCode' ? value.toUpperCase() : value }))
    setErrors((current) => ({ ...current, [name]: undefined }))
  }
  const toggleEvent = (code) =>
    setValues((current) => ({
      ...current,
      triggerEvents: current.triggerEvents.includes(code)
        ? current.triggerEvents.filter((item) => item !== code)
        : TRIGGER_EVENTS.filter((item) => item === code || current.triggerEvents.includes(item)),
    }))

  const submit = (event) => {
    event.preventDefault()
    const found = validateForm(values, { isNew })
    setErrors(found)
    if (Object.keys(found).length) return
    onSubmit(formPayload(values, { isNew }))
  }

  const input = (name, label, { hint, maxLength, placeholder, disabled } = {}) => (
    <Field id={`wf2-form-${name}`} label={label} hint={hint} error={shown[name]}>
      <input
        {...fieldProps(`wf2-form-${name}`, { hint: Boolean(hint), error: shown[name] })}
        className="ux-input"
        value={values[name]}
        maxLength={maxLength}
        placeholder={placeholder}
        disabled={disabled || pending}
        onChange={set(name)}
      />
    </Field>
  )

  return (
    <form onSubmit={submit} noValidate>
      <Feedback feedback={feedback?.kind === 'success' ? null : feedback} />
      <div className="zrv-wf2-form-grid">
        {input('formCode', 'Form code', {
          hint: isNew ? 'Permanent identifier, e.g. PERSONNEL_REQUISITION. It cannot change later.' : 'Cannot change.',
          maxLength: 80,
          disabled: !isNew,
        })}
        {input('formName', 'Form name', { maxLength: 200 })}
        <Field id="wf2-form-moduleCode" label="Module" hint="The application module that owns the form." error={shown.moduleCode}>
          <select
            {...fieldProps('wf2-form-moduleCode', { hint: true, error: shown.moduleCode })}
            className="ux-select"
            value={values.moduleCode}
            disabled={pending}
            onChange={set('moduleCode')}
          >
            <option value="">Choose a module</option>
            {modules.map((module) => (
              <option key={module.moduleCode} value={module.moduleCode}>
                {module.moduleName || module.moduleCode}
              </option>
            ))}
            {values.moduleCode && !modules.some((m) => m.moduleCode === values.moduleCode) && (
              <option value={values.moduleCode}>{values.moduleCode}</option>
            )}
          </select>
        </Field>
        {input('businessOwner', 'Business owner', { hint: 'Team or person who owns the approval process.', maxLength: 200 })}
        {input('detailRoute', 'Form page in the application', {
          hint: 'Optional. For example /hr/requisitions/:requisitionId — used for "Open form" links.',
          maxLength: 500,
        })}
        <fieldset className="zrv-wf2-span field zrv-admin-field" aria-describedby="wf2-form-events-hint">
          <legend>Events that start approval</legend>
          <div className="zrv-wf2-checks">
            {TRIGGER_EVENTS.map((code) => (
              <label key={code} className="zrv-wf2-check">
                <input
                  type="checkbox"
                  checked={values.triggerEvents.includes(code)}
                  disabled={pending}
                  onChange={() => toggleEvent(code)}
                />
                {EVENT_LABELS[code]}
              </label>
            ))}
          </div>
          {shown.triggerEvents ? (
            <small className="zrv-auth-field-error" role="alert">{shown.triggerEvents}</small>
          ) : (
            <small id="wf2-form-events-hint" className="zrv-admin-hint">
              The form&apos;s own Submit button starts approval; Resubmit applies after a rejection.
            </small>
          )}
        </fieldset>
        <Field id="wf2-form-description" label="Description" error={shown.description} className="zrv-wf2-span">
          <textarea
            {...fieldProps('wf2-form-description', { error: shown.description })}
            className="ux-input"
            rows={3}
            maxLength={1000}
            value={values.description}
            disabled={pending}
            onChange={set('description')}
          />
        </Field>
      </div>
      <div className="zrv-wf2-form-actions">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={pending}>
          Cancel
        </button>
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? 'Saving…' : isNew ? 'Register form' : 'Save changes'}
        </button>
      </div>
    </form>
  )
}
