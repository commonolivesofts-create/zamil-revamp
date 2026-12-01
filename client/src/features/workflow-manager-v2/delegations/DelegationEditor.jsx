import { useState } from 'react'
import { Dialog, DialogActions, Field } from '@/features/security-administration/components/AdminUi.jsx'
import { Wf2Feedback } from '../components/Wf2Ui.jsx'
import useWf2Action from '../useWf2Action.js'
import {
  ACTION_LABELS,
  SCOPE_LABELS,
  draftErrors,
  draftOf,
  isLocked,
  newDraft,
  requestOf,
} from '../wf2DelegationModel.js'
import { wf2Service } from '../wf2Service.js'
import PersonPicker from './PersonPicker.jsx'

// Server field names → draft fields, so a 400 from the server shows next to the right input.
// Draft fields → the control that receives focus when that field has a problem.
const FIELD_CONTROLS = {
  delegator: 'wf2-dlg-delegator',
  delegate: 'wf2-dlg-delegate',
  formId: 'wf2-dlg-form',
  workflowId: 'wf2-dlg-workflow',
  start: 'wf2-dlg-start',
  end: 'wf2-dlg-end',
  allowedActions: 'wf2-dlg-actions',
  reason: 'wf2-dlg-reason',
}

const SERVER_FIELDS = {
  delegatorUserId: 'delegator',
  delegateUserId: 'delegate',
  startAt: 'start',
  endAt: 'end',
}

// Create or change a delegation. `admin` manages anyone's rules (delegator + reason required).
export default function DelegationEditor({ admin, rule, options, selfUserId, onClose, onSaved, onStale }) {
  const action = useWf2Action()
  const [draft, setDraft] = useState(() => (rule ? draftOf(rule) : newDraft()))
  const [touched, setTouched] = useState(false)
  const locked = isLocked(draft)
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }))
  const errors = draftErrors(draft, { admin, maxDurationDays: options.maxDurationDays, selfUserId })
  const serverErrors = Object.fromEntries(
    Object.entries(action.fieldErrors ?? {}).map(([field, message]) => [SERVER_FIELDS[field] ?? field, message]),
  )
  const errorOf = (field) => (touched ? errors[field] : undefined) ?? serverErrors[field]

  const save = async () => {
    setTouched(true)
    const first = Object.keys(FIELD_CONTROLS).find((field) => errors[field])
    if (first) {
      // Take the user to the first problem; its message is next to the control.
      document.getElementById(FIELD_CONTROLS[first])?.focus()
      return
    }
    const body = requestOf(draft, { admin })
    const outcome = await action.run(() =>
      draft.delegationId
        ? wf2Service.updateDelegation(admin, draft.delegationId, body, draft.rowVersion)
        : wf2Service.createDelegation(admin, body),
    )
    if (outcome.status === 'success') onSaved(outcome.value)
  }

  const toggleAction = (code) =>
    set({ allowedActions: draft.allowedActions.includes(code) ? draft.allowedActions.filter((a) => a !== code) : [...draft.allowedActions, code] })

  return (
    <Dialog
      wide
      title={rule ? 'Change delegation' : 'New delegation'}
      description="New tasks of the chosen forms go to the substitute during this period. Tasks that already exist stay where they are."
      onClose={onClose}
      busy={action.pending}
    >
      <form
        className="zrv-wf2-step"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        {locked && (
          <p className="zrv-admin-hint">
            This delegation has started, so the substitute, scope and start stay as they are. You can change the end, the allowed actions and the reason.
          </p>
        )}
        <div className="zrv-wf2-form-grid">
          {admin && (
            <PersonPicker
              id="wf2-dlg-delegator"
              label="Whose tasks"
              admin
              value={draft.delegator}
              disabled={Boolean(draft.delegationId) || action.pending}
              onChange={(person) => set({ delegator: person })}
              error={errorOf('delegator')}
            />
          )}
          <PersonPicker
            id="wf2-dlg-delegate"
            label="Substitute"
            admin={admin}
            value={draft.delegate}
            disabled={locked || action.pending}
            onChange={(person) => set({ delegate: person })}
            error={errorOf('delegate')}
            hint="Acts in their own name, on behalf of the original approver."
          />
        </div>

        <fieldset className="zrv-wf2-rules" disabled={locked || action.pending}>
          <legend>Which tasks</legend>
          <div className="zrv-wf2-checks" role="radiogroup" aria-label="Scope">
            {options.scopeTypes.map((scope) => (
              <label key={scope} className="zrv-wf2-check">
                <input type="radio" name="wf2-dlg-scope" checked={draft.scopeType === scope} onChange={() => set({ scopeType: scope })} />
                {SCOPE_LABELS[scope]}
              </label>
            ))}
          </div>
          {draft.scopeType === 'FORM' && (
            <Field id="wf2-dlg-form" label="Form" error={errorOf('formId')}>
              <select id="wf2-dlg-form" className="ux-select" value={draft.formId} onChange={(e) => set({ formId: e.target.value })}>
                <option value="">Choose a form…</option>
                {options.forms.map((f) => (
                  <option key={f.formId} value={f.formId}>{f.formName}</option>
                ))}
              </select>
            </Field>
          )}
          {draft.scopeType === 'WORKFLOW' && (
            <Field id="wf2-dlg-workflow" label="Workflow" hint="Covers every form that uses this workflow." error={errorOf('workflowId')}>
              <select id="wf2-dlg-workflow" className="ux-select" value={draft.workflowId} onChange={(e) => set({ workflowId: e.target.value })}>
                <option value="">Choose a workflow…</option>
                {options.workflows.map((w) => (
                  <option key={w.workflowId} value={w.workflowId}>{w.workflowName}</option>
                ))}
              </select>
            </Field>
          )}
        </fieldset>

        <div className="zrv-wf2-form-grid">
          <Field id="wf2-dlg-start" label="From" error={errorOf('start')}>
            <input id="wf2-dlg-start" type="datetime-local" className="ux-input" value={draft.start} disabled={locked || action.pending} onChange={(e) => set({ start: e.target.value, startAt: null })} />
          </Field>
          <Field id="wf2-dlg-end" label="Until" hint={`At most ${options.maxDurationDays} days. Your local time.`} error={errorOf('end')}>
            <input id="wf2-dlg-end" type="datetime-local" className="ux-input" value={draft.end} disabled={action.pending} onChange={(e) => set({ end: e.target.value })} />
          </Field>
        </div>

        <fieldset className="zrv-wf2-rules" disabled={action.pending}>
          <legend>The substitute may</legend>
          <div className="zrv-wf2-checks">
            {options.actions.map((code, i) => (
              <label key={code} className="zrv-wf2-check">
                <input id={i === 0 ? 'wf2-dlg-actions' : undefined} type="checkbox" checked={draft.allowedActions.includes(code)} onChange={() => toggleAction(code)} />
                {ACTION_LABELS[code] ?? code}
              </label>
            ))}
          </div>
          <small className="zrv-admin-hint">Only actions the workflow level itself allows are offered on a task.</small>
          {errorOf('allowedActions') && <small className="zrv-auth-field-error">{errorOf('allowedActions')}</small>}
        </fieldset>

        <Field id="wf2-dlg-reason" label={admin ? 'Reason' : 'Reason (optional)'} error={errorOf('reason')}>
          <textarea id="wf2-dlg-reason" className="ux-input" rows={2} maxLength={1000} value={draft.reason} disabled={action.pending} onChange={(e) => set({ reason: e.target.value })} />
        </Field>

        <Wf2Feedback feedback={action.feedback?.kind === 'success' ? null : action.feedback} onReload={onStale} focus />
        <DialogActions onCancel={onClose} pending={action.pending} pendingLabel="Saving…" confirmLabel={rule ? 'Save changes' : 'Create delegation'} submit />
      </form>
    </Dialog>
  )
}
