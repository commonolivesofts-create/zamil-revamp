// An in-memory /api/v1/quality-technical that follows the backend contract
// (server/src/modules/quality-technical/quality.forms.js): strict bodies, sections locked by
// phase, status and approval level, files on their own endpoints, read-only old records.
// All people, customers and products are fictional.
import {
  QUALITY_FORMS,
  fieldsOf,
} from '../../../server/src/modules/quality-technical/quality.forms.js'

const option = (value, label = value, unit, extra) => ({
  value,
  label,
  ...(unit && { unit }),
  ...extra,
})
const item = (type, value, description, unit) =>
  option(value, `${value} · ${description}`, unit, { type, description })
const ITEMS = [
  item('RM', 'RM-PP-01', 'PP random copolymer', 'PKG'),
  item('RM', 'RM-HD-01', 'HDPE injection grade', 'AAP'),
  item('MB', 'MB-WH-01', 'White master batch'),
  item('Additive', 'AD-UV-01', 'UV stabiliser'),
  item('Recycle', 'RC-HD-01', 'Recycled HDPE'),
  item('IL', 'IL-LB-01', 'In-mould label set'),
]
const product = (value, description, unit, price, weight) =>
  option(value, `${value} · ${description}`, unit, { description, price, weight })
const LOOKUPS = {
  products: [
    product('DEMO-CR-01', 'Bottle crate 24', 'AAP', 9.5, 1450),
    product('DEMO-TB-05', 'Food tub 1 kg', 'PKG', 0.62, 34),
  ],
  items: ITEMS,
  rawMaterials: ITEMS.filter((entry) => entry.type === 'RM'),
  masterBatches: ITEMS.filter((entry) => entry.type === 'MB'),
  additives: ITEMS.filter((entry) => entry.type === 'Additive'),
  machines: [option('IM-250', 'IM-250 · 250 T', 'AAP'), option('BM-120', 'BM-120 · 120 T', 'PKG')],
  jobOrders: [option('JO-50011', undefined, 'AAP'), option('JO-60021', undefined, 'PKG')],
  assets: [option('A-1001', 'A-1001 · Crate mold', 'AAP'), option('A-2001', 'A-2001 · Cup mold')],
  customers: [option('Sample Dairy Co.'), option('Sample Paints')],
}
const LISTS = {
  'tool-trial': ['products', 'items', 'machines', 'jobOrders'],
  trial: ['products', 'machines', 'jobOrders'],
  validation: ['rawMaterials', 'masterBatches', 'additives', 'machines', 'assets', 'customers'],
}
const REQUEST = {
  'tool-trial': {
    priority: 'High',
    machine: 'IM-250',
    trialOwner: 'Sample Employee 001',
    productCode: 'DEMO-CR-01',
    productDescription: 'Bottle crate 24',
    productType: 'Finished Good',
    customerName: 'Sample Dairy Co.',
    standardWeight: 1450,
    labSamples: 10,
    customerSamples: 5,
    totalSamples: 15,
    cost: 142.5,
    trialReason: 'Material Change',
    tests: ['VISUAL', 'DROP_TEST'],
    evidence: { VISUAL: { remarks: 'Check the handle.', files: [] } },
    materials: [
      { type: 'RM', item: 'RM-HD-01', description: 'HDPE injection grade', dosage: 97, kg: 120 },
      { type: 'MB', item: 'MB-WH-01', description: 'White master batch', dosage: 3, kg: 3.75 },
    ],
  },
  trial: {
    priority: 'Normal',
    technician: 'Sample Employee 002',
    productCode: 'DEMO-CR-01',
    productDescription: 'Bottle crate 24',
    productType: 'Finished Good',
    customerName: 'Sample Dairy Co.',
    labSamples: 10,
    customerSamples: 5,
    totalSamples: 15,
    changes: ['MATERIAL'],
    requestedBy: 'Sample Employee 001',
  },
  validation: {
    priority: 'Medium',
    equipment: 'Mold',
    requestDate: '2026-12-01',
    asset: 'A-1001',
    customerName: 'Sample Dairy Co.',
    description: 'Crate mold validation before release.',
    iqAnswers: { 'IQ.Mold': { 0: 'Y', 5: 'N/A' } },
  },
}
// [status, extra]: `level` is the approval level whose open task the signed-in user holds.
const SEEDS = {
  'tool-trial': [
    ['DRAFT'],
    ['INPROCESS', { level: 1, waitingOn: 'PLANNING' }],
    ['INPROCESS', { level: 2, waitingOn: 'PRODUCTION' }],
    ['REJECTED', { fields: { passRedo: 'redo' } }],
    ['APPROVED', { fields: { passRedo: 'pass' } }],
    ['APPROVED', { legacy: true, number: '' }],
  ],
  trial: [
    ['DRAFT'],
    ['INPROCESS', { level: 1, waitingOn: 'QUALITY' }],
    ['INPROCESS', { creator: false, waitingOn: 'APPROVAL' }],
    ['APPROVED', { fields: { trialResult: 'pass' } }],
    ['APPROVED', { legacy: true, fields: { trialResult: 'fail', productType: '' } }],
  ],
  validation: [
    ['DRAFT'],
    ['INPROCESS', { waitingOn: 'RESULTS' }],
    ['REJECTED'],
    ['APPROVED', { fields: { validationResult: 'Y' } }],
  ],
}

const fail = (status, code, message, details = []) =>
  Object.assign(new Error(message), { status, code, details })
const isPlain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const BLANKS = { codes: [], files: [], lines: [], evidence: {}, answers: {}, decimal: null }
const blankOf = (kind) => structuredClone(BLANKS[kind] ?? (kind === 'integer' ? null : ''))

function valid(field, value) {
  if (field.kind === 'decimal' || field.kind === 'integer')
    return value === null || (Number.isFinite(value) && value >= 0)
  if (field.kind === 'pick') return value === '' || field.values.includes(value)
  if (field.kind === 'date') return value === '' || /^\d{4}-\d\d-\d\d$/.test(value)
  if (field.kind === 'codes') return value.every((code) => code in field.columns)
  if (field.kind === 'evidence')
    return Object.entries(value).every(
      ([code, entry]) => code in field.columns && String(Object.keys(entry)) === 'remarks',
    )
  if (field.kind === 'lines')
    return value.every(
      (line) =>
        String(Object.keys(line)) === 'type,item,description,dosage,kg' &&
        field.types.includes(line.type) &&
        [line.dosage, line.kg].every((number) => number === null || Number.isFinite(number)),
    )
  if (field.kind === 'answers')
    return Object.entries(value).every(
      ([key, given]) =>
        key.startsWith(`${field.stage}.`) &&
        Object.values(given).every((answer) => field.values.includes(answer)),
    )
  return typeof value === 'string' && Buffer.byteLength(value) <= field.max
}

/** `failFiles`: names of files whose upload is refused. */
export function createQualityApiFake({ today = '2026-12-24', failFiles = [] } = {}) {
  let nextId = 0
  const requests = []
  const stores = QUALITY_FORMS.map((form) => {
    const fields = fieldsOf(form)
    const add = (status, extra = {}) => {
      const id = String((nextId += 1))
      const record = {
        id,
        number: extra.number ?? form.number.format('AAP', id.padStart(4, '0')),
        version: extra.version ?? 1,
        status,
        legacy: false,
        creator: true,
        level: null,
        waitingOn: '',
        ...extra,
        fields: Object.fromEntries(
          Object.entries(fields).map(([name, field]) => [
            name,
            extra.fields?.[name] ?? blankOf(field.kind),
          ]),
        ),
        consumption: extra.consumption ?? [],
      }
      store.records.push(record)
      return record
    }
    const store = { form, fields, records: [], add }
    for (const [status, extra] of SEEDS[form.key])
      add(status, {
        ...extra,
        fields: structuredClone({ division: 'AAP', ...REQUEST[form.key], ...extra?.fields }),
      })
    return store
  })

  const latest = (store, record) =>
    !store.records.some((other) => other.number === record.number && other.version > record.version)
  const editable = ({ form }, record) => {
    if (record.legacy || record.status === 'APPROVED') return []
    const open = ['DRAFT', 'REJECTED'].includes(record.status)
    return form.sections
      .filter((section) => {
        if (open) return record.creator && section.phase !== 'department'
        if (section.phase === 'request') return false
        return section.level
          ? section.level === record.level
          : record.creator || record.level !== null
      })
      .map((section) => section.key)
  }
  const row = (store, record) => ({
    ...Object.fromEntries(
      Object.entries(record.fields).filter(
        ([name]) => !['lines', 'answers', 'files'].includes(store.fields[name].kind),
      ),
    ),
    id: record.id,
    number: record.number,
    version: record.version,
    latest: latest(store, record),
    status: record.status,
    createdBy: 'Sample Employee 001',
    createdAt: today,
    updatedAt: today,
    waitingOn: record.status === 'INPROCESS' ? record.waitingOn : '',
  })
  const present = (store, record) => ({
    ...record.fields,
    ...row(store, record),
    legacy: record.legacy,
    editable: editable(store, record),
    canSubmit: !record.legacy && record.creator && ['DRAFT', 'REJECTED'].includes(record.status),
    canRevise:
      !record.legacy &&
      record.creator &&
      latest(store, record) &&
      Boolean(store.form.revise?.({ status: record.status, ...record.fields })),
    canConsume: !record.legacy && record.status !== 'APPROVED',
    approval:
      record.status === 'INPROCESS'
        ? {
            instanceId: `9${record.id}`,
            levelNo: record.level ?? 1,
            levelName: 'Sample level',
            waitingOn: ['Sample Employee 003', 'Sample Employee 004'],
          }
        : null,
    consumption: record.consumption,
  })
  const assertOpen = (names, store, keys) => {
    const locked = names.filter(
      (name) =>
        !store.form.sections.some(
          (section) => name in section.fields && keys.includes(section.key),
        ),
    )
    if (locked.length) throw fail(409, 'SECTION_LOCKED', `Read-only: ${locked}`)
  }
  const apply = (store, record, body) => {
    for (const [name, value] of Object.entries(body)) {
      const field = store.fields[name]
      if (field.kind === 'evidence')
        record.fields[name] = Object.fromEntries(
          Object.entries(value).map(([code, { remarks }]) => [
            code,
            { remarks, files: record.fields[name][code]?.files ?? [] },
          ]),
        )
      else if (field.kind === 'lines')
        record.fields[name] = value.map((line) => {
          const old = record.fields[name].find((entry) => entry.item && entry.item === line.item)
          return { ...line, actualKg: old?.actualKg ?? '', comments: old?.comments ?? '' }
        })
      else record.fields[name] = value
    }
    if ('labSamples' in store.fields)
      record.fields.totalSamples =
        (record.fields.labSamples ?? 0) + (record.fields.customerSamples ?? 0)
  }
  const checked = (store, body) => {
    if (!isPlain(body)) throw fail(400, 'VALIDATION_ERROR', 'Body expected')
    const bad = Object.entries(body).filter(([name, value]) => {
      const field = store.fields[name]
      return !field || field.kind === 'files' || field.server || !valid(field, value)
    })
    if (bad.length) throw fail(400, 'VALIDATION_ERROR', `Refused: ${bad.map(([name]) => name)}`)
    return body
  }
  const filesOf = (record, field, code) => {
    if (!code) return record.fields[field]
    record.fields[field][code] ??= { remarks: '', files: [] }
    return record.fields[field][code].files
  }

  function list(store, query) {
    const { q = '', status, waitingOn, from, to, page = 1, pageSize = 25 } = query
    const found = store.records
      .map((record) => row(store, record))
      .filter(
        (item) =>
          (!q || JSON.stringify(item).toLowerCase().includes(q.toLowerCase())) &&
          (!status || item.status === status) &&
          (!waitingOn || item.waitingOn === waitingOn) &&
          (!from || item.createdAt >= from) &&
          (!to || item.createdAt <= to) &&
          store.form.filters.every((name) => !query[name] || item[name] === query[name]),
      )
      .reverse()
    const start = (Number(page) - 1) * Number(pageSize)
    return {
      items: found.slice(start, start + Number(pageSize)),
      page: Number(page),
      pageSize: Number(pageSize),
      total: found.length,
    }
  }

  // `body` is JSON, or for an upload { field, code?, fileName, sizeBytes }.
  function handle(method, path, { query = {}, body } = {}) {
    requests.push({ method, path, body })
    const store = stores.find(({ form }) => `${path}/`.startsWith(`${form.path}/`))
    if (!store) throw fail(404, 'RESOURCE_NOT_FOUND', 'Not found')
    const [id, action, fileId] = path.slice(store.form.path.length + 1).split('/')
    if (method === 'GET' && !id) return list(store, query)
    if (id === 'lookups')
      return Object.fromEntries(LISTS[store.form.key].map((name) => [name, LOOKUPS[name]]))
    if (method === 'POST' && !id) {
      const keys = store.form.sections.filter((section) => section.phase !== 'department')
      assertOpen(
        Object.keys(checked(store, body)),
        store,
        keys.map((section) => section.key),
      )
      const record = store.add('DRAFT', {
        fields: store.form.owner && { [store.form.owner]: 'Sample Employee 001' },
      })
      apply(store, record, body)
      return structuredClone(present(store, record))
    }
    const record = store.records.find((entry) => entry.id === id)
    if (!record) throw fail(404, 'RESOURCE_NOT_FOUND', 'Not found')
    if (method === 'GET' && fileId) return { blob: `content of ${fileId}` }
    if (method !== 'GET') {
      if (record.legacy) throw fail(409, 'LEGACY_READ_ONLY', 'Created in the old application')
      if (method === 'PUT' && !action) {
        assertOpen(Object.keys(checked(store, body)), store, editable(store, record))
        apply(store, record, body)
      } else if (action === 'submit') {
        if (!present(store, record).canSubmit)
          throw fail(409, 'CANNOT_SUBMIT_STATUS', 'Already in approval')
        record.status = 'INPROCESS'
        record.waitingOn = 'APPROVAL'
      } else if (action === 'revisions') {
        if (!present(store, record).canRevise) throw fail(409, 'CANNOT_REVISE', 'No new version')
        const fields = structuredClone(record.fields)
        for (const name of store.form.clearOnRevise) fields[name] = ''
        const { number, version } = record
        return structuredClone(
          present(store, store.add('DRAFT', { number, version: version + 1, fields })),
        )
      } else if (action === 'consumption') {
        if (!present(store, record).canConsume) throw fail(409, 'CONSUMPTION_LOCKED', 'Locked')
        if (store.form.consumption.kind === 'rows') record.consumption = body.rows
        else {
          const used = record.fields.materials.filter((line) => line.item)
          if (String(used.map((line) => line.item)) !== String(body.rows.map((line) => line.item)))
            throw fail(409, 'LINES_CHANGED', 'The material lines have changed')
          used.forEach((line, index) => Object.assign(line, body.rows[index]))
        }
      } else if (method === 'POST' && action === 'files') {
        assertOpen([body.field], store, editable(store, record))
        if (failFiles.includes(body.fileName))
          throw fail(400, 'VALIDATION_ERROR', 'Request validation failed', [
            { field: 'file', message: 'This file type is not allowed' },
          ])
        const file = {
          fileId: `00000000-0000-4000-8000-${String((nextId += 1)).padStart(12, '0')}`,
          fileName: body.fileName,
          sizeBytes: body.sizeBytes,
        }
        filesOf(record, body.field, body.code).push(file)
        return file
      } else if (method === 'DELETE' && action === 'files') {
        for (const value of Object.values(record.fields))
          for (const files of Array.isArray(value)
            ? [value]
            : isPlain(value)
              ? Object.values(value).map((entry) => entry.files ?? [])
              : []) {
            const index = files.findIndex((file) => file.fileId === fileId)
            if (index >= 0) files.splice(index, 1)
          }
        return { fileId }
      } else throw fail(404, 'RESOURCE_NOT_FOUND', 'Not found')
    }
    return structuredClone(present(store, record))
  }

  const call = (method) => async (path, body, options) => {
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      const file = body.get('file')
      return {
        data: handle(method, path, {
          body: {
            field: body.get('field'),
            ...(body.has('code') && { code: body.get('code') }),
            fileName: file.name,
            sizeBytes: file.size,
          },
        }),
      }
    }
    return { data: handle(method, path, { body, query: options?.params }) }
  }
  return {
    handle,
    requests,
    // The part of the API client that the service uses.
    client: {
      get: (path, options) => call('GET')(path, undefined, options),
      delete: (path) => call('DELETE')(path),
      post: call('POST'),
      put: call('PUT'),
    },
  }
}
