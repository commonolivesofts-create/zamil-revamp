import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { fieldProps } from '@/features/security-administration/adminForms.js'
import { Feedback, Field } from '@/features/security-administration/components/AdminUi.jsx'
import { isGlobalDataLoadFailure } from '@/services/api/apiClient.js'
import GlobalErrorScreen from '@/components/feedback/GlobalErrorScreen.jsx'
import { PATHS, validateForm } from '../workflowManagerModel.js'

// The registration / edit fields of XX_ZRV_WF_FORMS. `initial` is the draft
// to start from; `create` adds the (then immutable) form code. `onSubmit`
// receives the validated payload and returns the action outcome. Server field
// errors (`action.fieldErrors`) are shown next to their fields. Business fields
// come first; the technical identity (form code, detail route) is grouped
// separately and shown only to form administrators (`technical`).
export default function FormEditor({
  initial,
  create,
  modules,
  action,
  onSubmit,
  onReload,
  readOnly = false,
  technical = true,
}) {
  const [draft, setDraft] = useState(initial)
  const [errors, setErrors] = useState({})
  // Compared only when the draft or the record changes, not on every render.
  const dirty = useMemo(
    () => draft !== initial && JSON.stringify(draft) !== JSON.stringify(initial),
    [draft, initial],
  )
  const shown = { ...errors, ...action.fieldErrors }
  const disabled = readOnly || action.pending
  const set = (name) => (event) =>
    setDraft((current) => ({
      ...current,
      [name]: name === 'formCode' ? event.target.value.toUpperCase() : event.target.value,
    }))

  const submit = async (event) => {
    event.preventDefault()
    const { errors: next, valid, payload } = validateForm(draft, { create })
    setErrors(next)
    if (!valid || !dirty) return
    await onSubmit(payload)
  }

  const moduleChoices = modules.data || []
  const currentModuleMissing =
    draft.moduleCode &&
    modules.data &&
    !moduleChoices.some((module) => module.moduleCode === draft.moduleCode)
  const moduleLoadFailure =
    modules.status === 'error' &&
    (isGlobalDataLoadFailure(modules.error) || modules.error?.code === 'ABORTED')

  if (moduleLoadFailure) {
    return (
      <div className="zrv-global-error-slot">
        <GlobalErrorScreen inline onRetry={modules.reload} retryAll={false} />
      </div>
    )
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="zrv-admin-form"
      aria-label={create ? 'Register form' : 'Form details'}
    >
      <div className="zrv-admin-grid">
        <Field
          id="wf-form-name"
          label="Form name"
          hint="The name business users know the form by, e.g. Sick leave request."
          error={shown.formName}
        >
          <input
            {...fieldProps('wf-form-name', { hint: true, error: shown.formName })}
            className="ux-input"
            data-autofocus
            maxLength={200}
            value={draft.formName}
            onChange={set('formName')}
            disabled={disabled}
            required
          />
        </Field>
        <Field
          id="wf-form-module"
          label="Owning module"
          hint="Active modules of the permission catalog."
          error={shown.moduleCode}
        >
          <select
            {...fieldProps('wf-form-module', { hint: true, error: shown.moduleCode })}
            className="ux-select"
            value={draft.moduleCode}
            onChange={set('moduleCode')}
            disabled={disabled || modules.status === 'loading'}
            required
          >
            <option value="">
              {modules.status === 'loading' ? 'Loading modules…' : 'Select a module'}
            </option>
            {moduleChoices.map((module) => (
              <option key={module.moduleCode} value={module.moduleCode}>
                {module.moduleName
                  ? `${module.moduleName} (${module.moduleCode})`
                  : module.moduleCode}
              </option>
            ))}
            {currentModuleMissing && (
              <option value={draft.moduleCode}>{draft.moduleCode} (not an active module)</option>
            )}
          </select>
        </Field>
        <div className="zrv-admin-grid__wide">
          <Field id="wf-form-description" label="Description (optional)" error={shown.description}>
            <textarea
              {...fieldProps('wf-form-description', { error: shown.description })}
              className="ux-textarea"
              rows={3}
              maxLength={1000}
              value={draft.description}
              onChange={set('description')}
              disabled={disabled}
            />
          </Field>
        </div>
      </div>
      {technical && (
        <fieldset className="zwf-fieldset">
          <legend>Technical identity</legend>
          <p className="zrv-admin-hint">
            Set once by the form administrator. Business users never need these values.
          </p>
          <div className="zrv-admin-grid">
            <Field
              id="wf-form-code"
              label="Form code"
              hint={
                create
                  ? 'Upper-case letters, digits and underscores. Cannot be changed after registration.'
                  : 'Permanent identity of the form.'
              }
              error={shown.formCode}
            >
              <input
                {...fieldProps('wf-form-code', { hint: true, error: shown.formCode })}
                className="ux-input zwf-code"
                autoComplete="off"
                spellCheck={false}
                maxLength={80}
                value={draft.formCode}
                onChange={set('formCode')}
                readOnly={!create}
                disabled={create && disabled}
                required
              />
            </Field>
            <Field
              id="wf-form-route"
              label="Detail page address (optional)"
              hint="Application page of one record, e.g. /hr/employee-services/sick-leave/:leaveId"
              error={shown.detailRoute}
            >
              <input
                {...fieldProps('wf-form-route', { hint: true, error: shown.detailRoute })}
                className="ux-input zwf-code"
                autoComplete="off"
                spellCheck={false}
                maxLength={500}
                value={draft.detailRoute}
                onChange={set('detailRoute')}
                disabled={disabled}
              />
            </Field>
          </div>
        </fieldset>
      )}
      {modules.status === 'error' && (
        <p className="zrv-admin-hint" role="alert">
          The module list could not be loaded.{' '}
          <button type="button" className="zrv-admin-link" onClick={modules.reload}>
            Retry
          </button>
        </p>
      )}

      {action.feedback?.kind !== 'success' && <Feedback feedback={action.feedback} />}
      {action.feedback?.stale && onReload && (
        <p className="zrv-admin-hint">
          <button type="button" className="btn-secondary" onClick={onReload}>
            Reload the current values
          </button>
        </p>
      )}

      {!readOnly && (
        <div className="zwf-form-actions">
          {dirty && !action.pending && (
            <span className="zwf-dirty" role="status">
              Unsaved changes
            </span>
          )}
          {create ? (
            <Link className="btn-secondary" to={PATHS.forms}>
              Cancel
            </Link>
          ) : (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setDraft(initial)
                setErrors({})
                action.reset()
              }}
              disabled={!dirty || action.pending}
            >
              Discard changes
            </button>
          )}
          <button type="submit" className="btn-primary" disabled={action.pending || !dirty}>
            {action.pending
              ? create
                ? 'Registering…'
                : 'Saving…'
              : create
                ? 'Register form'
                : 'Save changes'}
          </button>
        </div>
      )}
    </form>
  )
}
