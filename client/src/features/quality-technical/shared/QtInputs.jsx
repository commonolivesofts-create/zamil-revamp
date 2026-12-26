import { useContext, useId, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { fieldProps } from '@/features/security-administration/adminForms.js'
import {
  ChoiceCards,
  FileDrop,
  HrField,
  SearchableLookup,
} from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { normalizeDigits } from '@/features/hr/recruitment/shared/formValidation.js'
import { FileContext } from './fileContext.js'
import { ACCEPT, acceptFiles } from './qtFiles.js'
import { lookupOptions, maxOf } from './qtSpec.js'

const FILE_TEXT = Object.freeze({
  title: 'Attach files',
  hint: 'Drop files here or click to browse',
  uploadNote: 'Files are uploaded when you save.',
  remove: (name) => `Remove ${name}`,
  size: (kb) => `${kb} KB`,
})

const DECIMAL = /^\d*(\.\d*)?$/
const INTEGER = /^\d*$/
// An input for numbers: Arabic digits become Latin ones, anything else is refused with a
// reason (`onProblem`, '' once it is solved) instead of being dropped silently.
export function NumberInput({ integer = false, value, onChange, onProblem, ...props }) {
  return (
    <input
      {...props}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      autoComplete="off"
      value={value}
      onChange={(event) => {
        const next = normalizeDigits(event.target.value).trim()
        if (!(integer ? INTEGER : DECIMAL).test(next)) {
          onProblem(
            integer
              ? 'Use digits only; letters are not accepted.'
              : 'Use digits and a decimal point only.',
          )
          return
        }
        onProblem('')
        onChange(next)
      }}
      onBlur={() => onProblem('')}
    />
  )
}
// The shared field checks numbers to two decimals; these forms store three. It leaves a
// component of its own alone and shows the problem it is given.
function NumberField({ frame, input, field, onValue }) {
  const [typed, setTyped] = useState('')
  const error = typed || frame.error
  return (
    <HrField {...frame} error={error}>
      <NumberInput
        {...input}
        {...fieldProps(input.id, { error, hint: field.hint })}
        className="ux-input zrv-hr-input"
        integer={field.kind === 'integer'}
        readOnly={field.readOnly}
        onChange={onValue}
        onProblem={setTyped}
      />
    </HrField>
  )
}

// A file name: a download link once it is saved. A link still works in a read-only section.
function FileName({ file }) {
  const download = useContext(FileContext)
  if (file.file) return <span title={file.fileName}>{file.fileName}</span>
  if (!file.fileId || !download)
    return (
      <span title={file.fileId ? file.fileName : 'Not available: attached in the old application'}>
        {file.fileName}
      </span>
    )
  return (
    <a
      href={download.href(file)}
      title={`Download ${file.fileName}`}
      onClick={(event) => {
        event.preventDefault()
        download.open(file)
      }}
    >
      {file.fileName}
    </a>
  )
}
function FileItems({ files, onChange }) {
  return files.map((file, index) => (
    <span key={`${file.fileName}-${index}`} className="zrv-qt-files__item">
      <FileName file={file} />
      <button
        type="button"
        aria-label={FILE_TEXT.remove(file.fileName)}
        onClick={() => onChange(files.filter((_, position) => position !== index))}
      >
        <OrvexaIcon name="x" size={12} />
      </button>
    </span>
  ))
}
const FileProblem = ({ problem }) =>
  problem && (
    <small className="zrv-auth-field-error" role="alert">
      {problem}
    </small>
  )

// Small toggle buttons: one choice (choosing it again clears it) or, with `multi`, several.
export function Chips({
  label,
  options,
  value,
  onChange,
  multi = false,
  error,
  hideLabel,
  required,
}) {
  const id = useId()
  const isOn = (code) => (multi ? value.includes(code) : value === code)
  const choose = (code) => {
    if (multi) onChange(isOn(code) ? value.filter((item) => item !== code) : [...value, code])
    else onChange(isOn(code) ? '' : code)
  }
  return (
    <div className={error ? 'zrv-hr-is-bad' : undefined}>
      <span className={hideLabel ? 'zrv-hr-sr' : 'zrv-hr-label'} id={`${id}-label`}>
        {label}
        {required && (
          <i className="zrv-hr-req" aria-hidden="true">
            *
          </i>
        )}
      </span>
      <div
        className="zrv-qt-chips"
        role="group"
        aria-labelledby={`${id}-label`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`zrv-qt-chip${option.tone ? ` zrv-qt-is-${option.tone}` : ''}`}
            aria-pressed={isOn(option.value)}
            onClick={() => choose(option.value)}
          >
            {isOn(option.value) && <OrvexaIcon name="check" size={13} />}
            {option.label}
          </button>
        ))}
      </div>
      {error && (
        <small id={`${id}-error`} className="zrv-auth-field-error">
          {error}
        </small>
      )}
    </div>
  )
}

// One-line attachment control for rows with many of them.
export function FileButton({ label, files, onChange, hideLabel = false }) {
  const id = useId()
  const [problem, setProblem] = useState('')
  return (
    <div className="zrv-qt-files" role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className={hideLabel ? 'zrv-hr-sr' : 'zrv-hr-label'}>
        {label}
      </span>
      <div className="zrv-qt-files__row">
        <label className="zrv-qt-files__add">
          <OrvexaIcon name="paperclip" size={14} />
          <span>Attach</span>
          <input
            type="file"
            multiple
            accept={ACCEPT}
            className="zrv-hr-sr"
            aria-label={`Attach files: ${label}`}
            onChange={(event) => {
              const added = [...event.target.files].map((file) => ({
                fileName: file.name,
                sizeBytes: file.size,
                file,
              }))
              event.target.value = ''
              const { kept, problem: refused } = acceptFiles([...files, ...added])
              setProblem(refused)
              if (kept.length > files.length) onChange(kept)
            }}
          />
        </label>
        <FileItems files={files} onChange={onChange} />
      </div>
      <FileProblem problem={problem} />
    </div>
  )
}

function FilesField({ field, value, onChange, disabled }) {
  const [problem, setProblem] = useState('')
  if (field.compact) return <FileButton label={field.label} files={value} onChange={onChange} />
  const saved = value.filter((file) => !file.file)
  return (
    <div role="group" aria-label={field.label}>
      <span className="zrv-hr-label">{field.label}</span>
      {saved.length > 0 && (
        <div className="zrv-qt-files__row zrv-qt-files__saved">
          <FileItems
            files={saved}
            onChange={(next) => onChange([...next, ...value.filter((file) => file.file)])}
          />
        </div>
      )}
      {disabled && !value.length && <p className="zrv-admin-hint">No files attached.</p>}
      <FileDrop
        files={value.filter((file) => file.file)}
        onChange={(pending) => {
          const { kept, problem: refused } = acceptFiles([...saved, ...pending], field.imagesOnly)
          setProblem(refused)
          onChange(kept)
        }}
        disabled={disabled}
        text={field.imagesOnly ? { ...FILE_TEXT, title: 'Attach images' } : FILE_TEXT}
      />
      <FileProblem problem={problem} />
    </div>
  )
}

// Several tick options stored as codes.
export function CodesField({ name, field, form, error, onChange }) {
  return (
    <Chips
      multi
      label={field.label}
      options={field.options}
      value={form[name]}
      error={error}
      onChange={(value) => onChange(name, value)}
    />
  )
}

// The control of one plain field. Structured kinds come from the form's own components.
export function QtField({
  name,
  field,
  label = field.label,
  form,
  lookups,
  error,
  disabled,
  onChange,
}) {
  const id = `qt-${name}`
  const value = form[name]
  // A tab, for example pasted from a spreadsheet, is not text.
  const update = (event) => onChange(name, event.target.value.replaceAll('\t', ' '))
  const frame = {
    id,
    label,
    required: field.required,
    hint: field.hint,
    error,
  }
  const input = {
    ...fieldProps(id, { error, hint: field.hint }),
    'aria-required': field.required || undefined,
    // Also tells the shared field to leave a read-only section unchecked.
    disabled,
    value,
    onChange: update,
    placeholder: field.placeholder,
  }
  if (field.kind === 'files')
    return (
      <FilesField
        field={field}
        value={value}
        disabled={disabled}
        onChange={(next) => onChange(name, next)}
      />
    )
  if (field.kind === 'choice') {
    const iconic = field.options.length < 4 && field.options[0].value !== 'Y'
    const choice = iconic ? (
      <ChoiceCards
        compact
        label={
          <>
            {label}
            {field.required && (
              <i className="zrv-hr-req" aria-hidden="true">
                *
              </i>
            )}
          </>
        }
        options={field.options.map((option) => ({ ...option, title: option.label }))}
        value={value}
        error={error}
        onChange={(next) => onChange(name, next)}
      />
    ) : (
      <Chips
        label={label}
        required={field.required}
        options={field.options}
        value={value}
        error={error}
        onChange={(next) => onChange(name, next)}
      />
    )
    return <div data-qt-field={name}>{choice}</div>
  }
  if (field.kind === 'check')
    return (
      <label className="zrv-qt-check">
        <input
          id={id}
          type="checkbox"
          checked={value}
          onChange={(event) => onChange(name, event.target.checked)}
        />
        <span>{label}</span>
      </label>
    )
  if (field.kind === 'lookup')
    return (
      <HrField {...frame}>
        <SearchableLookup
          id={id}
          value={value}
          // A saved value that left the list still shows.
          customValue={value}
          options={
            field.filterBy && !form[field.filterBy]
              ? []
              : lookupOptions(lookups, field.lookup, {
                  unit: field.filterBy && form[field.filterBy],
                })
          }
          onChange={(option) => onChange(name, option.code)}
          onClear={() => onChange(name, '')}
          placeholder={
            field.filterBy && !form[field.filterBy]
              ? `Choose the ${field.filterBy} first`
              : undefined
          }
          noResults={
            field.filterBy && !form[field.filterBy]
              ? `Choose the ${field.filterBy} first`
              : 'No matching options'
          }
          error={error}
          disabled={disabled}
          required={field.required}
        />
      </HrField>
    )
  if (field.kind === 'select')
    return (
      <HrField {...frame}>
        <select {...input} className="ux-select zrv-hr-input">
          <option value="">Select</option>
          {/* A value of the old application that is no longer offered still shows. */}
          {value && !field.options.some((option) => option.value === value) && (
            <option value={value}>{value}</option>
          )}
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </HrField>
    )
  if (field.kind === 'area')
    return (
      <HrField {...frame} wide>
        <textarea
          {...input}
          className="ux-textarea zrv-hr-input"
          rows={3}
          maxLength={maxOf(field)}
        />
      </HrField>
    )
  if (['decimal', 'integer'].includes(field.kind))
    return (
      <NumberField
        frame={frame}
        input={input}
        field={field}
        onValue={(next) => onChange(name, next)}
      />
    )
  return (
    <HrField {...frame}>
      <input
        {...input}
        className="ux-input zrv-hr-input"
        type={field.kind === 'date' ? 'date' : 'text'}
        maxLength={field.kind === 'date' ? undefined : maxOf(field)}
        readOnly={field.readOnly}
      />
    </HrField>
  )
}
