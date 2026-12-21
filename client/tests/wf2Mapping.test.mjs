// Workflow Manager V2 — M2 form data mapping: editor helpers, publication actions, contract
// readers and service requests. Mocked transport only.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApiClient } from '../src/services/api/apiClient.js'
import { createCsrfStore } from '../src/services/api/csrfStore.js'
import { readMappingDetail, readPreview, readSourceDetail } from '../src/features/workflow-manager-v2/wf2Contract.js'
import { createWf2Service } from '../src/features/workflow-manager-v2/wf2Service.js'
import {
  emptyConfig,
  findingsByStep,
  localName,
  publicationActions,
  removeLookup,
  setMainObject,
  stepOf,
  toggleField,
  updateField,
} from '../src/features/workflow-manager-v2/wf2MappingModel.js'
import { SESSION_TOKEN, recordingFetch, success } from './helpers/http.mjs'

const config = () => ({
  ...emptyConfig(),
  mode: 'ADVANCED',
  main: { object: 'XXZPI_PER_REQUISITIONS_ALL', key: ['REQUISITION_ID'], keyAttested: true },
  lookups: [
    { id: 'requester', label: 'Requester', parent: 'main', object: 'XX_DIGI_EMP_MASTER', join: [{ parentColumn: 'REQUESTED_BY', column: 'EMPLOYEE_NUMBER' }], required: true },
    { id: 'supervisor', label: 'Supervisor', parent: 'requester', object: 'XX_DIGI_EMP_MASTER', join: [{ parentColumn: 'SUPERVISOR_ID', column: 'PERSON_ID' }], required: false },
  ],
  fields: [
    { key: 'requesterNumber', label: 'Requester', source: 'main', column: 'REQUESTED_BY', type: 'NUMBER', role: 'REQUESTER' },
    { key: 'division', label: 'Division', source: 'requester', column: 'DIVISION', type: 'STRING', role: 'DIVISION' },
    { key: 'supervisorName', label: 'Supervisor', source: 'supervisor', column: 'FULL_NAME', type: 'STRING', role: null },
  ],
  status: { column: 'REQUISITION_STATUS', values: { ...emptyConfig().status.values, APPROVED: 'Approved' } },
  scope: { type: 'FIELD', field: 'division' },
})

test('local names are camelCase, unique and never "main"', () => {
  assert.equal(localName('Requester employee'), 'requesterEmployee')
  assert.equal(localName('Requester', ['requester']), 'requester2')
  assert.equal(localName('Main'), 'main2')
  assert.equal(localName('2nd level'), 'x2ndLevel')
  assert.match(localName('ابحث'), /^[a-z]/)
})

test('removing a related record removes linked records, their fields and a lost scope', () => {
  const next = removeLookup(config(), 'requester')
  assert.deepEqual(next.lookups, [])
  assert.deepEqual(next.fields.map((f) => f.key), ['requesterNumber'])
  assert.deepEqual(next.scope, { type: 'NONE' })
})

test('choosing another business record resets key, record fields and status column', () => {
  const next = setMainObject(config(), 'OTHER_TABLE')
  assert.deepEqual(next.main, { object: 'OTHER_TABLE', key: [], keyAttested: false })
  assert.equal(next.status.column, '')
  assert.ok(next.fields.every((f) => f.source !== 'main'))
  assert.equal(setMainObject(config(), config().main.object).main.key.length, 1, 'same object: unchanged')
})

test('fields toggle with business defaults and a role belongs to one field', () => {
  const column = { name: 'DEPT_NAME', label: 'Department name', type: 'STRING' }
  let next = toggleField(config(), 'main', column)
  const added = next.fields.at(-1)
  assert.deepEqual(added, { key: 'departmentName', label: 'Department name', source: 'main', column: 'DEPT_NAME', type: 'STRING', role: null })
  next = updateField(next, 'departmentName', { role: 'DIVISION' })
  assert.equal(next.fields.find((f) => f.key === 'division').role, null)
  next = toggleField(next, 'requester', { name: 'DIVISION', label: 'Division', type: 'STRING' })
  assert.ok(!next.fields.some((f) => f.key === 'division'))
})

test('findings are grouped by the editor step that fixes them', () => {
  assert.equal(stepOf('main.key'), 'record')
  assert.equal(stepOf('lookups[1].join[0]'), 'related')
  assert.equal(stepOf('scope.field'), 'status')
  const counts = findingsByStep([
    { severity: 'ERROR', path: 'fields', code: 'X', message: '' },
    { severity: 'WARNING', path: 'fields[0]', code: 'Y', message: '' },
  ])
  assert.deepEqual(counts.fields, { errors: 1, warnings: 1 })
})

test('publication actions follow lifecycle, permissions and reviewer independence', () => {
  const keys = { SUBMIT: 'S', APPROVE: 'A', REJECT: 'R', RELEASE: 'P', CLOSE: 'C' }
  const all = () => true
  const actionsOf = (version, userId, can = all) =>
    publicationActions(version, { can, userId, keys }).map((a) => a.action)
  assert.deepEqual(actionsOf({ lifecycleState: 'DRAFT', createdBy: '1' }, '1'), ['submit'])
  const review = { lifecycleState: 'REVIEW', createdBy: '1', submittedBy: '1' }
  assert.deepEqual(actionsOf(review, '1'), ['withdraw'], 'the maker cannot review')
  assert.deepEqual(actionsOf(review, '2'), ['approve', 'request-changes'])
  assert.deepEqual(actionsOf(review, '2', (p) => p !== 'R'), ['approve'])
  assert.deepEqual(actionsOf({ lifecycleState: 'APPROVED' }, '1'), ['publish'])
  assert.deepEqual(actionsOf({ lifecycleState: 'RETIRED' }, '1'), [])
})

const detail = (overrides = {}) => ({
  mappingId: '5',
  formId: '7',
  versionNo: 1,
  lifecycleState: 'DRAFT',
  configSha256: 'a'.repeat(64),
  submittedAt: null,
  submittedBy: null,
  submittedByName: null,
  publishedAt: null,
  publishedByName: null,
  createdBy: '1',
  createdByName: 'Ava',
  updatedAt: '2026-11-25T08:00:00.000Z',
  updatedByName: 'Ava',
  rowVersion: 1,
  config: config(),
  findings: [{ severity: 'WARNING', path: 'main.key', code: 'KEY_ATTESTED', message: 'Not enforced.' }],
  ...overrides,
})

test('mapping contract readers validate shapes', () => {
  const value = readMappingDetail(detail())
  assert.equal(value.findings[0].code, 'KEY_ATTESTED')
  assert.throws(() => readMappingDetail(detail({ lifecycleState: 'LIVE' })))
  assert.throws(() => readMappingDetail(detail({ findings: [{ severity: 'INFO', path: '', code: '', message: '' }] })))
  const source = readSourceDetail({ objectName: 'T', objectType: 'TABLE', valid: true, columns: [{ name: 'A', dataType: 'BLOB', type: null, label: 'A', nullable: true }], uniqueKeys: [] })
  assert.equal(source.columns[0].type, null)
  const preview = readPreview({ found: true, key: { REQUISITION_ID: '1' }, status: { stored: 'Draft', outcome: 'DRAFT' }, values: { a: 1 }, lines: {}, truncated: {}, issues: [], findings: [] })
  assert.equal(preview.values.a, 1)
})

test('mapping service requests use the V2 routes, CSRF and validated names', async () => {
  const { fetchImpl, calls } = recordingFetch(() => success(detail()))
  const csrfStore = createCsrfStore()
  csrfStore.setSessionToken(SESSION_TOKEN)
  const service = createWf2Service({ client: createApiClient({ baseUrl: '/api/v1', fetchImpl, csrfStore, onUnauthorized: () => {} }) })

  await service.updateMapping('7', '5', config(), 1)
  assert.equal(calls[0].init.method, 'PUT')
  assert.match(calls[0].url, /\/workflow-v2\/forms\/7\/mappings\/5$/)
  assert.equal(calls[0].init.headers.get('X-CSRF-Token'), SESSION_TOKEN)

  await service.mappingAction('7', '5', 'request-changes', { rowVersion: 2, comment: 'Add the division.' })
  assert.match(calls[1].url, /\/mappings\/5\/request-changes$/)
  assert.deepEqual(JSON.parse(calls[1].init.body), { rowVersion: 2, comment: 'Add the division.' })

  await assert.rejects(() => service.mappingAction('7', '5', 'delete-everything', { rowVersion: 1 }))
  await assert.rejects(() => service.describeSourceObject('users; drop'), (error) => error.code === 'INVALID_ID')
  assert.equal(calls.length, 2)
})

test('data mapping: tables and views are matched to the form and columns searched', async () => {
  const { formKeywords, rankObjects, filterColumns } = await import('../src/features/workflow-manager-v2/wf2MappingModel.js')
  const keywords = formKeywords({ formCode: 'REQUISITIONS', formName: 'Personal Requisitions Form' })
  assert.deepEqual(keywords, ['REQUISITION', 'PERSONAL'])
  assert.deepEqual(formKeywords({ formCode: 'EXAMPLE_FORM', formName: 'Example form' }), [
    'EXAMPLE',
  ])
  assert.deepEqual(formKeywords(null), [])

  const ranked = rankObjects(
    [
      { objectName: 'XXZP_EMPLOYEES', objectType: 'TABLE', comments: null },
      { objectName: 'XXZPI_PER_REQUISITIONS_ALL', objectType: 'TABLE', comments: 'Personnel requisitions' },
      { objectName: 'XXZP_REQ_V', objectType: 'VIEW', comments: 'Requisition lines' },
    ],
    keywords,
  )
  assert.deepEqual(ranked.map((o) => o.objectName), ['XXZPI_PER_REQUISITIONS_ALL', 'XXZP_REQ_V', 'XXZP_EMPLOYEES'])
  assert.deepEqual(ranked[0].match.matched, ['REQUISITION'])
  assert.equal(ranked[2].match.score, 0)

  const columns = [
    { name: 'REQUESTED_BY', label: 'Requested by', type: 'NUMBER' },
    { name: 'CREATION_DATE', label: 'Creation date', type: 'DATE' },
  ]
  assert.deepEqual(filterColumns(columns, 'request').map((c) => c.name), ['REQUESTED_BY'])
  assert.deepEqual(filterColumns(columns, 'date').map((c) => c.name), ['CREATION_DATE'])
  assert.equal(filterColumns(columns, '').length, 2)
})

test('data mapping: the live checklist updates as the mapping is edited', async () => {
  const { liveChecks, changedSinceSave, emptyConfig } = await import('../src/features/workflow-manager-v2/wf2MappingModel.js')
  const blank = emptyConfig()
  const open = (config, details) => liveChecks(config, details).filter((c) => !c.ok).map((c) => c.id)
  assert.deepEqual(open(blank), ['object', 'key', 'key-confirmed', 'fields', 'requester', 'names', 'status', 'outcomes'])

  const details = new Map([['REQ', { status: 'ready', data: { uniqueKeys: [{ name: 'PK', columns: ['ID'] }] } }]])
  const done = {
    ...blank,
    main: { object: 'REQ', key: ['ID'], keyAttested: false },
    fields: [{ key: 'r', label: 'Requester', source: 'main', column: 'BY', type: 'NUMBER', role: 'REQUESTER' }],
    status: { column: 'STATUS', values: { IN_PROCESS: 'P', APPROVED: 'A', REJECTED: 'R' } },
  }
  assert.deepEqual(open(done, details), [])
  // A key the database does not enforce needs the owner's confirmation.
  assert.deepEqual(open({ ...done, main: { ...done.main, key: ['OTHER'] } }, details), ['key-confirmed'])
  assert.deepEqual(open({ ...done, main: { ...done.main, key: ['OTHER'], keyAttested: true } }, details), [])
  // Related records appear in the checklist only when they exist.
  const withLookup = { ...done, lookups: [{ id: 'emp', label: 'Employee', object: '', join: [{ parentColumn: '', column: '' }] }] }
  assert.deepEqual(open(withLookup, details), ['lookup-emp'])

  assert.equal(changedSinceSave('main.key', done, { ...done, main: { ...done.main, key: ['X'] } }), true)
  assert.equal(changedSinceSave('fields[0].label', done, done), false)
  assert.equal(changedSinceSave('lookups[0].object', withLookup, { ...withLookup, lookups: [{ ...withLookup.lookups[0], object: 'EMP' }] }), true)
})

test('data mapping: database notes are explained in plain words, named and shown once', async () => {
  const { explainNotes } = await import('../src/features/workflow-manager-v2/wf2MappingModel.js')
  const config = { lookups: [{ label: 'Requester', object: 'XX_DIGI_EMP_MASTER' }, { label: 'Supervisor', object: 'XX_DIGI_EMP_MASTER' }], lines: [] }
  const note = (path, code, message = '') => ({ severity: 'WARNING', path, code, message })
  const notes = explainNotes(
    [
      note('main.key', 'KEY_ATTESTED'),
      note('lookups[0].join', 'LOOKUP_NOT_ENFORCED_UNIQUE', 'XX_DIGI_EMP_MASTER does not enforce one row per EMPLOYEE_NUMBER; …'),
      note('lookups[1].join', 'LOOKUP_NOT_ENFORCED_UNIQUE', 'XX_DIGI_EMP_MASTER does not enforce one row per EMPLOYEE_ID; …'),
      note('lookups[1].join', 'LOOKUP_NOT_ENFORCED_UNIQUE', 'XX_DIGI_EMP_MASTER does not enforce one row per EMPLOYEE_ID; …'),
      note('lookups[0].join[0]', 'JOIN_CONVERTS'),
    ],
    config,
  )
  assert.equal(notes.length, 4, 'the repeated note is shown once')
  assert.match(notes[0].text, /^You confirmed the record key yourself/)
  assert.match(notes[1].text, /^“Requester”: the table does not guarantee one row per EMPLOYEE_NUMBER/)
  assert.match(notes[2].text, /^“Supervisor”: .* EMPLOYEE_ID/)
  assert.match(notes[3].text, /leading zeros/)
  assert.deepEqual(notes.map((n) => n.step), ['record', 'related', 'related', 'related'])
})

test('data mapping: Publish mapping calls the direct publish route', async () => {
  const { createApiClient } = await import('../src/services/api/apiClient.js')
  const { createCsrfStore } = await import('../src/services/api/csrfStore.js')
  const { createWf2Service } = await import('../src/features/workflow-manager-v2/wf2Service.js')
  const calls = []
  const csrfStore = createCsrfStore()
  csrfStore.setSessionToken('t'.repeat(43))
  const client = createApiClient({
    baseUrl: '/api/v1',
    csrfStore,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(init.body) })
      return new Response(JSON.stringify({ success: true, data: null }), { status: 500, headers: { 'content-type': 'application/json' } })
    },
  })
  await assert.rejects(createWf2Service({ client }).publishMapping('35', '36', 6))
  assert.match(calls[0].url, /\/workflow-v2\/forms\/35\/mappings\/36\/publish-now$/)
  assert.deepEqual(calls[0].body, { rowVersion: 6, comment: null })
})
