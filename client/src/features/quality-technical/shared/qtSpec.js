// The definition of a Quality & Technical form, and everything derived from it: the blank
// form, validation, the request body, the response reader and the read-only description used
// by the report drawer and the print sheet. One definition per form (see *Model.js), so the
// screens cannot disagree about a field. Pure.
//
// field: { kind, label, required?, max?, hint?, placeholder?, options?, lookup?, filterBy?,
//          readOnly?, server? (filled by the server, never sent), compact?, imagesOnly? }
// kinds: text, area, date, decimal, integer, choice (few options, cards), select, lookup
//        (searchable), check (tick box), files, and the structured lines, codes, evidence
//        and answers (rendered by the form's own component).
import { businessToday, enDate, isIsoDate } from '../../hr/recruitment/shared/hrFormat.js'
import { numberError, textLimitError } from '../../hr/recruitment/shared/formValidation.js'
import {
  ID,
  RECORD_STATUSES,
  invalidResponse,
  isoDate,
  normalizeStatus,
  text,
} from '../../hr/employee-services/shared/formRecords.js'

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const NUMERIC = Object.freeze(['decimal', 'integer'])
const EMPTY = Object.freeze({
  check: () => false,
  files: () => [],
  lines: () => [],
  codes: () => [],
  evidence: () => ({}),
  answers: () => ({}),
})
export const YES_NO = Object.freeze([
  Object.freeze({ value: 'Y', label: 'Yes', icon: 'check' }),
  Object.freeze({ value: 'N', label: 'No', icon: 'x', tone: 'hold' }),
])
export const toOptions = (labels) =>
  Object.freeze(labels.map((label) => Object.freeze({ value: label, label })))

export function defineForm(spec) {
  const sections = spec.steps.flatMap((step, index) =>
    step.sections.map((section) => ({ ...section, step: index })),
  )
  const placed = sections.flatMap((section) => section.rows.flatMap((row) => row.names))
  for (const name of placed)
    if (!spec.fields[name]) throw new Error(`${spec.key}: unknown field "${name}"`)
  for (const name of Object.keys(spec.fields))
    if (placed.filter((item) => item === name).length !== 1)
      throw new Error(`${spec.key}: "${name}" must be in exactly one section`)
  return Object.freeze({ ...spec, sections: Object.freeze(sections) })
}

export const namesOf = (section) => section.rows.flatMap((row) => row.names)
export const sectionOf = (spec, name) =>
  spec.sections.find((section) => namesOf(section).includes(name))

export const blankForm = (spec) => ({
  ...Object.fromEntries(
    Object.entries(spec.fields).map(([name, field]) => [name, EMPTY[field.kind]?.() ?? '']),
  ),
  ...spec.defaults?.(),
})

export function isFilled(field, value) {
  if (field.kind === 'evidence')
    return Object.values(value ?? {}).some((item) => item.remarks || item.files?.length)
  if (field.kind === 'lines') return (value ?? []).some((line) => line.item)
  if (Array.isArray(value)) return value.length > 0
  if (isObject(value)) return Object.keys(value).length > 0
  return typeof value === 'boolean' ? value : text(value).trim() !== ''
}
export const sectionStarted = (spec, section, form) =>
  namesOf(section).some(
    (name) => !spec.fields[name].readOnly && isFilled(spec.fields[name], form[name]),
  )
// Optional department sections count as done once something is recorded in them.
export const sectionDone = (spec, section, form) => {
  const required = namesOf(section).filter((name) => spec.fields[name].required)
  return required.length
    ? required.every((name) => isFilled(spec.fields[name], form[name]))
    : sectionStarted(spec, section, form)
}

// The largest number the server stores.
const MAX_NUMBER = 999999999
const MAX_REMARKS = 500
const FIRST_DATE = '2000-01-01'
export function fieldError(field, value) {
  if (field.readOnly) return ''
  if (!isFilled(field, value)) {
    if (!field.required) return ''
    // The wording of the shared HR fields, which show it as soon as a field is left empty.
    return `Complete ${field.label.toLowerCase()}.`
  }
  if (NUMERIC.includes(field.kind))
    return decimalError(value, { integer: field.kind === 'integer' })
  if (field.kind === 'date' && (!isIsoDate(value) || value < FIRST_DATE))
    return 'Enter a valid date.'
  // The server counts bytes: an Arabic letter takes two.
  if (['text', 'area'].includes(field.kind))
    return textLimitError(value, maxOf(field), field.label, { multiline: field.kind === 'area' })
  if (field.kind === 'evidence')
    return (
      Object.values(value)
        .map(({ remarks }) => remarksError(remarks))
        .find(Boolean) ?? ''
    )
  return ''
}
export const decimalError = (value, options) =>
  numberError(value, { decimals: 3, max: MAX_NUMBER, ...options })
export const remarksError = (value, max = MAX_REMARKS) => textLimitError(value, max, 'Remarks')
// Rules for dates of something that already happened, and for two dates in order.
export const notFuture = (value) =>
  isIsoDate(value) && value > businessToday() ? 'This date cannot be in the future.' : ''
export const notBefore = (value, first, label) =>
  isIsoDate(value) && isIsoDate(first) && value < first ? `Choose ${label} or a later date.` : ''
export const maxOf = (field) => field.max ?? (field.kind === 'area' ? 2000 : 200)

// Problems of the given sections, by field name. `spec.check` adds rules across fields.
export function validateSections(spec, form, sections) {
  const errors = {}
  const names = sections.flatMap(namesOf)
  for (const name of names) {
    const error = fieldError(spec.fields[name], form[name])
    if (error) errors[name] = error
  }
  for (const [name, error] of Object.entries(spec.check?.(form) ?? {}))
    if (names.includes(name) && error) errors[name] ??= error
  return errors
}

// The problems to show while the user works, of the sections they may edit. `attempted` holds
// the sections a Save, Submit or Continue was refused for: everything shows there. Elsewhere
// a value that cannot be right shows at once, and an empty required field, a date or a rule
// across fields once the user left it (`left`; `spec.checkAfter` names the field to wait for).
export function liveErrors(spec, form, sections, { attempted, left }) {
  const found = validateSections(spec, form, sections)
  return Object.fromEntries(
    Object.entries(found).filter(([name, error]) => {
      if (attempted.includes(sectionOf(spec, name).key)) return true
      const field = spec.fields[name]
      const own = fieldError(field, form[name]) === error
      if (left.includes(own ? name : (spec.checkAfter?.[name] ?? name))) return true
      if (!own || field.kind === 'date' || !isFilled(field, form[name])) return false
      // "12." is a number still being typed.
      return !NUMERIC.includes(field.kind) || !form[name].endsWith('.')
    }),
  )
}
// Where the page shows a problem the server names (see useRecruitmentForm).
export const serverFields = (spec) =>
  Object.fromEntries(
    Object.entries(spec.fields).map(([name, { label }]) => [
      name,
      { key: name, label, step: sectionOf(spec, name).step },
    ]),
  )
// The server names a value inside a field ("materials.0.kg"): keep the field. Other refusals
// (a locked section) explain themselves in their message, not beside a field.
export function fieldFailure(error) {
  if (Array.isArray(error?.details))
    error.details =
      error.code === 'VALIDATION_ERROR'
        ? error.details.map((item) => ({
            ...item,
            field: text(item?.field)
              .replace(/^body\./, '')
              .split('.')[0],
            message: text(item?.message),
          }))
        : []
  return error
}

export const sectionsOf = (spec, keys) =>
  spec.sections.filter((section) => keys.includes(section.key))
export const requestSections = (spec) =>
  spec.sections.filter((section) => section.phase === 'request')
export const firstStep = (spec, errors) =>
  Math.min(...Object.keys(errors).map((name) => sectionOf(spec, name).step))

// ---- API shapes. File contents travel separately (qtFiles.js, qtService.js).
const files = (value) =>
  (Array.isArray(value) ? value : []).map((file) => ({
    fileId: text(file?.fileId),
    fileName: text(file?.fileName),
    sizeBytes: Number(file?.sizeBytes) || 0,
  }))
const numberOrNull = (value) => (text(value).trim() === '' ? null : Number(value))
const LINE_NUMBERS = Object.freeze(['dosage', 'kg', 'actualKg'])

const toWire = (field, value) => {
  if (NUMERIC.includes(field.kind)) return numberOrNull(value)
  if (field.kind === 'lines')
    return value.map(({ type, item, description, dosage, kg }) => ({
      type,
      item,
      description,
      dosage: numberOrNull(dosage),
      kg: numberOrNull(kg),
    }))
  if (field.kind === 'evidence')
    return Object.fromEntries(
      Object.entries(value).map(([code, item]) => [code, { remarks: text(item.remarks).trim() }]),
    )
  if (typeof value === 'string') return value.trim()
  return structuredClone(value)
}
const readLine = (line) => ({
  type: text(line?.type),
  item: text(line?.item),
  description: text(line?.description),
  ...Object.fromEntries(LINE_NUMBERS.map((name) => [name, text(line?.[name])])),
  comments: text(line?.comments),
})
const fromWire = (field, value) => {
  if (field.kind === 'files') return files(value)
  if (field.kind === 'check') return value === true
  if (field.kind === 'date') return isoDate(value)
  if (field.kind === 'lines') return (Array.isArray(value) ? value : []).map(readLine)
  if (field.kind === 'codes') return (Array.isArray(value) ? value : []).map(text)
  if (field.kind === 'evidence')
    return Object.fromEntries(
      Object.entries(isObject(value) ? value : {}).map(([code, item]) => [
        code,
        { remarks: text(item?.remarks), files: files(item?.files) },
      ]),
    )
  if (field.kind === 'answers') return isObject(value) ? structuredClone(value) : {}
  return text(value)
}

// The answers of the given sections (every section when `keys` is left out).
export function formBody(spec, form, keys = spec.sections.map((section) => section.key)) {
  const source = spec.prepare?.(form) ?? form
  return Object.fromEntries(
    sectionsOf(spec, keys)
      .flatMap(namesOf)
      .filter((name) => spec.fields[name].kind !== 'files' && !spec.fields[name].server)
      .map((name) => [name, toWire(spec.fields[name], source[name])]),
  )
}

const readApproval = (value) =>
  value
    ? Object.freeze({
        instanceId: text(value.instanceId),
        levelNo: Number(value.levelNo) || 0,
        levelName: text(value.levelName),
        waitingOn: (Array.isArray(value.waitingOn) ? value.waitingOn : []).map(text),
      })
    : null
export function readMeta(data) {
  const id = text(data?.id)
  const status = normalizeStatus(data?.status)
  if (!ID.test(id) || !RECORD_STATUSES.includes(status)) throw invalidResponse('record')
  return {
    id,
    // Some records of the old application have no number.
    number: text(data.number) || `#${id}`,
    version: Number(data.version) || 1,
    latest: data.latest !== false,
    status,
    createdBy: text(data.createdBy),
    createdAt: isoDate(data.createdAt),
    updatedAt: isoDate(data.updatedAt),
    waitingOn: text(data.waitingOn),
    legacy: data.legacy === true,
    editable: (Array.isArray(data.editable) ? data.editable : []).map(text),
    canSubmit: data.canSubmit === true,
    canRevise: data.canRevise === true,
    canConsume: data.canConsume === true,
    approval: readApproval(data.approval),
  }
}
// { id, number, version, status, …, form, consumption }
export const readRecord = (spec, data) =>
  Object.freeze({
    ...readMeta(data),
    form: Object.fromEntries(
      Object.entries(spec.fields).map(([name, field]) => [name, fromWire(field, data[name])]),
    ),
    consumption: (Array.isArray(data.consumption) ? data.consumption : []).map((row) => ({
      code: text(row?.code),
      description: text(row?.description),
      quantity: text(row?.quantity),
      remarks: text(row?.remarks),
    })),
  })

export const reference = (record) =>
  `${record.number}${record.version > 1 ? ` · v${record.version}` : ''}`

// ---- Read-only description (drawer and print sheet).
// Lookups can hold thousands of items, so each filtered list and label index is built once per
// loaded lookup set, not on every keystroke.
const prepared = new WeakMap()
function prepare(lookups, key, build) {
  if (!prepared.has(lookups)) prepared.set(lookups, new Map())
  const cache = prepared.get(lookups)
  if (!cache.has(key)) cache.set(key, build())
  return cache.get(key)
}
// The options of one lookup for a business unit (and item type), as { code, name, detail }: `detail` is the item's
// own description, `description` the same text when the label does not contain it.
export function lookupOptions(lookups, name, { unit = '', type = '' } = {}) {
  if (!lookups?.[name]) return []
  return prepare(lookups, `${name}|${unit}|${type}`, () =>
    lookups[name]
      .filter(
        (item) => (!unit || !item.unit || item.unit === unit) && (!type || item.type === type),
      )
      .map(({ value, label, description = '' }) => ({
        code: value,
        name: label,
        detail: description ?? '',
        ...(description && !label.includes(description) && { description }),
      })),
  )
}
const lookupLabel = (lookups, name, value) =>
  lookups?.[name] &&
  prepare(
    lookups,
    `${name}#labels`,
    () => new Map(lookups[name].map((item) => [item.value, item.label])),
  ).get(value)
export function displayValue(field, value, lookups) {
  if (field.kind === 'check') return value ? 'Yes' : 'No'
  if (!isFilled(field, value)) return ''
  if (field.kind === 'date') return enDate(value)
  if (field.kind === 'files') return value.map((file) => file.fileName).join(', ')
  const label = field.lookup
    ? lookupLabel(lookups, field.lookup, value)
    : field.options?.find((item) => item.value === value)?.label
  return label ?? text(value)
}
const STRUCTURED = Object.freeze(['lines', 'codes', 'evidence', 'answers'])

// [{ key, title, icon, tone, facts, texts, tables }] in form order. `spec.tables(form)`
// describes the structured fields: { fieldName: [{ title, columns, rows }] }.
export function describe(spec, form, lookups) {
  const tables = spec.tables?.(form, lookups) ?? {}
  return spec.sections.map((section) => {
    const names = namesOf(section).filter((name) => !spec.hides?.(name, form))
    const labelled = (kinds) =>
      names
        .filter((name) => kinds(spec.fields[name].kind))
        .map((name) => [
          spec.labelOf?.(name, form) ?? spec.fields[name].label,
          displayValue(spec.fields[name], form[name], lookups),
        ])
    return {
      key: section.key,
      title: section.title,
      icon: section.icon,
      tone: section.tone,
      facts: labelled((kind) => kind !== 'area' && !STRUCTURED.includes(kind)),
      texts: labelled((kind) => kind === 'area').filter(([, value]) => value),
      tables: names.flatMap((name) => tables[name] ?? []).filter((table) => table.rows.length),
    }
  })
}

// The heading of a record: { title, sub, facts: [[label, value]] }.
export function headlineOf(spec, form, lookups) {
  const show = (name) => displayValue(spec.fields[name], form[name], lookups)
  const { title, sub, facts } = spec.headline(form, show)
  return { title, sub, facts: facts.map((name) => [spec.fields[name].label, show(name)]) }
}

// What was used in the trial, once recorded: { title, columns, rows } or null.
export function consumptionTable({ form, consumption }) {
  const lines = (form.materials instanceof Array ? form.materials : []).filter(
    (line) => line.actualKg || line.comments,
  )
  const [quantity, rows] = consumption.length
    ? ['Quantity', consumption.map((row) => [row.code, row.description, row.quantity, row.remarks])]
    : [
        'Actual KG',
        lines.map((line) => [line.item, line.description, line.actualKg, line.comments]),
      ]
  return rows.length
    ? {
        title: 'Material consumption',
        columns: ['Material', 'Description', quantity, 'Remarks'],
        rows,
      }
    : null
}
