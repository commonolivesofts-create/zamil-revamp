import { useId, useMemo, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { codeProblem, matchFormCodes, suggestCode } from '../wf2Model.js'

// Form building blocks of Workflow Manager V2 (HR-style): numbered sections, fields that check
// themselves as you type, a form-code combobox fed by the permission catalogue, choice cards.

/** Numbered section of a form with an accent heading and an optional status pill. */
export function FormSection({ no, title, hint, pill, children }) {
  const id = useId()
  return (
    <section className="zrv-wf2-fsec" aria-labelledby={id}>
      <div className="zrv-wf2-fsec__head">
        {no && (
          <span className="zrv-wf2-fsec__no" aria-hidden="true">
            {no}
          </span>
        )}
        <div className="zrv-wf2-fsec__titles">
          <h2 id={id}>{title}</h2>
          {hint && <p>{hint}</p>}
        </div>
        {pill}
      </div>
      <div className="zrv-wf2-fsec__body">{children}</div>
    </section>
  )
}

/**
 * Field with label (+ required star), the control, and one message line: the problem when
 * `show` is true and there is one, otherwise the hint; plus a character counter and a tick once
 * a required value is valid. `children(aria)` renders the control with the aria-invalid /
 * aria-describedby / aria-required attributes it is given.
 */
export function LiveField({ id, label, required = false, hint, error, show = false, count, max, valid = false, wide = false, children }) {
  const problem = show && error ? error : null
  const messageId = problem ? `${id}-error` : hint ? `${id}-hint` : undefined
  const near = max && count >= max * 0.9
  return (
    <div className={`zrv-wf2-lf${wide ? ' is-wide' : ''}${problem ? ' is-bad' : ''}${valid && !problem ? ' is-ok' : ''}`}>
      <label className="zrv-wf2-lf__label" htmlFor={id}>
        {label}
        {required && (
          <span className="zrv-wf2-lf__req" aria-hidden="true">
            *
          </span>
        )}
        {valid && !problem && (
          <span className="zrv-wf2-lf__ok" aria-hidden="true">
            <OrvexaIcon name="check" />
          </span>
        )}
      </label>
      {children({ 'aria-invalid': problem ? true : undefined, 'aria-describedby': messageId, 'aria-required': required || undefined })}
      <div className="zrv-wf2-lf__foot">
        {problem ? (
          <small id={messageId} className="zrv-wf2-lf__error">
            <OrvexaIcon name="circle-alert" /> {problem}
          </small>
        ) : hint ? (
          <small id={messageId} className="zrv-wf2-lf__hint">
            {hint}
          </small>
        ) : (
          <span />
        )}
        {max ? (
          <small className={`zrv-wf2-lf__count${near ? ' is-near' : ''}`} aria-hidden="true">
            {count}/{max}
          </small>
        ) : null}
      </div>
    </div>
  )
}

/**
 * Form-code input with suggestions from the permission catalogue (code, business name, module).
 * Free text stays allowed; picking a suggestion calls `onPick(option)`. Codes already registered
 * are shown but cannot be picked. ARIA combobox pattern (list box, active descendant).
 */
export function FormCodeCombobox({ id, value, options, disabled, onChange, onPick, onBlur, inputProps }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const listId = `${id}-list`
  // Every match is listed (the list scrolls); the count says how many there are.
  const matches = useMemo(() => matchFormCodes(options, value, Infinity), [options, value])
  const available = matches.filter((option) => !option.registeredFormId).length
  const expanded = open && matches.length > 0
  const pickable = (option) => option && !option.registeredFormId
  const choose = (option) => {
    if (!pickable(option)) return
    onPick(option)
    setOpen(false)
  }
  const move = (step) => {
    if (!matches.length) return
    setOpen(true)
    setActive((current) => (current + step + matches.length) % matches.length)
  }

  return (
    <div className="zrv-wf2-combo">
      <div className="zrv-wf2-combo__box">
        <OrvexaIcon name="hash" className="size-4" />
        <input
          {...inputProps}
          id={id}
          className="zrv-wf2-combo__input"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={expanded ? `${id}-opt-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          maxLength={80}
          placeholder="Pick from the catalogue or type"
          value={value}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            onChange(event.target.value.toUpperCase())
            setActive(0)
            setOpen(true)
          }}
          onBlur={(event) => {
            setOpen(false)
            onBlur?.(event)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              move(1)
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              move(-1)
            } else if (event.key === 'Enter' && expanded) {
              event.preventDefault()
              choose(matches[active])
            } else if (event.key === 'Escape' && expanded) {
              event.preventDefault()
              setOpen(false)
            }
          }}
        />
        <OrvexaIcon name="chevrons-up-down" className="size-4 zrv-wf2-combo__chev" />
      </div>
      <ul id={listId} role="listbox" aria-label="Form codes in the permission catalogue" className="zrv-wf2-combo__list" hidden={!expanded}>
        <li role="presentation" className="zrv-wf2-combo__count">
          {matches.length} form{matches.length === 1 ? '' : 's'} in the catalogue{available < matches.length ? ` · ${matches.length - available} already registered` : ''}
        </li>
        {matches.map((option, index) => (
          <li
            key={`${option.moduleCode}:${option.formCode}`}
            id={`${id}-opt-${index}`}
            role="option"
            aria-selected={index === active}
            aria-disabled={option.registeredFormId ? true : undefined}
            className="zrv-wf2-combo__opt"
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setActive(index)}
            onClick={() => choose(option)}
          >
            <span className="zrv-wf2-combo__code">{option.formCode}</span>
            <span className="zrv-wf2-combo__name">{option.formName ?? option.formCode}</span>
            <span className="zrv-wf2-combo__module">{option.registeredFormId ? 'Already registered' : (option.moduleName ?? option.moduleCode)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Choice cards: checkboxes (several may be chosen), or radios with `single` (then `value` is
 * the chosen value). `options` = [{ value, title, detail, icon }].
 */
export function ChoiceCards({ legend, options, value, onToggle, disabled, error, show, single = false, required = true }) {
  const problem = show && error
  const name = useId()
  const chosen = (v) => (single ? value === v : value.includes(v))
  return (
    <fieldset className={`zrv-wf2-choices${problem ? ' is-bad' : ''}`}>
      <legend className="zrv-wf2-lf__label">
        {legend}
        {required && (
          <span className="zrv-wf2-lf__req" aria-hidden="true">
            *
          </span>
        )}
      </legend>
      <div className="zrv-wf2-choices__grid">
        {options.map((option) => (
          <label key={option.value} className="zrv-wf2-choice">
            <input
              type={single ? 'radio' : 'checkbox'}
              name={single ? name : undefined}
              checked={chosen(option.value)}
              disabled={disabled}
              onChange={() => onToggle(option.value)}
            />
            <span className="zrv-wf2-choice__icon" aria-hidden="true">
              <OrvexaIcon name={option.icon} />
            </span>
            <span className="zrv-wf2-choice__text">
              <b>{option.title}</b>
              <small>{option.detail}</small>
            </span>
            <span className="zrv-wf2-choice__tick" aria-hidden="true">
              <OrvexaIcon name="check" />
            </span>
          </label>
        ))}
      </div>
      {problem && (
        <small className="zrv-wf2-lf__error" role="alert">
          <OrvexaIcon name="circle-alert" /> {error}
        </small>
      )}
    </fieldset>
  )
}

/**
 * Name + permanent code for the "New …" dialogs. The code follows the name until the user edits
 * it; both check themselves as the user types. `value` = { name, code, codeAuto }.
 */
export function NameCodeFields({ prefix, value, onChange, nameLabel = 'Name', namePlaceholder, codeError, disabled }) {
  const [touched, setTouched] = useState({})
  const nameProblem = value.name.trim() ? null : 'Enter a name.'
  const codeIssue = codeProblem(value.code) ?? codeError ?? null
  const mark = (field) => setTouched((current) => ({ ...current, [field]: true }))
  return (
    <div className="zrv-wf2-fgrid zrv-wf2-fgrid--1">
      <LiveField
        id={`${prefix}-name`}
        label={nameLabel}
        required
        error={nameProblem}
        show={touched.name}
        count={value.name.length}
        max={200}
        valid={touched.name && !nameProblem}
      >
        {(aria) => (
          <input
            {...aria}
            id={`${prefix}-name`}
            className="ux-input zrv-wf2-lf__control"
            maxLength={200}
            placeholder={namePlaceholder}
            value={value.name}
            disabled={disabled}
            data-autofocus
            onChange={(e) => {
              const name = e.target.value
              mark('name')
              onChange({ ...value, name, code: value.codeAuto || !value.code ? suggestCode(name) : value.code, codeAuto: value.codeAuto || !value.code })
            }}
            onBlur={() => mark('name')}
          />
        )}
      </LiveField>
      <LiveField
        id={`${prefix}-code`}
        label="Code"
        required
        hint={value.codeAuto && value.code ? 'Suggested from the name. Permanent once created.' : 'Permanent once created. Capital letters, digits and _.'}
        error={codeIssue}
        show={touched.code || (touched.name && Boolean(value.code))}
        valid={Boolean(value.code) && !codeIssue}
      >
        {(aria) => (
          <input
            {...aria}
            id={`${prefix}-code`}
            className="ux-input zrv-wf2-lf__control zrv-wf2-code"
            maxLength={80}
            spellCheck={false}
            value={value.code}
            disabled={disabled}
            onChange={(e) => {
              mark('code')
              onChange({ ...value, code: e.target.value.toUpperCase(), codeAuto: false })
            }}
            onBlur={() => mark('code')}
          />
        )}
      </LiveField>
    </div>
  )
}
