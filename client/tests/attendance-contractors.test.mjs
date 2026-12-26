import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolveNavigationEntries } from '../src/config/appNavigation.js'
import { registry } from '../src/config/registry/index.js'
import {
  CONTRACTOR_DIVISIONS,
  contractorPatch,
  divisionOptions,
  EMPLOYEE_FLAGS,
  EMPTY_EMPLOYEE,
  employeeBody,
  employeeToValues,
  prodDepDisabled,
  validateContractor,
  validateEmployee,
  withCurrentOption,
} from '../src/features/attendance/attContractors.js'
import { ATT_PATHS } from '../src/features/attendance/attendancePaths.js'

const MODULE = 'VITE_FEATURE_ATTENDANCE_MODULE'
const CONTRACTORS = 'VITE_FEATURE_ATTENDANCE_CONTRACTORS'
const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const byId = (env) =>
  new Map(resolveNavigationEntries(registry.entries, env).map((entry) => [entry.id, entry]))

const PAGES = [
  ['att-contractors', ATT_PATHS.contractors, 'AttContractorsPage'],
  ['att-contractor-employees', ATT_PATHS.contractorEmployees, 'AttContractorEmployeesPage'],
]

test('attendance contractors: registry pages on CONTRACTORS:VIEW behind their own switch', () => {
  const on = byId({ [MODULE]: 'true', [CONTRACTORS]: 'true' })
  for (const [id, path] of PAGES) {
    const page = on.get(id)
    assert.equal(page.path, path, id)
    assert.equal(page.permission, 'ATTENDANCE.CONTRACTORS:VIEW', id)
    assert.equal(page.section, 'human-resources', id)
    assert.deepEqual(page.enabledBy, { env: CONTRACTORS }, id)
    assert.equal(page.implemented, true, id)
  }
  assert.equal(on.get('att-contractors').exact, true, 'the employees page is not under it')
  // The rest of the module on, contractors still off: pages hidden, standalone link kept.
  const moduleOnly = byId({ [MODULE]: 'true', [CONTRACTORS]: 'false' })
  for (const [id] of PAGES) assert.equal(moduleOnly.get(id).implemented, false, id)
  const link = (env) =>
    byId({ VITE_EXTERNAL_ATTENDANCE_SYSTEM: 'https://attendance.example.com', ...env })
  assert.equal(
    link({ [MODULE]: 'true', [CONTRACTORS]: 'false' }).get('attendance-contractor-registration')
      .implemented,
    true,
  )
  assert.equal(
    link({ [MODULE]: 'true', [CONTRACTORS]: 'true' }).get('attendance-contractor-registration')
      .implemented,
    false,
    'replaced by the in-app pages',
  )
  // The whole-app link still follows the module switch only.
  assert.equal(
    link({ [MODULE]: 'false', [CONTRACTORS]: 'true' }).get('attendance-system').implemented,
    true,
  )
})

test('attendance contractors: lazy pages and router entries match the registry', async () => {
  const [router, components] = await Promise.all([
    read('../src/app/router.jsx'),
    read('../src/routes/RouteComponents.jsx'),
  ])
  for (const [id, path, component] of PAGES) {
    assert.match(
      components,
      new RegExp(
        `export const ${component} = lazy\\(\\s*\\(\\) => import\\('@/features/attendance/pages/${component}\\.jsx'\\)`,
      ),
    )
    assert.match(
      router,
      new RegExp(
        `path: '${path.slice(1)}',\\s*handle: \\{ routeId: '${id}' \\},\\s*element: <${component} />`,
      ),
    )
  }
})

test('attendance contractors: client checks keep the CI3 messages', () => {
  assert.deepEqual(validateContractor({ conNumber: '', conName: ' ', status: '' }), {
    conNumber: 'The Contractor Number field is required.',
    conName: 'The Contractor Name field is required.',
    status: 'The Status field is required.',
  })
  assert.deepEqual(
    validateContractor({
      conNumber: '12a',
      conName: 'X',
      status: 'Active',
      rate: '1,5',
      startDate: '2026-02-01',
      endDate: '2026-01-01',
    }),
    {
      conNumber: 'The Contractor Number field must contain only numbers.',
      rate: 'The Rate field must contain only numbers.',
      endDate: 'End Date must be on or after Start Date.',
    },
  )
  assert.deepEqual(
    validateEmployee({
      division: 'IBM',
      conNumber: '30000',
      status: 'Active',
      employeeName: 'A',
      startDate: '',
      replacement: 'x',
    }),
    {
      startDate: 'The Start Date field is required.',
      replacement: 'The Replacement # field must contain only numbers.',
    },
  )
})

test('attendance contractors: employee form behaviour (CI3)', () => {
  const choices = [{ conNumber: '30000', conName: 'Acme', status: 'Active', rate: '12' }]
  assert.deepEqual(contractorPatch(choices, '30000'), {
    conName: 'Acme',
    status: 'Active',
    rate: '12',
  })
  assert.deepEqual(contractorPatch(choices, ''), { conName: '', status: '', rate: '' })
  assert.equal(contractorPatch(choices, '99'), null, 'unknown: values kept')
  assert.equal(prodDepDisabled(' qc '), true)
  assert.equal(prodDepDisabled('Production'), false)
  const values = employeeToValues({
    divisionCode: 'IBM',
    division: 'AAP',
    department: 'QC',
    prodDep: '55',
    ajeer: 'on',
    sfda: null,
    employeeNumber: '30001',
  })
  assert.equal(values.division, 'IBM', 'the stored code, not the label')
  assert.equal(values.prodDep, '', 'cleared for QC')
  assert.equal(values.ajeer, 'on')
  assert.equal(values.sfda, '')
  assert.equal(employeeBody(values).employeeNumber, undefined, 'assigned by the server')
  const divisions = [{ value: 'IBM', label: 'AAP BU' }]
  assert.deepEqual(withCurrentOption(divisions, '300000003618177')[0], {
    value: '300000003618177',
    label: '300000003618177',
  })
  assert.equal(withCurrentOption(divisions, 'IBM'), divisions)
  // A stored CI3 code is shown as its division: IBM is AAP BU, Z3P is PKG BU.
  assert.deepEqual(divisionOptions('300000003618177'), CONTRACTOR_DIVISIONS)
  assert.deepEqual(divisionOptions('Z3P'), [
    CONTRACTOR_DIVISIONS[0],
    { value: 'Z3P', label: 'PKG BU' },
  ])
  assert.deepEqual(divisionOptions('IBM')[0], { value: 'IBM', label: 'AAP BU' })
})

test('contractor employee form: every field of the record is in exactly one group', async () => {
  const page = await read('../src/features/attendance/pages/AttContractorEmployeesPage.jsx')
  const groups = page.split('<AttFieldGroup').slice(1)
  assert.equal(groups.length, 4)
  const fields = [...groups.join('').matchAll(/<HrField\s+id=\{id\('(\w+)'\)\}/g)].map((m) => m[1])
  // jobTitle and directBoss follow their lists; the flags are drawn from EMPLOYEE_FLAGS.
  const derived = new Set(['jobTitle', 'directBoss', ...EMPLOYEE_FLAGS.map((f) => f.key)])
  const expected = Object.keys(EMPTY_EMPLOYEE).filter((key) => !derived.has(key))
  assert.deepEqual(fields.sort(), expected.sort())
  assert.match(groups.join(''), /EMPLOYEE_FLAGS\.map/)
})
