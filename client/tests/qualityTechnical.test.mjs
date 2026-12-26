// Quality & Technical: definitions, validation, section access, files, checklists, the service
// against an in-memory API and the dashboard figures.
import assert from 'node:assert/strict'
import test from 'node:test'
import { appRoutes, isFeatureEnabled } from '../src/config/appNavigation.js'
import { registry } from '../src/config/registry/index.js'
import {
  TOOL_TRIAL,
  addLine,
  canRemoveLine,
  costLabel,
  lineErrors,
  removeLine,
  trialCost,
} from '../src/features/quality-technical/new-tool-trial/toolTrialModel.js'
import { TRIAL } from '../src/features/quality-technical/trial-request/trialModel.js'
import { VALIDATION } from '../src/features/quality-technical/validation-request/validationModel.js'
import {
  checklistProgress,
  questionsOf,
} from '../src/features/quality-technical/validation-request/checklists.js'
import {
  blankForm,
  consumptionTable,
  defineForm,
  describe,
  fieldFailure,
  formBody,
  liveErrors,
  lookupOptions,
  readRecord,
  requestSections,
  serverFields,
  validateSections,
} from '../src/features/quality-technical/shared/qtSpec.js'
import {
  editableKeys,
  sectionNote,
  waitingOptions,
} from '../src/features/quality-technical/shared/qtAccess.js'
import { acceptFiles, fileChanges } from '../src/features/quality-technical/shared/qtFiles.js'
import {
  consumptionRows,
  hasProblem,
  rowErrors,
} from '../src/features/quality-technical/shared/consumption.js'
import { permissionOf } from '../src/features/quality-technical/shared/qtConfig.js'
import { QT_FORMS } from '../src/features/quality-technical/shared/qtForms.js'
import { createQualityService } from '../src/features/quality-technical/shared/qtService.js'
import {
  inProcess,
  loadFigures,
} from '../src/features/quality-technical/dashboard/dashboardModel.js'
import { createQualityApiFake } from './helpers/qualityApiFake.mjs'

const RIGHTS = { canCreate: true, canUpdate: true }
const setup = (spec, options) => {
  const api = createQualityApiFake(options)
  return { api, service: createQualityService({ spec, client: api.client }) }
}
const first = async (service, filters) =>
  service.getById((await service.list({ limit: 1, ...filters })).items[0].id)
const conflict = (error) => error.status === 409
const upload = (fileName) => ({ fileName, sizeBytes: 3, file: new Blob(['abc']) })

test('visibility: behind the switch, and every page needs a permission of its form', () => {
  const entries = registry.entries.filter((entry) => entry.id.startsWith('qt-'))
  assert.equal(entries.length, 13)
  for (const { enabledBy } of entries) {
    assert.equal(isFeatureEnabled(enabledBy, { DEV: true }), true)
    assert.equal(isFeatureEnabled(enabledBy, { DEV: false }), false)
    assert.equal(isFeatureEnabled(enabledBy, { DEV: true, [enabledBy.env]: 'false' }), false)
  }
  const routes = appRoutes.filter((route) => route.id.startsWith('qt-'))
  assert.ok(routes.every((route) => !route.implemented))
  for (const spec of QT_FORMS)
    for (const route of routes.filter(({ path }) => `${path}/`.startsWith(`${spec.path}/`)))
      assert.equal(route.permission, permissionOf(spec, 'VIEW'), route.id)
})

test('a definition with a misplaced or missing field is refused', () => {
  const spec = (names) => ({
    key: 'x',
    fields: { a: { kind: 'text', label: 'A' } },
    steps: [{ title: 'S', sections: [{ key: 's', rows: [{ cols: 1, names }] }] }],
  })
  assert.ok(defineForm(spec(['a'])))
  for (const names of [[], ['a', 'a'], ['a', 'b']]) assert.throws(() => defineForm(spec(names)))
})

test('required fields, numbers and lengths are validated per section', () => {
  const errors = validateSections(TRIAL, blankForm(TRIAL), requestSections(TRIAL))
  assert.deepEqual(Object.keys(errors).sort(), [
    'customerName',
    'customerSamples',
    'division',
    'labSamples',
    'priority',
    'productCode',
    'productType',
    'technician',
  ])
  const form = {
    ...blankForm(TRIAL),
    samplesProduced: '1.5',
    rmUsed: 'x',
    customerName: 'y'.repeat(101),
    specMaterial: 'ش'.repeat(51),
    changes: ['OTHER'],
  }
  const found = validateSections(TRIAL, form, TRIAL.sections)
  for (const name of ['samplesProduced', 'rmUsed', 'customerName', 'specMaterial', 'changeComment'])
    assert.ok(found[name], name)
})

test('live validation: wrong values at once, empty required fields after leaving them', () => {
  const sections = requestSections(TRIAL)
  const live = (changes, { attempted = [], left = [] } = {}, spec = TRIAL, of = sections) =>
    liveErrors(spec, { ...blankForm(spec), ...changes }, of, { attempted, left })
  assert.deepEqual(live({}), {})
  assert.deepEqual(live({}, { left: ['customerName'] }), {
    customerName: 'Complete customer name.',
  })
  // Gone as soon as it is solved.
  assert.deepEqual(live({ customerName: 'A' }, { left: ['customerName'] }), {})
  assert.equal(Object.keys(live({}, { attempted: ['product'] })).length, 8)

  // Three decimals are stored; "12." is still being typed until the field is left.
  assert.deepEqual(live({ cost: '1.234' }), {})
  assert.ok(live({ cost: '1.2345' }).cost)
  assert.ok(live({ cost: '1000000000' }).cost)
  assert.equal(live({ cost: '12.' }).cost, undefined)
  assert.ok(live({ cost: '12.' }, { left: ['cost'] }).cost)
  // 100 bytes: 51 Arabic letters are too long.
  assert.ok(live({ customerName: 'ش'.repeat(51) }).customerName)

  const dates = { originatorDate: '2026-02-02', managerDate: '2026-02-01' }
  assert.deepEqual(live(dates), {})
  assert.match(live(dates, { left: ['managerDate'] }).managerDate, /originator date/)
  assert.ok(live({ originatorDate: '0202-01-01' }, { left: ['originatorDate'] }).originatorDate)
  const future = { trialDate: '2999-01-01' }
  assert.ok(validateSections(TRIAL, { ...blankForm(TRIAL), ...future }, TRIAL.sections).trialDate)
  assert.ok(TOOL_TRIAL.check({ ...blankForm(TOOL_TRIAL), ...future }).trialDate)

  // A rule across two fields waits for the second one.
  const tool = requestSections(TOOL_TRIAL)
  const reason = (left) => live({}, { left }, TOOL_TRIAL, tool).trialReason
  assert.equal(reason(['trialReason']), undefined)
  assert.ok(reason(['trialReason', 'otherReason']))
  assert.ok(
    live({ evidence: { VISUAL: { remarks: 'ش'.repeat(251), files: [] } } }, {}, TOOL_TRIAL, tool)
      .evidence,
  )
  // Sections the user may not edit are never marked.
  assert.deepEqual(live({ rmUsed: 'x' }), {})
})

test('a problem named by the server lands on its field, other refusals keep their message', () => {
  const failure = (code, field) =>
    fieldFailure({ code, details: [{ field, message: 'm' }] }).details
  assert.deepEqual(failure('VALIDATION_ERROR', 'materials.0.kg'), [
    { field: 'materials', message: 'm' },
  ])
  assert.deepEqual(failure('SECTION_LOCKED', 'machine'), [])
  assert.equal(serverFields(TOOL_TRIAL).materials.step, 2)
})

test('tool trial: samples, cost and reason rules', () => {
  const form = {
    ...blankForm(TOOL_TRIAL),
    labSamples: '10',
    customerSamples: '40',
    productCode: 'P',
    standardWeight: '34',
  }
  const products = [{ value: 'P', price: 0.62 }]
  const good = { ...form, productType: 'Finished Good' }
  assert.equal(TOOL_TRIAL.derive(good, { products }).totalSamples, '50')
  assert.equal(trialCost(good, products), '31.00')
  const raw = { ...form, productType: 'Raw Material' }
  assert.equal(trialCost(raw, products), '1.70')
  assert.equal(costLabel(raw), 'Total weight (KG)')
  assert.equal(trialCost(form, products), '')
  assert.ok(TOOL_TRIAL.check(form).trialReason)
  assert.equal(TOOL_TRIAL.check({ ...form, otherReason: 'Audit' }).trialReason, undefined)
  assert.ok(TOOL_TRIAL.check({ ...form, labSamples: '0', customerSamples: '0' }).labSamples)
  const lookups = { products: [{ value: 'P', weight: 0.0123 * 1000 + 0.00001 }] }
  assert.equal(TOOL_TRIAL.react('productCode', 'P', form, lookups).standardWeight, '12.3')
  assert.equal(TOOL_TRIAL.submitCheck(form).name, 'materials')
  const materials = [{ type: 'RM', item: 'RM1' }]
  assert.equal(TOOL_TRIAL.submitCheck({ ...form, materials }), null)
})

test('tool trial: the first material line of each type stays', () => {
  const lines = addLine(blankForm(TOOL_TRIAL).materials, 'RM')
  assert.deepEqual(
    lines.map((line) => line.type),
    ['RM', 'RM', 'MB', 'Additive', 'Recycle', 'IL'],
  )
  assert.equal(canRemoveLine(lines, 0), false)
  assert.equal(removeLine(lines, 0), lines)
  assert.equal(removeLine(lines, 1).length, 5)
  const [noItem, tooMuch] = lineErrors([
    { item: '', dosage: '', kg: '5' },
    { item: 'A', dosage: '101', kg: '' },
  ])
  assert.ok(noItem.item && !noItem.kg && tooMuch.dosage && !tooMuch.item)
})

test('a body holds the answers of the given sections only, never files or server fields', () => {
  const item = { remarks: 'r', files: [{ fileId: '1', fileName: 'a.pdf', sizeBytes: 1 }] }
  const form = {
    ...blankForm(TOOL_TRIAL),
    tests: ['VISUAL'],
    evidence: { VISUAL: item, DROP_TEST: item },
  }
  // Remarks of a test that is no longer required are not sent.
  assert.deepEqual(formBody(TOOL_TRIAL, form, ['reason']).evidence, { VISUAL: { remarks: 'r' } })
  assert.deepEqual(Object.keys(formBody(TOOL_TRIAL, form, ['technical'])).sort(), [
    'passRedo',
    'technicalComments',
  ])
  const all = formBody(TOOL_TRIAL, form)
  for (const name of ['attachments', 'qualityImages', 'trialOwner', 'totalSamples'])
    assert.ok(!(name in all), name)
})

test('section access: the rule for a new record, the server for a saved one', () => {
  assert.deepEqual(editableKeys(TOOL_TRIAL, null, RIGHTS), [
    'product',
    'samples',
    'reason',
    'materials',
  ])
  assert.deepEqual(editableKeys(TRIAL, null, RIGHTS), ['product', 'changes'])
  assert.equal(editableKeys(VALIDATION, null, RIGHTS).length, VALIDATION.sections.length)
  assert.deepEqual(editableKeys(TRIAL, null, { canUpdate: true }), [])
  const record = { status: 'INPROCESS', editable: ['planning'] }
  assert.deepEqual(editableKeys(TRIAL, record, RIGHTS), ['planning'])
  assert.deepEqual(editableKeys(TRIAL, record, { canCreate: true }), [])
  for (const status of ['DRAFT', 'INPROCESS', 'APPROVED', 'REJECTED'])
    for (const section of TRIAL.sections)
      assert.equal(!sectionNote(section, { status }, ['planning']), section.key === 'planning')
  assert.deepEqual(
    [TOOL_TRIAL, TRIAL, VALIDATION].map((spec) => waitingOptions(spec).map((item) => item.value)),
    [
      ['PLANNING', 'PRODUCTION', 'QUALITY', 'TECHNICAL', 'APPROVAL'],
      ['QUALITY', 'PLANNING', 'PRODUCTION', 'TECHNICAL', 'APPROVAL'],
      ['RESULTS', 'APPROVAL'],
    ],
  )
})

test('checklists keep the CI3 question counts and answers per equipment', () => {
  const counts = (stage) => ['Mold', 'Machine', 'Robot'].map((e) => questionsOf(stage, e).length)
  assert.deepEqual(
    [counts('IQ'), counts('OQ'), counts('PQ')],
    [
      [24, 41, 30],
      [12, 10, 1],
      [9, 4, 5],
    ],
  )
  const answers = { 'IQ.Mold': { 0: 'Y', 1: 'N/A', 2: 'bad' } }
  assert.deepEqual(checklistProgress(answers, 'IQ', 'Mold'), { done: 2, total: 24 })
  assert.equal(checklistProgress(answers, 'IQ', 'Robot').done, 0)
})

test('lookup options follow the business unit and type, and are built once', () => {
  const items = [
    { value: 'A', label: 'A', unit: 'AAP', type: 'RM', description: 'One' },
    { value: 'B', label: 'B', unit: 'PKG', type: 'RM' },
    { value: 'C', label: 'C', type: 'MB' },
  ]
  const lookups = { items }
  const codes = (filter) => lookupOptions(lookups, 'items', filter).map((item) => item.code)
  assert.deepEqual(codes({ unit: 'AAP' }), ['A', 'C'])
  assert.deepEqual(codes({ unit: 'PKG', type: 'RM' }), ['B'])
  assert.deepEqual(codes({}), ['A', 'B', 'C'])
  assert.equal(
    lookupOptions(lookups, 'items', { unit: 'AAP' }),
    lookupOptions(lookups, 'items', { unit: 'AAP' }),
  )
  assert.deepEqual(lookupOptions(lookups, 'missing'), [])
})

test('every form: a new and a saved record are accepted by the API and read back unchanged', async () => {
  for (const spec of QT_FORMS) {
    const { service } = setup(spec)
    const lookups = await service.getLookups()
    const keys = editableKeys(spec, null, RIGHTS)
    const draft = await first(service, { status: 'DRAFT' })
    const created = await service.save('', draft.form, keys)
    assert.equal(created.status, 'DRAFT')
    assert.deepEqual(formBody(spec, created.form, keys), formBody(spec, draft.form, keys))
    const { items } = await service.list({ limit: 50 })
    for (const { id } of items) {
      const record = await service.getById(id)
      assert.ok(record.number)
      assert.ok(describe(spec, record.form, lookups).length)
      const open = editableKeys(spec, record, RIGHTS)
      if (open.length)
        assert.deepEqual((await service.save(id, record.form, open)).form, record.form)
    }
  }
  assert.throws(() => readRecord(TRIAL, { id: '1', number: 'X', status: 'odd' }))
})

test('a locked section, an old record and a second submission are refused', async () => {
  const { service } = setup(TOOL_TRIAL)
  const planning = await first(service, { waitingOn: 'PLANNING' })
  assert.deepEqual(planning.editable, ['planning'])
  assert.deepEqual(planning.approval.waitingOn, ['Sample Employee 003', 'Sample Employee 004'])
  await assert.rejects(service.save(planning.id, planning.form, ['production']), conflict)
  const { items } = await service.list({ status: 'APPROVED' })
  const old = await service.getById(items[0].id)
  assert.deepEqual([old.legacy, old.editable, old.number], [true, [], `#${old.id}`])
  await assert.rejects(service.save(old.id, old.form, ['product']), conflict)
  const draft = await first(service, { status: 'DRAFT' })
  assert.equal((await service.submit(draft.id)).status, 'INPROCESS')
  await assert.rejects(service.submit(draft.id), conflict)
})

test('files: types and size are checked before the upload', () => {
  const large = { ...upload('b.pdf'), sizeBytes: 11 * 1024 * 1024 }
  assert.deepEqual(acceptFiles([upload('a.PDF')]).problem, '')
  assert.equal(acceptFiles([upload('a.exe')]).kept.length, 0)
  assert.match(acceptFiles([large, upload('c.txt')]).problem, /10 MB/)
  assert.ok(acceptFiles([upload('a.pdf')], true).problem)
  assert.match(acceptFiles([{ ...upload('a.pdf'), sizeBytes: 0 }]).problem, /empty/)
  assert.ok(acceptFiles([upload('pdf')]).problem)
  assert.ok(acceptFiles([upload(`${'ش'.repeat(100)}.pdf`)]).problem)
  const many = acceptFiles(Array.from({ length: 21 }, (_, i) => upload(`${i}.pdf`)))
  assert.deepEqual([many.kept.length, /20 files/.test(many.problem)], [20, true])
  // A saved file is never refused.
  assert.equal(acceptFiles([{ fileId: '1', fileName: 'old.tif' }]).kept.length, 1)
})

test('files: new ones are uploaded, removed ones deleted, only in open sections', async () => {
  const { api, service } = setup(TOOL_TRIAL)
  const { id, form } = await first(service, { status: 'DRAFT' })
  const keys = editableKeys(TOOL_TRIAL, null, RIGHTS)
  const next = {
    ...form,
    attachments: [upload('a.pdf'), upload('b.pdf')],
    evidence: { VISUAL: { remarks: '', files: [upload('photo.png')] } },
    qualityImages: [upload('locked.png')],
  }
  const { record, failed } = await service.syncFiles(id, form, next, keys)
  assert.deepEqual(failed, [])
  assert.deepEqual(
    record.form.attachments.map((file) => file.fileName),
    ['a.pdf', 'b.pdf'],
  )
  assert.equal(record.form.evidence.VISUAL.files[0].fileName, 'photo.png')
  assert.deepEqual(record.form.qualityImages, [])

  const fewer = { ...record.form, attachments: record.form.attachments.slice(1), tests: [] }
  const after = await service.syncFiles(id, record.form, fewer, keys)
  assert.equal(after.record.form.attachments.length, 1)
  // The files of a test that is no longer required go too.
  assert.equal(after.record.form.evidence.VISUAL.files.length, 0)
  const count = api.requests.length
  assert.equal(
    (await service.syncFiles(id, after.record.form, after.record.form, keys)).record,
    null,
  )
  assert.equal(api.requests.length, count)
})

test('files: one that fails is named and stays in the form, so the next save tries it again', async () => {
  const { service } = setup(TOOL_TRIAL, { failFiles: ['bad.pdf'] })
  const { id, form } = await first(service, { status: 'DRAFT' })
  const keys = ['samples']
  const next = { ...form, attachments: [upload('good.pdf'), upload('bad.pdf')] }
  const result = await service.syncFiles(id, form, next, keys)
  assert.deepEqual(result.failed, ['bad.pdf: This file type is not allowed'])
  assert.equal(result.record.form.attachments.length, 1)
  const { added, removed } = fileChanges(TOOL_TRIAL, result.record.form, result.form, keys)
  assert.deepEqual([added.map((item) => item.file.fileName), removed], [['bad.pdf'], []])
})

test('redo trial and new validation version keep the number and follow the latest version', async () => {
  const { service } = setup(TOOL_TRIAL)
  const source = await first(service, { passRedo: 'redo' })
  assert.equal(source.canRevise, true)
  const copy = await service.revise(source.id)
  assert.deepEqual(
    [copy.number, copy.version, copy.status, copy.latest, copy.form.passRedo],
    [source.number, 2, 'DRAFT', true, ''],
  )
  assert.equal((await service.getById(source.id)).latest, false)
  await assert.rejects(service.revise(source.id), conflict)
  assert.equal((await first(service, { passRedo: 'pass' })).canRevise, false)

  const validations = setup(VALIDATION).service
  const rejected = await first(validations, { status: 'REJECTED' })
  assert.equal((await validations.revise(rejected.id)).version, 2)
  assert.equal(TRIAL.revise, undefined)
})

test('consumption: actual quantities survive a later save of the form', async () => {
  const { service } = setup(TOOL_TRIAL)
  const record = await first(service, { status: 'DRAFT' })
  const rows = consumptionRows(record, true).map(({ item }) => ({
    item,
    actualKg: '7.5',
    comments: 'c',
  }))
  await service.saveConsumption(record.id, rows)
  const saved = await service.save(record.id, record.form, record.editable)
  assert.equal(saved.form.materials[0].actualKg, '7.5')
  assert.equal(consumptionTable(saved).rows.length, rows.length)
  await assert.rejects(service.saveConsumption(record.id, rows.slice(1)), conflict)

  const row = { code: 'RM', description: '', quantity: '4', remarks: '' }
  for (const spec of [TRIAL, VALIDATION]) {
    const other = setup(spec).service
    const open = await first(other, { status: 'INPROCESS' })
    assert.deepEqual((await other.saveConsumption(open.id, [row])).consumption, [row])
  }
  assert.ok(rowErrors({ ...row, code: '' }, false).missing.code)
  assert.ok(rowErrors({ ...row, quantity: '' }, false).missing.quantity)
  assert.ok(rowErrors({ ...row, code: 'x'.repeat(200) }, false).wrong.code)
  assert.ok(hasProblem({ actualKg: '1.2345', comments: '' }, true))
  assert.equal(hasProblem(row, false), false)
})

test('dashboard figures agree with each other and leave out forms the user cannot view', async () => {
  const { client } = createQualityApiFake()
  const asked = new Set()
  const count = async (spec, filters) => {
    asked.add(spec.key)
    const service = createQualityService({ spec, client })
    return (await service.list({ limit: 1, ...filters })).pagination.total
  }
  const sum = (items) => items.reduce((total, item) => total + item.count, 0)
  const figures = await loadFigures(count)
  assert.equal(inProcess(figures), 5)
  assert.equal(sum(figures.waiting), 5)
  assert.equal(sum(figures.equipment), 4)
  assert.equal(sum(figures.trials), 2)
  asked.clear()
  const one = await loadFigures(count, [TRIAL])
  assert.deepEqual([...asked], [TRIAL.key])
  assert.equal(inProcess(one), 2)
  assert.deepEqual([one.reasons, one.results, one.equipment], [null, null, null])
})
