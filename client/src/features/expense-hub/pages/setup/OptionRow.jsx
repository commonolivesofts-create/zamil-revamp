import { useState } from 'react'
import { setupService } from '../../services/setupService.js'
import { EhPill } from '../../components/EhBits.jsx'
import { describeOption, optionId, optionProblem } from './optionModel.js'
import { Switch } from './SetupBits.jsx'
import { useSetupSave } from './useSetupSave.js'

/** Edits one option: text and numbers with Save, switches and choices at once. */
function useOption(option, label, onChanged) {
  // What was typed, or the stored value while nothing was.
  const [draft, setDraft] = useState(null)
  const [mistake, setMistake] = useState('')
  const { pending, problem, save, clear } = useSetupSave(onChanged)
  const value = draft ?? option.optionValue
  const reset = () => {
    setDraft(null)
    setMistake('')
    clear()
  }
  const send = (next) =>
    save(() => setupService.updateOption(option, next.trim()), `${label} saved.`, ['optionValue'])
  return {
    value,
    pending,
    dirty: value.trim() !== option.optionValue,
    error: mistake || problem?.fields.optionValue || problem?.message || '',
    reset,
    type: (next) => {
      setDraft(next)
      setMistake('')
      clear()
    },
    /** Saves at once and shows the stored value again when it is refused. */
    choose: async (next) => {
      setDraft(next)
      if ((await send(next)) !== 'saved') setDraft(null)
    },
    submit: async (event) => {
      event.preventDefault()
      const found = optionProblem(option, value)
      setMistake(found)
      if (!found) await send(value)
    },
  }
}

function SaveButtons({ edit, label }) {
  return (
    <span className="eh-su-save">
      <button type="button" className="zrv-ir-btn" disabled={edit.pending} onClick={edit.reset}>
        Undo
      </button>
      <button
        type="submit"
        className="zrv-ir-btn zrv-ir-btn--primary"
        disabled={edit.pending}
        aria-label={`Save ${label}`}
      >
        {edit.pending ? 'Saving…' : 'Save'}
      </button>
    </span>
  )
}

/**
 * One setting line. Mount it with the option's version in the key: a saved or reloaded option
 * starts again from the server's value.
 */
export default function OptionRow({ option, canManage, onChanged }) {
  const { label, help, unit, choices } = describeOption(option)
  const id = `eh-option-${optionId(option)}`
  const edit = useOption(option, label, onChanged)
  const described = edit.error ? `${id}-error` : help ? `${id}-help` : undefined
  const flag = option.valueType === 'BOOL'

  return (
    <form
      className={`th-ds-setting eh-su-option${option.valueType === 'JSON' ? ' eh-su-option--wide' : ''}${edit.dirty ? ' is-changed' : ''}`}
      onSubmit={edit.submit}
      noValidate
    >
      <div className="th-ds-setting__label">
        <label htmlFor={choices ? undefined : id} id={`${id}-label`}>
          {label}
          {option.businessUnit !== '*' && (
            <>
              {' '}
              <EhPill>{option.businessUnit}</EhPill>
            </>
          )}
        </label>
        {help && <small id={`${id}-help`}>{help}</small>}
      </div>
      <div className="th-ds-setting__control">
        {flag ? (
          <Switch
            id={id}
            showState
            checked={edit.value === 'Y'}
            disabled={!canManage || edit.pending}
            aria-describedby={described}
            onChange={(on) => edit.choose(on ? 'Y' : 'N')}
          />
        ) : choices ? (
          <div className="th-ds-seg" role="radiogroup" aria-labelledby={`${id}-label`}>
            {choices.map((choice) => (
              <button
                key={choice.value}
                type="button"
                role="radio"
                className="th-ds-seg__opt"
                aria-checked={edit.value === choice.value}
                disabled={!canManage || edit.pending}
                onClick={() => edit.value !== choice.value && edit.choose(choice.value)}
              >
                {choice.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="eh-su-value">
            <input
              id={id}
              className={`ux-input zrv-hr-input${option.valueType === 'NUMBER' ? ' eh-su-num' : ' eh-su-text'}`}
              inputMode={option.valueType === 'NUMBER' ? 'decimal' : undefined}
              value={edit.value}
              readOnly={!canManage}
              disabled={edit.pending}
              aria-invalid={Boolean(edit.error) || undefined}
              aria-describedby={described}
              onChange={(event) => edit.type(event.target.value)}
            />
            {unit && <span>{unit}</span>}
          </span>
        )}
        {!flag && !choices && edit.dirty && <SaveButtons edit={edit} label={label} />}
        {edit.error && (
          <small id={`${id}-error`} className="th-ds-error" role="alert">
            {edit.error}
          </small>
        )}
      </div>
    </form>
  )
}

/** One account of one business unit, in the per-unit table. */
export function UnitValue({ option, canManage, onChanged }) {
  const { label } = describeOption(option)
  const name = `${label}, ${option.businessUnit}`
  const id = `eh-option-${optionId(option)}`
  const edit = useOption(option, name, onChanged)
  if (!canManage) return <span className="eh-su-account">{option.optionValue}</span>
  return (
    <form className="eh-su-cell" onSubmit={edit.submit} noValidate>
      <input
        className="ux-input zrv-hr-input"
        aria-label={name}
        value={edit.value}
        title={edit.value}
        disabled={edit.pending}
        aria-invalid={Boolean(edit.error) || undefined}
        aria-describedby={edit.error ? `${id}-error` : undefined}
        onChange={(event) => edit.type(event.target.value)}
      />
      {edit.dirty && <SaveButtons edit={edit} label={name} />}
      {edit.error && (
        <small id={`${id}-error`} className="th-ds-error" role="alert">
          {edit.error}
        </small>
      )}
    </form>
  )
}
