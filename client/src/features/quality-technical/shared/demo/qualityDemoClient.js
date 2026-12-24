// DEMO ADAPTER ONLY: in-memory /quality-technical endpoints for the three forms, with the
// rules a backend must keep (who may change what is a page concern in phase 1): approved
// records are read-only, only drafts and rejected requests are submitted, a revision keeps
// the number and raises the version. Lost on reload.
import {
  clone,
  containsText,
  createDemoTransport,
} from '../../../hr/employee-services/shared/demo/formsDemoKit.js'
import { businessToday } from '../../../hr/recruitment/shared/hrFormat.js'
import { isEditable } from '../../../hr/employee-services/shared/formRecords.js'
import { QT_FORMS } from '../qtForms.js'
import { fieldError, waitingOn } from '../qtSpec.js'
import { DEMO_LOOKUPS, createDemoRecords } from './qualityDemoData.js'

const pad = (value, size) => String(value).padStart(size, '0')
// CI3 numbers: "IM N001-26" / "Z3P N001-26", "AAP - 0001" and "AAP-0001".
const NUMBER = {
  'qt-tool-trial': (record) =>
    `${record.plant === 'Z3P' ? 'Z3P' : 'IM'} N${pad(record.sequence, 3)}-${record.createdAt.slice(2, 4)}`,
  'qt-trial': (record) => `${record.division} - ${pad(record.sequence, 4)}`,
  'qt-validation': (record) => `${record.division}-${pad(record.sequence, 4)}`,
}
const STRUCTURED = ['lines', 'evidence', 'answers']

export function createQualityDemoClient({
  latencyMs = 120,
  today = businessToday,
  records = createDemoRecords(today()),
} = {}) {
  const routes = QT_FORMS.flatMap((spec) => {
    const store = clone(records[spec.key]).map((record, index, all) => ({
      ...record,
      id: all.length - index,
    }))
    const nextId = () => Math.max(0, ...store.map((record) => record.id)) + 1
    const present = (record) => ({
      ...record,
      id: String(record.id),
      number: NUMBER[spec.key](record),
      latest: !store.some(
        (other) => other.sequence === record.sequence && other.version > record.version,
      ),
      waitingOn: waitingOn(spec, record, record.status),
    })
    // List rows leave out the large structured fields.
    const row = (record) =>
      Object.fromEntries(
        Object.entries(present(record)).filter(
          ([name]) => name !== 'consumption' && !STRUCTURED.includes(spec.fields[name]?.kind),
        ),
      )
    const find = (id, fail) =>
      store.find((record) => String(record.id) === id) ??
      fail(404, 'RESOURCE_NOT_FOUND', `${spec.noun} not found`)
    const open = (record, fail) =>
      record.status === 'APPROVED'
        ? fail(409, 'CONFLICT', `An approved ${spec.noun.toLowerCase()} cannot be changed`)
        : record
    const prepare = (body, fail) => {
      const names = Object.keys(spec.fields)
      for (const name of names) {
        const message = fieldError(spec.fields[name], textual(spec.fields[name], body?.[name]))
        if (message) fail(400, 'VALIDATION_ERROR', message, [{ field: name, message }])
      }
      return Object.fromEntries(names.map((name) => [name, clone(body[name] ?? null)]))
    }
    const touch = (record, changes) => Object.assign(record, changes, { updatedAt: today() })
    const matches = (params) => (record) => {
      const shown = present(record)
      return (
        spec.filters.every(
          (name) =>
            name === 'q' || !params[name] || String(shown[name] ?? '') === String(params[name]),
        ) &&
        (!params.q ||
          [shown.number, shown.createdBy, ...spec.search.map((name) => shown[name])].some((value) =>
            containsText(value, params.q),
          )) &&
        (!params.from || record.createdAt >= params.from) &&
        (!params.to || record.createdAt <= params.to)
      )
    }
    const path = (suffix) => new RegExp(`^${spec.base}${suffix}$`)
    return [
      [path('/lookups'), { get: ({ respond }) => respond(DEMO_LOOKUPS) }],
      [
        path(''),
        {
          get({ params, respond }) {
            const { page = 1, pageSize = 25 } = params
            const found = store
              .filter(matches(params))
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
            return respond({
              items: found.slice((page - 1) * pageSize, page * pageSize).map(row),
              page,
              pageSize,
              total: found.length,
            })
          },
          post({ body, respond, fail }) {
            const fields = prepare(body, fail)
            const record = {
              ...fields,
              id: nextId(),
              sequence: Math.max(0, ...store.map((item) => item.sequence)) + 1,
              version: 1,
              status: 'DRAFT',
              createdBy: fields.trialOwner || fields.requestedBy || 'Demo user',
              createdAt: today(),
              updatedAt: today(),
              consumption: [],
            }
            store.push(record)
            return respond(present(record), { status: 201 })
          },
        },
      ],
      [
        path('/([0-9]+)'),
        {
          get: ({ match, respond, fail }) => respond(present(find(match[1], fail))),
          put({ match, body, respond, fail }) {
            const record = open(find(match[1], fail), fail)
            const previous = record.materials
            touch(record, prepare(body, fail))
            // Actual quantities recorded in the consumption report survive a form save.
            if (spec.fields.materials?.kind === 'lines')
              record.materials = keepActuals(record.materials, previous)
            return respond(present(record))
          },
        },
      ],
      [
        path('/([0-9]+)/submit'),
        {
          post({ match, respond, fail }) {
            const record = find(match[1], fail)
            if (!isEditable(record.status))
              fail(409, 'CONFLICT', 'Only a draft or rejected request can be submitted')
            return respond(present(touch(record, { status: 'INPROCESS' })))
          },
        },
      ],
      [
        path('/([0-9]+)/revisions'),
        {
          post({ match, respond, fail }) {
            const source = find(match[1], fail)
            if (!spec.revise?.allowed({ ...present(source), form: source }))
              fail(409, 'CONFLICT', 'A new version cannot be created from this record')
            const copy = {
              ...clone(source),
              id: nextId(),
              version: source.version + 1,
              status: 'DRAFT',
              createdAt: today(),
              updatedAt: today(),
              // The new attempt has no result yet; CI3 copied the old "redo" answer.
              ...('passRedo' in source && { passRedo: '' }),
            }
            store.push(copy)
            return respond(present(copy), { status: 201 })
          },
        },
      ],
      [
        path('/([0-9]+)/consumption'),
        {
          put({ match, body, respond, fail }) {
            const record = open(find(match[1], fail), fail)
            const rows = Array.isArray(body?.rows)
              ? body.rows
              : fail(400, 'VALIDATION_ERROR', 'Rows are required')
            if (spec.fields.materials?.kind === 'lines') {
              const used = record.materials.filter((line) => line.item)
              if (rows.length !== used.length)
                fail(409, 'CONFLICT', 'The material lines have changed; reload the report')
              used.forEach((line, index) => {
                line.actualKg = rows[index].actualKg
                line.comments = rows[index].comments
              })
              return respond(present(touch(record, {})))
            }
            return respond(present(touch(record, { consumption: clone(rows) })))
          },
        },
      ],
    ]
  })
  return createDemoTransport({ latencyMs, routes })
}

const textual = (field, value) =>
  ['decimal', 'integer', 'text', 'area', 'date', 'choice', 'select', 'lookup'].includes(field.kind)
    ? String(value ?? '')
    : value
const keepActuals = (lines, previous) =>
  lines.map((line, index) => {
    const old = previous[index]
    return old?.type === line.type && old.item === line.item
      ? { ...line, actualKg: old.actualKg, comments: old.comments }
      : line
  })
