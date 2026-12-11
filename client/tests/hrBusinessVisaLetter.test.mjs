// Business Visa Letter (legacy Business_visa_letter): readers over the
// snake_case API, request body, validation, the service's requests and the
// Letters sidebar entry. Mocked: a recording client; no network, no Oracle.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { authorizedNavigation, resolveNavigationEntries } from '../src/config/appNavigation.js'
import { registry } from '../src/config/registry/index.js'
import {
  blankLetter,
  createBusinessVisaLetterService,
  letterBody,
  readEmployee,
  readLetter,
  validateLetter,
} from '../src/features/hr/letters/business-visa-letter/businessVisaLetterService.js'

const ROW = {
  id: 4,
  ref_no: 'ZPIL/BV/1',
  letter_date: '2026-11-04',
  division_id: '300000003618177',
  embassy: 'Indian',
  embassy_ar: 'سفارة الهند',
  request_for: 'Business Single',
  employee_name: 'Employee',
  monthly_salary: 5000,
  visit_days: 7,
  visit_place: 'Mumbai',
  status: 'DRAFT',
  created_at: '2026-11-04 10:00',
}

test('readers keep every letter field and the master details', () => {
  const letter = readLetter(ROW)
  assert.equal(letter.letterId, '4')
  assert.equal(letter.form.monthly_salary, '5000')
  assert.equal(letter.form.passport_date, '')
  assert.throws(() => readLetter({ id: 'x' }), { code: 'INVALID_RESPONSE' })
  const employee = readEmployee({
    employee_name: 'Employee',
    id_expiration_date: '2027-01-01',
    monthly_salary: null,
  })
  assert.deepEqual(
    [employee.id_expiration_date, employee.monthly_salary, employee.passport_no],
    ['2027-01-01', '', ''],
  )
})

test('body: numbers as numbers, blanks as null; validation of the required fields', () => {
  const form = {
    ...blankLetter('2026-11-04'),
    ...readLetter(ROW).form,
    visit_days: ' 7 ',
    passport_no: ' ',
  }
  const body = letterBody(form)
  assert.equal(body.visit_days, 7)
  assert.equal(body.passport_no, null)
  assert.equal(body.visit_purpose, null, 'the server applies the legacy default')
  assert.equal(letterBody(blankLetter('2026-11-04')).visit_purpose, 'Business discussions.')
  assert.equal('id' in body, false)
  assert.deepEqual(validateLetter(form), {})
  assert.deepEqual(Object.keys(validateLetter({ ...blankLetter(''), visit_days: '-1' })).sort(), [
    'division_id',
    'employee_name',
    'letter_date',
    'ref_no',
    'visit_days',
  ])
})

test('service: employees fetched once and filtered; create, then update read back', async () => {
  const calls = []
  const call =
    (method) =>
    async (path, ...rest) => {
      calls.push([method, path, method === 'GET' ? rest[0]?.params : rest[0]])
      if (path.endsWith('/lookups/employees'))
        return {
          data: [
            { employee_number: '1001', full_name: 'Alpha' },
            { employee_number: '2002', full_name: 'Beta' },
          ],
        }
      if (path === '/hr/business-visa-letters' && method === 'GET')
        return {
          data: { pagination: { total_records: 1, current_page: 1, limit: 25 }, letters: [ROW] },
        }
      if (method === 'PUT') return { data: { changed: true, letter: ROW } }
      return { data: ROW }
    }
  const service = createBusinessVisaLetterService({
    client: { get: call('GET'), post: call('POST'), put: call('PUT') },
  })
  // The employees load with the form; both searches and the opening list use that one request.
  await service.preloadEmployees()
  assert.deepEqual(
    (await service.searchEmployees('')).items.map((item) => item.employeeNumber),
    ['1001', '2002'],
  )
  assert.deepEqual(
    (await service.searchEmployees('bet')).items.map((item) => item.employeeNumber),
    ['2002'],
  )
  assert.equal((await service.searchEmployees('100')).items[0].name, 'Alpha')
  assert.equal(calls.filter(([, path]) => path.endsWith('/lookups/employees')).length, 1)
  const form = { ...blankLetter('2026-11-04'), ...readLetter(ROW).form }
  assert.equal((await service.save(null, form)).letterId, '4')
  assert.equal(calls.at(-1)[0], 'POST')
  assert.equal((await service.save('4', form)).form.ref_no, 'ZPIL/BV/1')
  assert.deepEqual(
    calls.slice(-2).map(([method, path]) => [method, path]),
    [
      ['PUT', '/hr/business-visa-letters/4'],
      ['GET', '/hr/business-visa-letters/4'],
    ],
  )
  const page = await service.list({
    page: 1,
    pageSize: 25,
    q: 'a',
    division: '300000003618177',
    dateFrom: '2026-01-01',
  })
  assert.equal(page.items[0].form.ref_no, 'ZPIL/BV/1')
  assert.deepEqual(calls.at(-1)[2], {
    page: 1,
    limit: 25,
    search: 'a',
    division_id: '300000003618177',
    from: '2026-01-01',
  })
})

test('visit visa request letter print: portal sheet, preserved wording, one stored salary', () => {
  const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
  const page = read('../src/features/hr/letters/business-visa-letter/BusinessVisaLetterPage.jsx')
  const sheet = read(
    '../src/features/hr/letters/business-visa-letter/BusinessVisaLetterPrintSheet.jsx',
  )
  const css = read('../src/styles/hr-business-visa-letter-print.css')
  const previewCss = read('../src/styles/hr-business-visa-letter.css')
  // Portal printing, only while printing; the screen preview never prints.
  assert.match(page, /createPortal/)
  assert.match(page, /zrv-hr-vvl-print-cover/)
  assert.match(page, /BusinessVisaLetterPrintSheet form=\{form\} language=\{language\} lookups=\{lookups\}/)
  assert.match(page, /setPrinting\(true\)/)
  assert.doesNotMatch(previewCss, /@media print/)
  // The existing single salary amount, formatted as the preview formats it.
  assert.match(sheet, /money\(f\.monthly_salary\)/)
  assert.match(sheet, /`SR \$\{amount\}`/)
  assert.match(sheet, /`\$\{amount\} ريال`/)
  assert.match(sheet, /Total Monthly Salary:/)
  assert.match(sheet, /إجمالي الراتب الشهري:/)
  // Official letter wording is the preview's wording, untouched.
  for (const needle of [
    'SUB: REQUEST FOR',
    'VISIT VISA',
    'We hereby certify that Mr.',
    'holder of Passport',
    'His contract will expire on',
    'will visit',
    'In view of the above, we kindly request your esteemed office',
    'shall be borne by the',
    'Anticipating your assistance in this regard.',
    'بهذا نفيدكم بأن السيد /',
    'ويتقاضى راتباً شهرياً قدره',
    'وبناءً على ما ذكر أعلاه',
    'شاكرين ومقدرين تعاونكم معنا',
  ])
    assert.ok(sheet.includes(needle), `print sheet keeps wording: ${needle}`)
  // No salary components or reference samples are invented.
  for (const needle of ['Basic Salary', 'Housing Allowance', 'Transportation Allowance', 'Communication Allowance', 'Car Allowance', 'EST-10456', '14,300', '10,000']) assert.ok(!sheet.includes(needle), `no invented content: ${needle}`)
  assert.doesNotMatch(css, /#C9A227|navy\s*:/i)
  // Print isolation + accurate page counter, keyed off the cover class.
  assert.match(css, /@page visit-visa-letter/)
  assert.match(css, /counter\(page\)/)
  assert.match(css, /body:has\(\.zrv-hr-vvl-print-cover\)/)
  assert.match(css, /display: none !important/)
})

test('sidebar: under Human resources → Letters, behind its switch and the letters VIEW permission', () => {
  const entries = (env, keys) => {
    const set = new Set(keys)
    return authorizedNavigation(
      { status: 'ready', mfaVerified: false, has: (key) => set.has(key) },
      resolveNavigationEntries(registry.entries, env),
    )
      .flatMap((section) => section.items)
      .filter((item) => item.id.startsWith('hr-business-visa-letter'))
  }
  assert.deepEqual(
    entries({ VITE_FEATURE_HR_BUSINESS_VISA_LETTER: 'true', DEV: false }, [
      'HR.BUSINESS_VISA_LETTERS:VIEW',
    ]).map((item) => [item.id, item.subgroup]),
    [['hr-business-visa-letter', 'hr-letters']],
  )
  assert.deepEqual(entries({ VITE_FEATURE_HR_BUSINESS_VISA_LETTER: 'true', DEV: false }, []), [])
  assert.deepEqual(entries({ DEV: false }, ['HR.BUSINESS_VISA_LETTERS:VIEW']), [])
})
