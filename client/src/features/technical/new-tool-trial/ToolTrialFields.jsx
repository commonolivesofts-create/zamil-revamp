import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { SearchableLookup } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { lookupOptions, remarksError } from '../shared/qtSpec.js'
import { Chips, FileButton, NumberInput } from '../shared/QtInputs.jsx'
import {
  INSPECTIONS,
  LAB_TESTS,
  LINE_TYPES,
  addLine,
  canRemoveLine,
  evidenceRows,
  lineErrors,
  removeLine,
} from './toolTrialModel.js'

const TYPE_NAME = Object.freeze({
  RM: 'Raw material',
  MB: 'Master batch',
  Additive: 'Additive',
  Recycle: 'Recycle',
  IL: 'IL',
})

export function TestsField({ name, form, onChange }) {
  const pick = (options, label) => (
    <Chips
      multi
      label={label}
      options={options}
      value={form[name]}
      onChange={(value) => onChange(name, value)}
    />
  )
  return (
    <div className="zrv-qt-stack">
      {pick(INSPECTIONS, 'Inspection required')}
      {pick(LAB_TESTS, 'Lab tests required')}
    </div>
  )
}

// Remarks and files of the trial reason and of every required test.
export function EvidenceField({ name, form, disabled, onChange }) {
  const update = (code, changes) => {
    const current = form[name][code] ?? { remarks: '', files: [] }
    onChange(name, { ...form[name], [code]: { ...current, ...changes } })
  }
  return (
    <ul className="zrv-qt-evidence" aria-label="Remarks and attachments">
      {evidenceRows(form).map((row) => {
        const item = form[name][row.value] ?? { remarks: '', files: [] }
        const error = disabled ? '' : remarksError(item.remarks)
        const errorId = `qt-remarks-${row.value}-error`
        return (
          <li key={row.value}>
            <b>{row.label}</b>
            <input
              className="ux-input zrv-hr-input"
              aria-label={`Remarks: ${row.label}`}
              placeholder="Remarks"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              value={item.remarks}
              onChange={(event) =>
                update(row.value, { remarks: event.target.value.replaceAll('\t', ' ') })
              }
            />
            <FileButton
              hideLabel
              label={row.label}
              files={item.files}
              onChange={(files) => update(row.value, { files })}
            />
            {error && (
              <small id={errorId} className="zrv-auth-field-error">
                {error}
              </small>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export function MaterialLines({ name, form, lookups, error, disabled, onChange }) {
  const lines = form[name]
  // Wrong values show at once, a missing item once its line was left (or a save was refused).
  const problems = disabled ? [] : lineErrors(lines)
  const [current, setCurrent] = useState(-1)
  const [typed, setTyped] = useState({})
  const update = (index, changes) =>
    onChange(
      name,
      lines.map((line, position) => (position === index ? { ...line, ...changes } : line)),
    )
  const known = problems.some((line) => Object.values(line).includes(error))
  return (
    <div className="zrv-qt-lines">
      {error && !known && (
        <small className="zrv-auth-field-error" role="alert">
          {error}
        </small>
      )}
      {!form.division && (
        <p className="zrv-admin-hint">Choose the division first to list its materials.</p>
      )}
      {LINE_TYPES.map((type) => (
        <section key={type} aria-label={TYPE_NAME[type]}>
          <header>
            <h3>{TYPE_NAME[type]}</h3>
            <button
              type="button"
              className="btn-secondary zrv-hr-btn"
              onClick={() => onChange(name, addLine(lines, type))}
            >
              <OrvexaIcon name="plus" size={14} /> Add line
            </button>
          </header>
          {lines.map((line, index) => {
            if (line.type !== type) return null
            const id = `qt-line-${index}`
            const position = lines.slice(0, index + 1).filter((item) => item.type === type).length
            const label = `${TYPE_NAME[type]} ${position}`
            const own = problems[index] ?? {}
            const found = {
              ...own,
              item: current === index && !error ? '' : own.item,
              ...(typed.index === index && typed.message && { [typed.key]: typed.message }),
            }
            const problem = Object.values(found).find(Boolean)
            const cell = (key) => ({
              id: `${id}-${key}`,
              className: 'ux-input zrv-hr-input',
              'aria-invalid': found[key] ? true : undefined,
              'aria-describedby': found[key] ? `${id}-error` : undefined,
            })
            const number = (key) => (
              <NumberInput
                {...cell(key)}
                value={line[key]}
                onChange={(value) => update(index, { [key]: value })}
                onProblem={(message) => setTyped({ index, key, message })}
              />
            )
            const options = lookupOptions(lookups, 'items', { unit: form.division, type })
            return (
              <div
                key={index}
                className="zrv-qt-line"
                onFocus={() => setCurrent(index)}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setCurrent(-1)
                }}
              >
                <div className="zrv-qt-line__item">
                  <label htmlFor={id}>{label}</label>
                  <SearchableLookup
                    id={id}
                    value={line.item}
                    customValue={line.item}
                    options={options}
                    onChange={(option) =>
                      update(index, {
                        item: option.code,
                        description: option.detail.slice(0, 200),
                      })
                    }
                    onClear={() => update(index, { item: '', description: '' })}
                    disabled={disabled || !form.division}
                    error={found.item}
                  />
                </div>
                <div>
                  <label htmlFor={`${id}-description`}>Description</label>
                  <input
                    {...cell('description')}
                    maxLength={200}
                    value={line.description}
                    onChange={(event) =>
                      update(index, { description: event.target.value.replaceAll('\t', ' ') })
                    }
                  />
                </div>
                <div>
                  <label htmlFor={`${id}-dosage`}>Dosage %</label>
                  {number('dosage')}
                </div>
                <div>
                  <label htmlFor={`${id}-kg`}>KG</label>
                  {number('kg')}
                </div>
                <button
                  type="button"
                  className="zrv-qt-line__remove"
                  aria-label={`Remove ${label}`}
                  title={
                    canRemoveLine(lines, index) ? undefined : 'The first line of each type stays'
                  }
                  disabled={!canRemoveLine(lines, index)}
                  onClick={() => onChange(name, removeLine(lines, index))}
                >
                  <OrvexaIcon name="trash-2" size={15} />
                </button>
                {problem && (
                  <small id={`${id}-error`} className="zrv-auth-field-error">
                    {problem}
                  </small>
                )}
              </div>
            )
          })}
        </section>
      ))}
    </div>
  )
}
