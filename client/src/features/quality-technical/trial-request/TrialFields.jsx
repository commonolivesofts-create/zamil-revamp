import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { SearchableLookup } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { Chips, FileButton } from '../shared/QtInputs.jsx'
import {
  INSPECTIONS,
  LAB_TESTS,
  LINE_TYPES,
  addLine,
  canRemoveLine,
  evidenceRows,
  lineErrors,
  removeLine,
} from './trialModel.js'

const TYPE_NAME = Object.freeze({
  RM: 'Raw material',
  MB: 'Master batch',
  Additive: 'Additive',
  Recycle: 'Recycle',
  IL: 'IL',
})
const NUMBER = /^\d*(\.\d*)?$/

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
export function EvidenceField({ name, form, onChange }) {
  const update = (code, changes) => {
    const current = form[name][code] ?? { remarks: '', files: [] }
    onChange(name, { ...form[name], [code]: { ...current, ...changes } })
  }
  return (
    <ul className="zrv-qt-evidence" aria-label="Remarks and attachments">
      {evidenceRows(form).map((row) => {
        const item = form[name][row.value] ?? { remarks: '', files: [] }
        return (
          <li key={row.value}>
            <b>{row.label}</b>
            <input
              className="ux-input zrv-hr-input"
              aria-label={`Remarks: ${row.label}`}
              placeholder="Remarks"
              maxLength={500}
              value={item.remarks}
              onChange={(event) => update(row.value, { remarks: event.target.value })}
            />
            <FileButton
              hideLabel
              label={row.label}
              files={item.files}
              onChange={(files) => update(row.value, { files })}
            />
          </li>
        )
      })}
    </ul>
  )
}

export function MaterialLines({ name, form, lookups, error, disabled, onChange }) {
  const lines = form[name]
  // Line problems show once a save was refused.
  const problems = error ? lineErrors(lines) : []
  const update = (index, changes) =>
    onChange(
      name,
      lines.map((line, position) => (position === index ? { ...line, ...changes } : line)),
    )
  const number = (index, key) => (event) => {
    if (NUMBER.test(event.target.value)) update(index, { [key]: event.target.value })
  }
  return (
    <div className="zrv-qt-lines">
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
            const problem = problems[index]
            const options = lookups.items.filter(
              (item) => item.type === type && (!item.unit || item.unit === form.division),
            )
            return (
              <div key={index} className="zrv-qt-line">
                <div className="zrv-qt-line__item">
                  <label htmlFor={id}>{label}</label>
                  <SearchableLookup
                    id={id}
                    value={line.item}
                    customValue={line.item}
                    options={options.map((item) => ({ code: item.value, name: item.label }))}
                    onChange={(option) =>
                      update(index, {
                        item: option.code,
                        description: options.find((item) => item.value === option.code).description,
                      })
                    }
                    onClear={() => update(index, { item: '', description: '' })}
                    disabled={disabled || !form.division}
                    error={problem}
                  />
                </div>
                <div>
                  <label htmlFor={`${id}-description`}>Description</label>
                  <input
                    id={`${id}-description`}
                    className="ux-input zrv-hr-input"
                    maxLength={200}
                    value={line.description}
                    onChange={(event) => update(index, { description: event.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor={`${id}-dosage`}>Dosage %</label>
                  <input
                    id={`${id}-dosage`}
                    className="ux-input zrv-hr-input"
                    inputMode="decimal"
                    value={line.dosage}
                    onChange={number(index, 'dosage')}
                  />
                </div>
                <div>
                  <label htmlFor={`${id}-kg`}>KG</label>
                  <input
                    id={`${id}-kg`}
                    className="ux-input zrv-hr-input"
                    inputMode="decimal"
                    value={line.kg}
                    onChange={number(index, 'kg')}
                  />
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
