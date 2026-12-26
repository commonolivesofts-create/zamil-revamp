// The page definitions against the server's field definitions: names, sections, phases, owners,
// options, limits, required and server-filled fields must be the same on both sides.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DIVISIONS,
  EQUIPMENT as SERVER_EQUIPMENT,
  QUALITY_FORMS,
  fieldsOf,
} from '../../server/src/modules/quality-technical/quality.forms.js'
import {
  INSPECTIONS,
  LAB_TESTS,
  LINE_TYPES,
  REASON,
} from '../src/features/quality-technical/new-tool-trial/toolTrialModel.js'
import {
  ANSWER_FIELDS,
  EQUIPMENT_OPTIONS,
} from '../src/features/quality-technical/validation-request/validationModel.js'
import {
  EQUIPMENT,
  STAGES,
} from '../src/features/quality-technical/validation-request/checklists.js'
import { DIVISIONS as UNITS } from '../src/features/quality-technical/shared/qtConfig.js'
import { QT_FORMS } from '../src/features/quality-technical/shared/qtForms.js'
import { maxOf, namesOf } from '../src/features/quality-technical/shared/qtSpec.js'

const KINDS = {
  text: ['text', 'area', 'lookup'],
  decimal: ['decimal'],
  integer: ['integer'],
  date: ['date'],
  pick: ['choice', 'select'],
  codes: ['codes'],
  files: ['files'],
  evidence: ['evidence'],
  lines: ['lines'],
  answers: ['answers'],
}
const valuesOf = (options) => options.map((option) => option.value)

for (const server of QUALITY_FORMS) {
  const spec = QT_FORMS.find((form) => form.base === server.path)
  test(`${server.noun}: the page matches the server's definition`, () => {
    assert.equal(spec.resource, server.resource)
    assert.equal(spec.consumption, server.consumption.kind)
    assert.equal(Boolean(spec.revise), Boolean(server.revise))
    assert.equal(spec.ownerField ?? null, server.owner)
    for (const name of server.filters) assert.ok(spec.filters.includes(name), name)
    for (const name of spec.filters)
      assert.ok(['q', 'status', 'waitingOn', ...server.filters].includes(name), name)
    assert.deepEqual(
      spec.sections.map((section) => section.key),
      server.sections.map((section) => section.key),
    )
    for (const section of server.sections) {
      const page = spec.sections.find((item) => item.key === section.key)
      assert.equal(page.phase, section.phase, section.key)
      if (section.owner) assert.equal(page.owner, section.owner, section.key)
      assert.deepEqual(namesOf(page).sort(), Object.keys(section.fields).sort(), section.key)
    }
    for (const [name, field] of Object.entries(fieldsOf(server))) {
      const page = spec.fields[name]
      const at = `${spec.key}.${name}`
      assert.ok(KINDS[field.kind].includes(page.kind), `${at}: ${field.kind} / ${page.kind}`)
      assert.equal(Boolean(page.required), Boolean(field.required), `${at} required`)
      assert.equal(Boolean(page.server), Boolean(field.server), `${at} server`)
      if (field.kind === 'pick') assert.deepEqual(valuesOf(page.options), field.values, at)
      if (field.kind === 'codes')
        assert.deepEqual(valuesOf(page.options).sort(), Object.keys(field.columns).sort(), at)
      // Lookup values come from the server; server-filled text is never typed.
      if (field.kind === 'text' && page.kind !== 'lookup' && !field.server)
        assert.equal(maxOf(page), field.max, `${at} max`)
    }
  })
}

test('divisions, tests, material types and checklists are the same lists', () => {
  const [toolTrial, , validation] = QUALITY_FORMS.map(fieldsOf)
  assert.deepEqual(valuesOf(UNITS), DIVISIONS)
  assert.deepEqual(toolTrial.materials.types, LINE_TYPES)
  assert.deepEqual(
    Object.keys(toolTrial.evidence.columns).sort(),
    [REASON, ...valuesOf([...INSPECTIONS, ...LAB_TESTS]).filter((code) => code !== 'OTHER')].sort(),
  )
  assert.deepEqual(EQUIPMENT, SERVER_EQUIPMENT)
  assert.deepEqual(valuesOf(EQUIPMENT_OPTIONS), SERVER_EQUIPMENT)
  for (const [name, stage] of Object.entries(ANSWER_FIELDS)) {
    assert.equal(validation[name].stage, stage)
    assert.deepEqual(validation[name].values, STAGES[stage].answers)
  }
})
