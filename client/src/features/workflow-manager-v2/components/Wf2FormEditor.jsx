import { useState } from 'react'
import '@/components/feedback/ContentSkeleton.css'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Feedback } from '@/features/security-administration/components/AdminUi.jsx'
import { TRIGGER_EVENTS } from '../wf2Contract.js'
import { EVENT_LABELS, applyFormCode, formPayload, validateForm } from '../wf2Model.js'
import { ChoiceCards, FormCodeCombobox, FormSection, LiveField } from './Wf2Fields.jsx'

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

const EVENT_OPTIONS = [
  { value: 'SUBMIT', title: EVENT_LABELS.SUBMIT, detail: 'The form’s Submit button starts approval.', icon: 'send' },
  { value: 'RESUBMIT', title: EVENT_LABELS.RESUBMIT, detail: 'Submitting again after a rejection starts a new round.', icon: 'rotate-ccw' },
].filter((option) => TRIGGER_EVENTS.includes(option.value))

const NEXT_STEPS = [
  ['database', 'Map its data', 'Connect the record and the values rules use.'],
  ['git-branch', 'Connect a workflow', 'Choose or design the approval route.'],
  ['rocket', 'Go live', 'Switch approvals on when everything is ready.'],
]

const initials = (text) =>
  String(text || '?')
    .split(/[\s_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('')

// Register (form = null) or edit a form. Fields check themselves as the user types (a problem
// shows once the field was touched, or after Save). For a new form the code can be picked from
// the permission catalogue, which also fills the name and module; free text stays allowed.
// `onSubmit(payload)` performs the request; server field errors arrive through `serverErrors`.
export default function Wf2FormEditor({ form, modules, formCodes = [], pending, feedback, serverErrors = {}, onSubmit, onCancel }) {
  const isNew = !form
  const [values, setValues] = useState(() => (form ? fromForm(form) : { ...EMPTY }))
  const [touched, setTouched] = useState({})
  const [submitted, setSubmitted] = useState(false)
  const [auto, setAuto] = useState({})
  // Server errors stay until the field is changed.
  const [cleared, setCleared] = useState({})
  const live = validateForm(values, { isNew })
  const errorOf = (name) => live[name] ?? (cleared[name] ? undefined : serverErrors[name])
  const show = (name) => submitted || touched[name] || Boolean(!cleared[name] && serverErrors[name])
  const moduleCodes = modules.map((m) => m.moduleCode)
  const catalogued = formCodes.find((option) => option.formCode === values.formCode.trim())
  const moduleName = modules.find((m) => m.moduleCode === values.moduleCode)?.moduleName ?? values.moduleCode

  const change = (name, value) => {
    setValues((current) => ({ ...current, [name]: value }))
    setTouched((current) => ({ ...current, [name]: true }))
    setCleared((current) => ({ ...current, [name]: true }))
    if (name === 'formName' || name === 'moduleCode') setAuto((current) => ({ ...current, [name]: false }))
  }
  const blur = (name) => () => setTouched((current) => ({ ...current, [name]: true }))
  const pick = (option) => {
    const result = applyFormCode(values, option, auto, moduleCodes)
    setValues(result.values)
    setAuto(result.auto)
    setTouched((current) => ({ ...current, formCode: true, formName: true, moduleCode: true }))
    setCleared((current) => ({ ...current, formCode: true, formName: true, moduleCode: true }))
  }
  const toggleEvent = (code) => {
    setValues((current) => ({
      ...current,
      triggerEvents: current.triggerEvents.includes(code)
        ? current.triggerEvents.filter((item) => item !== code)
        : TRIGGER_EVENTS.filter((item) => item === code || current.triggerEvents.includes(item)),
    }))
    setTouched((current) => ({ ...current, triggerEvents: true }))
  }

  const submit = (event) => {
    event.preventDefault()
    setSubmitted(true)
    const problems = Object.keys(live)
    if (problems.length) {
      document.getElementById(`wf2-form-${problems[0]}`)?.focus()
      return
    }
    onSubmit(formPayload(values, { isNew }))
  }

  const text = (name, label, { required, hint, max, placeholder, multiline, wide, mono } = {}) => (
    <LiveField
      id={`wf2-form-${name}`}
      label={label}
      required={required}
      hint={hint}
      error={errorOf(name)}
      show={show(name)}
      count={values[name].length}
      max={max}
      valid={required && touched[name] && !errorOf(name)}
      wide={wide}
    >
      {(aria) =>
        multiline ? (
          <textarea
            {...aria}
            id={`wf2-form-${name}`}
            className="ux-input zrv-wf2-lf__control"
            rows={3}
            maxLength={max}
            placeholder={placeholder}
            value={values[name]}
            disabled={pending}
            onChange={(e) => change(name, e.target.value)}
            onBlur={blur(name)}
          />
        ) : (
          <input
            {...aria}
            id={`wf2-form-${name}`}
            className={`ux-input zrv-wf2-lf__control${mono ? ' zrv-wf2-code' : ''}`}
            maxLength={max}
            placeholder={placeholder}
            value={values[name]}
            disabled={pending}
            onChange={(e) => change(name, e.target.value)}
            onBlur={blur(name)}
          />
        )
      }
    </LiveField>
  )

  const problemCount = Object.keys(live).length
  return (
    <form className="zrv-wf2-fedit" onSubmit={submit} noValidate>
      <div className="zrv-wf2-fedit__main">
        <Feedback feedback={feedback?.kind === 'success' ? null : feedback} />

        <FormSection
          no="1"
          title="Which form"
          hint={isNew ? 'Pick it from the permission catalogue, or type a new code.' : 'The code was fixed at registration.'}
          pill={
            catalogued && isNew ? (
              <span className="zrv-wf2-pill">
                <OrvexaIcon name="badge-check" className="size-4" /> In the catalogue
              </span>
            ) : null
          }
        >
          <div className="zrv-wf2-fgrid">
            <LiveField
              id="wf2-form-formCode"
              label="Form code"
              required={isNew}
              hint={
                !isNew
                  ? 'Cannot change.'
                  : catalogued
                    ? `${catalogued.formName ?? catalogued.formCode} · ${catalogued.moduleName ?? catalogued.moduleCode}`
                    : 'Permanent. A–Z, 0–9 and _, e.g. SICK_LEAVE.'
              }
              error={errorOf('formCode')}
              show={show('formCode')}
              valid={isNew && touched.formCode && !errorOf('formCode')}
            >
              {(aria) =>
                isNew ? (
                  <FormCodeCombobox
                    id="wf2-form-formCode"
                    value={values.formCode}
                    options={formCodes}
                    disabled={pending}
                    inputProps={aria}
                    onChange={(value) => change('formCode', value)}
                    onPick={pick}
                    onBlur={blur('formCode')}
                  />
                ) : (
                  <input {...aria} id="wf2-form-formCode" className="ux-input zrv-wf2-lf__control zrv-wf2-code" value={values.formCode} readOnly />
                )
              }
            </LiveField>
            {text('formName', 'Form name', { required: true, max: 200, placeholder: 'e.g. Personnel Requisition' })}
            <LiveField
              id="wf2-form-moduleCode"
              label="Module"
              required
              hint="The application module that owns the form."
              error={errorOf('moduleCode')}
              show={show('moduleCode')}
              valid={touched.moduleCode && !errorOf('moduleCode')}
            >
              {(aria) => (
                <select
                  {...aria}
                  id="wf2-form-moduleCode"
                  className="ux-select zrv-wf2-lf__control"
                  value={values.moduleCode}
                  disabled={pending}
                  onChange={(e) => change('moduleCode', e.target.value)}
                  onBlur={blur('moduleCode')}
                >
                  <option value="">Choose a module</option>
                  {modules.map((module) => (
                    <option key={module.moduleCode} value={module.moduleCode}>
                      {module.moduleName || module.moduleCode}
                    </option>
                  ))}
                  {values.moduleCode && !moduleCodes.includes(values.moduleCode) && <option value={values.moduleCode}>{values.moduleCode}</option>}
                </select>
              )}
            </LiveField>
          </div>
        </FormSection>

        <FormSection no="2" title="Owner and page" hint="Who owns the approval process, and where the form opens.">
          <div className="zrv-wf2-fgrid zrv-wf2-fgrid--2">
            {text('businessOwner', 'Business owner', { max: 200, placeholder: 'e.g. HR Recruitment team' })}
            {text('detailRoute', 'Form page in the application', {
              max: 500,
              mono: true,
              placeholder: '/hr/requisitions/:requisitionId',
              hint: 'Optional. Used for “Open the form” links.',
            })}
          </div>
        </FormSection>

        <FormSection no="3" title="When approval starts">
          <ChoiceCards
            legend="Events"
            options={EVENT_OPTIONS}
            value={values.triggerEvents}
            onToggle={toggleEvent}
            disabled={pending}
            error={errorOf('triggerEvents')}
            show={show('triggerEvents')}
          />
        </FormSection>

        <FormSection no="4" title="Notes">
          <div className="zrv-wf2-fgrid zrv-wf2-fgrid--1">
            {text('description', 'Description', { max: 1000, multiline: true, placeholder: 'What the form is for, and anything approvers should know.' })}
          </div>
        </FormSection>
      </div>

      <aside className="zrv-wf2-fedit__side" aria-label="Preview">
        <span className="zrv-wf2-fedit__eyebrow">Preview</span>
        <div className="zrv-wf2-fprev">
          <span className="zrv-wf2-fprev__tile" aria-hidden="true">
            {values.formName.trim() || values.formCode.trim() ? initials(values.formName || values.formCode) : <OrvexaIcon name="file-text" />}
          </span>
          <b className="zrv-wf2-fprev__name">{values.formName.trim() || 'Form name'}</b>
          <span className="zrv-wf2-fprev__code zrv-wf2-code">{values.formCode.trim() || 'FORM_CODE'}</span>
          <dl className="zrv-wf2-fprev__facts">
            <dt>Module</dt>
            <dd>{values.moduleCode ? moduleName : '—'}</dd>
            <dt>Owner</dt>
            <dd>{values.businessOwner.trim() || '—'}</dd>
            <dt>Starts on</dt>
            <dd>{values.triggerEvents.length ? values.triggerEvents.map((e) => EVENT_LABELS[e]).join(' · ') : '—'}</dd>
          </dl>
        </div>
        {isNew && (
          <>
            <span className="zrv-wf2-fedit__eyebrow">After registering</span>
            <ol className="zrv-wf2-fnext">
              {NEXT_STEPS.map(([icon, title, detail]) => (
                <li key={title}>
                  <span aria-hidden="true">
                    <OrvexaIcon name={icon} />
                  </span>
                  <div>
                    <b>{title}</b>
                    <small>{detail}</small>
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </aside>

      <div className="zrv-wf2-fedit__actions">
        <span className={`zrv-wf2-fedit__status${submitted && problemCount ? ' is-bad' : ''}`} role="status">
          {problemCount
            ? submitted
              ? `${problemCount} field${problemCount === 1 ? ' needs' : 's need'} attention`
              : 'Fields marked * are required'
            : 'Ready to save'}
        </span>
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={pending}>
          Cancel
        </button>
        <button type="submit" className="btn-primary" disabled={pending}>
          <OrvexaIcon name={isNew ? 'plus' : 'save'} className="size-4" />
          {pending ? 'Saving…' : isNew ? 'Register form' : 'Save changes'}
        </button>
      </div>
    </form>
  )
}

const SKELETON_SECTIONS = [3, 2, 2, 1]
const Block = ({ className = '' }) => <span className={`zrv-content-skeleton__block ${className}`.trim()} />

/**
 * Loading state of the editor with the same card, sections, preview and action bar, so the
 * page does not jump when the data arrives.
 */
export function Wf2FormEditorSkeleton({ label = 'Loading the form' }) {
  return (
    <div className="zrv-wf2-fedit zrv-wf2-fedit--skeleton" role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className="zrv-wf2-fedit__main" aria-hidden="true">
        {SKELETON_SECTIONS.map((fields, index) => (
          <div key={index} className="zrv-wf2-fsec">
            <div className="zrv-wf2-fsec__head">
              <Block className="zrv-wf2-sk-no" />
              <Block className="zrv-wf2-sk-title" />
            </div>
            <div className={`zrv-wf2-fgrid${fields === 2 ? ' zrv-wf2-fgrid--2' : fields === 1 ? ' zrv-wf2-fgrid--1' : ''}`}>
              {Array.from({ length: fields }, (_, field) => (
                <div key={field} className="zrv-wf2-lf">
                  <Block className="zrv-wf2-sk-label" />
                  <Block className={index === 3 ? 'zrv-wf2-sk-area' : 'zrv-wf2-sk-input'} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="zrv-wf2-fedit__side" aria-hidden="true">
        <Block className="zrv-wf2-sk-label" />
        <div className="zrv-wf2-fprev">
          <Block className="zrv-wf2-sk-tile" />
          <Block className="zrv-wf2-sk-title" />
          <Block className="zrv-wf2-sk-label" />
        </div>
        <Block className="zrv-wf2-sk-label" />
        {[0, 1, 2].map((step) => (
          <Block key={step} className="zrv-wf2-sk-step" />
        ))}
      </div>
      <div className="zrv-wf2-fedit__actions" aria-hidden="true">
        <Block className="zrv-wf2-sk-label" />
        <Block className="zrv-wf2-sk-button" />
        <Block className="zrv-wf2-sk-button" />
      </div>
    </div>
  )
}
