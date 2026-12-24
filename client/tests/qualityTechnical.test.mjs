// Quality & Technical, phase 1: definitions, validation, section access, checklists and the
// in-memory demo backend.
import assert from 'node:assert/strict'
import test from 'node:test'
import { isFeatureEnabled, appRoutes } from '../src/config/appNavigation.js'
import { registry } from '../src/config/registry/index.js'
import { TOOL_TRIAL } from '../src/features/quality-technical/new-tool-trial/toolTrialModel.js'
import {
  TRIAL,
  addLine,
  canRemoveLine,
  costLabel,
  lineErrors,
  removeLine,
  trialCost,
} from '../src/features/quality-technical/trial-request/trialModel.js'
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
  editableSections,
  formBody,
  readRecord,
  requestSections,
  validateSections,
  waitingOn,
} from '../src/features/quality-technical/shared/qtSpec.js'
import {
  ROLES,
  canEditSection,
  sectionNote,
  waitingOptions,
} from '../src/features/quality-technical/shared/qtAccess.js'
import { consumptionRows, rowError } from '../src/features/quality-technical/shared/consumption.js'
import { resolveQualityDemo } from '../src/features/quality-technical/shared/qtConfig.js'
import { QT_FORMS } from '../src/features/quality-technical/shared/qtForms.js'
import { createQualityService } from '../src/features/quality-technical/shared/qtService.js'
import { createQualityDemoClient } from '../src/features/quality-technical/shared/demo/qualityDemoClient.js'
import {
  inProcess,
  loadFigures,
} from '../src/features/quality-technical/dashboard/dashboardModel.js'

const demo = () => {
  const client = createQualityDemoClient({ latencyMs: 0, today: () => '2026-12-24' })
  return (spec) => createQualityService({ spec, client })
}
const conflict = (error) => error.status === 409
const byStatus = async (service, filters) =>
  service.getById((await service.list({ limit: 1, ...filters })).items[0].id)

test('visibility: development only unless switched on; demo data never in production', () => {
  const entries = registry.entries.filter((entry) => entry.id.startsWith('qt-'))
  assert.equal(entries.length, 12)
  for (const { enabledBy } of entries) {
    assert.equal(isFeatureEnabled(enabledBy, { DEV: true }), true)
    assert.equal(isFeatureEnabled(enabledBy, { DEV: false }), false)
    assert.equal(isFeatureEnabled(enabledBy, { DEV: true, [enabledBy.env]: 'false' }), false)
  }
  assert.ok(appRoutes.filter((r) => r.id.startsWith('qt-')).every((r) => !r.implemented))
  assert.equal(resolveQualityDemo({ DEV: false, VITE_FEATURE_QUALITY_TECHNICAL: 'true' }), false)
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
  const errors = validateSections(TOOL_TRIAL, blankForm(TOOL_TRIAL), requestSections(TOOL_TRIAL))
  assert.deepEqual(Object.keys(errors).sort(), [
    'customer',
    'materials',
    'ownership',
    'productDescription',
    'requestedBy',
    'samples',
    'toolDetails',
  ])
  const form = {
    ...blankForm(TOOL_TRIAL),
    samples: '1.5',
    shotWeight: 'x',
    customer: 'y'.repeat(201),
  }
  const found = validateSections(TOOL_TRIAL, form, TOOL_TRIAL.sections)
  for (const name of ['samples', 'shotWeight', 'customer']) assert.ok(found[name], name)
})

test('trial: samples, cost and reason rules', () => {
  const form = {
    ...blankForm(TRIAL),
    labSamples: '10',
    customerSamples: '40',
    productCode: 'P',
    standardWeight: '34',
  }
  const products = [{ value: 'P', price: 0.62 }]
  assert.equal(
    TRIAL.derive({ ...form, productType: 'Finished Good' }, { products }).totalSamples,
    '50',
  )
  assert.equal(trialCost({ ...form, productType: 'Finished Good' }, products), '31.00')
  const raw = { ...form, productType: 'Raw Material' }
  assert.equal(trialCost(raw, products), '1.70')
  assert.equal(costLabel(raw), 'Total weight (KG)')
  assert.equal(trialCost(form, products), '')
  assert.ok(TRIAL.check(form).trialReason)
  assert.equal(TRIAL.check({ ...form, otherReason: 'Audit' }).trialReason, undefined)
  assert.ok(TRIAL.check({ ...form, labSamples: '0', customerSamples: '0' }).labSamples)
})

test('trial: the first material line of each type stays', () => {
  const lines = addLine(blankForm(TRIAL).materials, 'RM')
  assert.deepEqual(
    lines.map((l) => l.type),
    ['RM', 'RM', 'MB', 'Additive', 'Recycle', 'IL'],
  )
  assert.equal(canRemoveLine(lines, 0), false)
  assert.equal(removeLine(lines, 0), lines)
  assert.equal(removeLine(lines, 1).length, 5)
  const [noItem, tooMuch] = lineErrors([
    { item: '', dosage: '', kg: '5' },
    { item: 'A', dosage: '101', kg: '' },
  ])
  assert.ok(noItem && tooMuch)
})

test('trial: remarks of a test that is no longer required are not sent', () => {
  const item = { remarks: 'r', files: [] }
  const form = {
    ...blankForm(TRIAL),
    tests: ['VISUAL'],
    evidence: { VISUAL: item, DROP_TEST: item },
  }
  assert.deepEqual(Object.keys(formBody(TRIAL, form).evidence), ['VISUAL'])
})

test('section access follows status and department', () => {
  const keys = (spec, status, role) => editableSections(spec, status, role).map((s) => s.key)
  assert.deepEqual(keys(TRIAL, 'NEW', 'TECHNICAL'), ['product', 'samples', 'reason', 'materials'])
  assert.deepEqual(keys(TRIAL, 'NEW', 'PLANNING'), [])
  assert.deepEqual(keys(TRIAL, 'INPROCESS', 'PLANNING'), ['planning'])
  assert.deepEqual(keys(TRIAL, 'INPROCESS', 'TECHNICAL'), ['technical'])
  assert.deepEqual(keys(TOOL_TRIAL, 'INPROCESS', 'TOOL_ROOM'), ['toolRoom'])
  assert.deepEqual(keys(VALIDATION, 'INPROCESS', 'QUALITY'), [
    'iq',
    'validationPlanning',
    'oq',
    'pq',
    'result',
    'confirmation',
  ])
  for (const spec of QT_FORMS)
    for (const { code } of ROLES) {
      assert.deepEqual(keys(spec, 'APPROVED', code), [])
      assert.deepEqual(keys(spec, 'UNKNOWN', code), [])
      for (const section of spec.sections)
        for (const status of ['DRAFT', 'INPROCESS', 'APPROVED', 'REJECTED'])
          assert.equal(!sectionNote(section, status, code), canEditSection(section, status, code))
    }
})

test('an in-process record waits for the first empty section, then the approval', () => {
  const form = blankForm(TRIAL)
  assert.equal(waitingOn(TRIAL, form, 'DRAFT'), '')
  assert.equal(waitingOn(TRIAL, form, 'INPROCESS'), 'PLANNING')
  assert.equal(waitingOn(TRIAL, { ...form, jobOrder: 'J' }, 'INPROCESS'), 'PRODUCTION')
  assert.equal(waitingOn(VALIDATION, blankForm(VALIDATION), 'INPROCESS'), 'RESULTS')
  assert.deepEqual(
    waitingOptions(TOOL_TRIAL).map((o) => o.value),
    ['TOOL_ROOM', 'PRODUCTION', 'QUALITY', 'APPROVAL'],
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

test('every form: saved answers read back unchanged; blank and full records can be described', async () => {
  const service = demo()
  for (const spec of QT_FORMS) {
    const lookups = await service(spec).getLookups()
    assert.ok(describe(spec, blankForm(spec), lookups).length)
    const { items, pagination } = await service(spec).list({ limit: 50 })
    assert.equal(pagination.total, 12)
    for (const { id, status } of items) {
      const record = await service(spec).getById(id)
      assert.ok(describe(spec, record.form, lookups).length)
      const problems = validateSections(spec, record.form, spec.sections)
      assert.deepEqual(problems, {}, `${spec.key} ${record.number}`)
      if (status !== 'APPROVED')
        assert.deepEqual((await service(spec).save(id, record.form)).form, record.form)
    }
  }
  assert.throws(() => readRecord(TRIAL, { id: '1', number: 'X', status: 'odd' }))
})

test('filters: status, facet, search and dates', async () => {
  const list = async (filters) => (await demo()(TRIAL).list(filters)).items
  assert.equal((await list({ status: 'DRAFT' })).length, 2)
  assert.ok((await list({ division: 'PKG' })).every((row) => row.form.division === 'PKG'))
  assert.deepEqual(
    (await list({ q: 'pkg - 0005' })).map((row) => row.number),
    ['PKG - 0005'],
  )
  assert.ok((await list({ waitingOn: 'PLANNING' })).every((row) => row.waitingOn === 'PLANNING'))
  assert.ok((await list({ dateFrom: '2026-12-01' })).every((row) => row.createdAt >= '2026-12-01'))
})

test('submit moves a draft to in process once; approved records cannot change', async () => {
  const trials = demo()(TRIAL)
  const draft = await byStatus(trials, { status: 'DRAFT' })
  assert.equal((await trials.submit(draft.id)).status, 'INPROCESS')
  await assert.rejects(trials.submit(draft.id), conflict)
  const approved = await byStatus(trials, { status: 'APPROVED' })
  await assert.rejects(trials.save(approved.id, approved.form), conflict)
  await assert.rejects(trials.saveConsumption(approved.id, []), conflict)
})

test('redo trial and new validation version keep the number and only follow the latest version', async () => {
  const service = demo()
  const trials = service(TRIAL)
  const source = await byStatus(trials, { passRedo: 'redo', status: 'INPROCESS' })
  const copy = await trials.revise(source.id)
  assert.deepEqual(
    [copy.number, copy.version, copy.status, copy.latest, copy.form.passRedo],
    [source.number, 2, 'DRAFT', true, ''],
  )
  assert.deepEqual(copy.form.materials, source.form.materials)
  assert.equal((await trials.getById(source.id)).latest, false)
  await assert.rejects(trials.revise(source.id), conflict)
  const passed = await byStatus(trials, { passRedo: 'pass' })
  await assert.rejects(trials.revise(passed.id), conflict)

  const validations = service(VALIDATION)
  const rejected = await byStatus(validations, { status: 'REJECTED' })
  assert.equal((await validations.revise(rejected.id)).version, 2)
})

test('consumption: actual quantities survive a later save of the form', async () => {
  const service = demo()
  const trials = service(TRIAL)
  const record = await byStatus(trials, { status: 'INPROCESS' })
  const rows = consumptionRows(record, true).map((row) => ({
    ...row,
    actualKg: '7.5',
    comments: 'c',
  }))
  await trials.saveConsumption(record.id, rows)
  const saved = await trials.save(record.id, record.form)
  assert.equal(saved.form.materials[0].actualKg, '7.5')
  assert.equal(consumptionTable(saved).rows.length, rows.length)
  await assert.rejects(trials.saveConsumption(record.id, rows.slice(1)), conflict)

  const row = { code: 'RM', description: '', quantity: '4', remarks: '' }
  const validations = service(VALIDATION)
  const open = await byStatus(validations, { status: 'INPROCESS' })
  assert.deepEqual((await validations.saveConsumption(open.id, [row])).consumption, [row])
  assert.ok(rowError({ ...row, code: '' }, false))
  assert.ok(rowError({ ...row, quantity: '' }, false))
  assert.equal(rowError(row, false), '')
})

test('dashboard figures agree with each other', async () => {
  const service = demo()
  const figures = await loadFigures(
    async (spec, filters) => (await service(spec).list({ limit: 1, ...filters })).pagination.total,
  )
  assert.equal(inProcess(figures), 12)
  assert.equal(
    figures.waiting.reduce((sum, item) => sum + item.count, 0),
    12,
  )
  assert.equal(
    figures.equipment.reduce((sum, item) => sum + item.count, 0),
    12,
  )
})
