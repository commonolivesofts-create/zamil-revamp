// Salary Certificate (English and Arabic in one form): language-prefixed ids,
// readers over both APIs, request body, validation, the service's requests per
// language and the sidebar entry. Mocked: a recording client; no network, no Oracle.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { authorizedNavigation, resolveNavigationEntries } from '../src/config/appNavigation.js'
import { registry } from '../src/config/registry/index.js'
import {
  certificateBody,
  createSalaryCertificateService,
  parseCertificateId,
  readApprovers,
  readCertificate,
  readEmployee,
  validateCertificate,
} from '../src/features/hr/letters/salary-certificate/salaryCertificateService.js'

const RECORD = {
  id: 12,
  refNo: 'ZPIL/26/012',
  certDate: '2026-11-04',
  employeeNo: '1001',
  employeeName: 'موظف',
  nationality: 'سعودي',
  nationalIdentifier: '1234',
  jobTitle: 'مهندس',
  joiningDate: '2020-01-05',
  division: 'IPP',
  basicSalary: 5000,
  housingAllowance: 1250,
  transportAllowance: 500,
  commAllowance: 0,
  carAllowance: 0,
  totalSalary: 6750,
  allowanceFlag: 'Yes',
  approvalName: 'معتمد',
  positionName: 'مدير',
  toEmpName: 'Bank',
  status: 'DRAFT',
}
const EMPLOYEE = {
  ...RECORD.employee,
  employeeNo: '1001',
  joiningDate: '2020-01-05',
  allowanceFlag: 'Yes',
}

test('ids carry the language; anything else is refused', () => {
  assert.deepEqual(parseCertificateId('ar-12'), { language: 'ar', id: '12' })
  for (const bad of ['12', 'fr-1', 'en-0', 'en-1x', '../en-1'])
    assert.throws(() => parseCertificateId(bad), { code: 'INVALID_ID' }, bad)
})

test('records and approvers read the same shape from both APIs', () => {
  const record = readCertificate('ar', RECORD)
  assert.equal(record.certificateId, 'ar-12')
  assert.equal(record.employee.name, 'موظف')
  assert.equal(record.employee.totalSalary, 6750)
  assert.equal(record.approvalPosition, 'مدير')
  assert.deepEqual(readApprovers('ar', [{ employeeNo: 1, nameAr: 'معتمد', positionAr: 'مدير' }]), [
    { employeeNo: '1', name: 'معتمد', position: 'مدير' },
  ])
  assert.deepEqual(
    readApprovers('en', [{ employeeNo: 1, name: 'Approver', position: 'Manager' }])[0].name,
    'Approver',
  )
  assert.throws(() => readCertificate('en', { id: 'x' }), { code: 'INVALID_RESPONSE' })
})

test('the Arabic lookup shows the Arabic name, nationality and title; the record read falls back', () => {
  // The Arabic employee lookup returns the English values in name/nationality/position
  // and the Arabic ones in the *Ar keys (README_salary_certificate_form_arabic §6.2).
  const lookup = readEmployee('ar', {
    employeeNo: '1001',
    employeeName: 'عمر علي حسن',
    name: 'Omar Ali Hassan',
    nameAr: 'عمر علي حسن',
    nationality: 'Egyptian',
    nationalityAr: 'مصري',
    jobTitle: 'مهندس',
    position: 'Engineer',
    positionAr: 'مهندس',
    joiningDate: '2020-01-05',
    nationalIdentifier: '1234',
    division: 'IPP',
    allowanceFlag: 'Yes',
  })
  assert.deepEqual(
    [lookup.name, lookup.nationality, lookup.jobTitle],
    ['عمر علي حسن', 'مصري', 'مهندس'],
  )
  assert.deepEqual([lookup.nameOther, lookup.jobTitleOther], ['Omar Ali Hassan', 'Engineer'])
  // A saved certificate has only the certificate-language columns.
  const saved = readEmployee('ar', RECORD)
  assert.deepEqual([saved.name, saved.nationality, saved.jobTitle], ['موظف', 'سعودي', 'مهندس'])
  assert.equal(saved.nameOther, '')
})

test('approvers without a position are not offered (the backend would reject them)', () => {
  assert.deepEqual(
    readApprovers('en', [
      { employeeNo: 1, name: 'Approver', position: 'Manager' },
      { employeeNo: 2, name: 'No Position', position: '' },
    ]),
    [{ employeeNo: '1', name: 'Approver', position: 'Manager' }],
  )
})

test('body and validation follow the backend write schema', () => {
  const form = {
    employee: EMPLOYEE,
    certDate: '2026-11-04',
    toEmpName: ' Bank ',
    approvalName: 'معتمد',
  }
  assert.deepEqual(certificateBody(form), {
    employeeNo: '1001',
    certDate: '2026-11-04',
    toEmpName: 'Bank',
    approvalName: 'معتمد',
    allowanceFlag: 'Yes',
    joiningDate: '2020-01-05',
  })
  const approvers = [{ name: 'معتمد' }]
  assert.deepEqual(validateCertificate(form, { approvers }), {})
  assert.deepEqual(
    Object.keys(
      validateCertificate(
        { employee: null, certDate: '', toEmpName: ' ', approvalName: 'x' },
        { approvers },
      ),
    ),
    ['employee', 'certDate', 'toEmpName', 'approvalName'],
  )
})

test('Arabic certificate text stays Unicode in the request payload and API response', () => {
  const arabic = {
    employee: { ...EMPLOYEE, name: 'عبدالله علي', nationality: 'سعودي', jobTitle: 'مهندس' },
    certDate: '2026-11-21',
    toEmpName: 'إلى بنك الرياض',
    approvalName: 'محمد المدير',
  }
  assert.deepEqual(certificateBody(arabic), {
    employeeNo: '1001',
    certDate: '2026-11-21',
    toEmpName: 'إلى بنك الرياض',
    approvalName: 'محمد المدير',
    allowanceFlag: 'Yes',
    joiningDate: '2020-01-05',
  })
  const record = readCertificate('ar', {
    ...RECORD,
    employeeName: 'عبدالله علي',
    nationality: 'سعودي',
    jobTitle: 'مهندس',
    toEmpName: 'إلى بنك الرياض',
    approvalName: 'محمد المدير',
  })
  assert.deepEqual(
    [
      record.employee.name,
      record.employee.nationality,
      record.employee.jobTitle,
      record.toEmpName,
      record.approvalName,
    ],
    ['عبدالله علي', 'سعودي', 'مهندس', 'إلى بنك الرياض', 'محمد المدير'],
  )
})

test('service: each language uses its own API; create returns the stored record', async () => {
  const calls = []
  const call =
    (method) =>
    async (path, ...rest) => {
      calls.push({
        method,
        path,
        params: (method === 'GET' ? rest[0] : rest[1])?.params,
        body: method === 'GET' ? undefined : rest[0],
      })
      if (path.endsWith('/lookups/employee-numbers'))
        return { data: [{ employeeNo: '1001', name: 'Omar Ali' }] }
      if (method === 'POST') return { data: { id: 12, refNo: 'ZPIL/26/012' } }
      if (method === 'PUT') return { data: { id: 12 } }
      if (/\/(salary-certificates|salary-certificates-ar)$/.test(path))
        return { data: { items: [RECORD], page: 1, pageSize: 20, total: 1 } }
      return { data: RECORD }
    }
  const service = createSalaryCertificateService({
    client: { get: call('GET'), post: call('POST'), put: call('PUT') },
  })
  // The numbers load per language with the form; opening the field serves that list.
  await service.preloadEmployees({ lang: 'ar' })
  assert.deepEqual(
    [calls.at(-1).path, calls.at(-1).params],
    ['/salary-certificates-ar/lookups/employee-numbers', { page: 1, pageSize: 100 }],
  )
  assert.equal((await service.searchEmployees('ar', '')).items[0].employeeNumber, '1001')
  assert.equal(
    (await service.searchEmployees('ar', '')).items[0].name,
    'Omar Ali',
    'the dropdown shows the employee name',
  )
  assert.equal(
    calls.filter((item) => item.path.endsWith('/lookups/employee-numbers')).length,
    1,
    'the opening list does not search again',
  )
  const found = await service.searchEmployees('ar', ' 10 ')
  assert.deepEqual(
    [calls.at(-1).path, calls.at(-1).params],
    ['/salary-certificates-ar/lookups/employee-numbers', { q: '10', page: 1, pageSize: 20 }],
  )
  assert.equal(found.items[0].employeeNumber, '1001')
  await service.preloadEmployees({ lang: 'en' })
  assert.deepEqual(
    [calls.at(-1).path, calls.at(-1).params],
    ['/salary-certificates/lookups/employee-numbers', { page: 1, pageSize: 100 }],
  )
  const englishFound = await service.searchEmployees('en', 'Omar')
  assert.deepEqual(
    [calls.at(-1).path, calls.at(-1).params],
    ['/salary-certificates/lookups/employee-numbers', { q: 'Omar', page: 1, pageSize: 20 }],
  )
  assert.equal(englishFound.items[0].name, 'Omar Ali')
  const arabicNameFound = await service.searchEmployees('ar', 'Omar Ali')
  assert.deepEqual(
    [calls.at(-1).path, calls.at(-1).params],
    ['/salary-certificates-ar/lookups/employee-numbers', { q: 'Omar Ali', page: 1, pageSize: 20 }],
  )
  assert.equal(arabicNameFound.items[0].employeeNumber, '1001')
  const page = await service.list('en', { page: 1, pageSize: 20, q: '' })
  assert.equal(calls.at(-1).path, '/salary-certificates')
  assert.equal(page.items[0].certificateId, 'en-12')
  const form = {
    employee: EMPLOYEE,
    certDate: '2026-11-04',
    toEmpName: 'Bank',
    approvalName: 'معتمد',
  }
  assert.equal((await service.save(null, 'ar', form)).certificateId, 'ar-12')
  assert.deepEqual(
    calls.slice(-2).map((item) => [item.method, item.path]),
    [
      ['POST', '/salary-certificates-ar'],
      ['GET', '/salary-certificates-ar/12'],
    ],
  )
  await service.save('en-12', 'ar', form)
  assert.deepEqual(
    calls.slice(-2).map((item) => [item.method, item.path]),
    [
      ['PUT', '/salary-certificates/12'],
      ['GET', '/salary-certificates/12'],
    ],
    'a saved certificate keeps its language',
  )
})

test('sidebar: one entry for both languages, behind its switch and the English VIEW permission', () => {
  const ids = (env, keys) => {
    const set = new Set(keys)
    return authorizedNavigation(
      { status: 'ready', mfaVerified: false, has: (key) => set.has(key) },
      resolveNavigationEntries(registry.entries, env),
    )
      .flatMap((section) => section.items)
      .map((item) => item.id)
      .filter((id) => id.startsWith('hr-salary-certificate'))
  }
  assert.deepEqual(
    ids({ VITE_FEATURE_HR_SALARY_CERTIFICATE: 'true', DEV: false }, [
      'HR.SALARY_CERTIFICATES:VIEW',
    ]),
    ['hr-salary-certificate'],
  )
  assert.deepEqual(ids({ VITE_FEATURE_HR_SALARY_CERTIFICATE: 'true', DEV: false }, []), [])
  assert.deepEqual(ids({ DEV: false }, ['HR.SALARY_CERTIFICATES:VIEW']), [])
})

test('salary certificate print: portal sheet replaces the preview print, with the blank-print guard', async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
  const page = await read(
    '../src/features/hr/letters/salary-certificate/SalaryCertificatePage.jsx',
  )
  assert.match(page, /import SalaryCertificatePrintSheet from '.\/SalaryCertificatePrintSheet.jsx'/)
  assert.match(page, /hr-salary-certificate-print.css/)
  assert.match(page, /createPortal\(/)
  assert.match(page, /zrv-hr-sc-print-cover/)
  assert.match(page, /onClick: \(\) => setPrinting\(true\)/)
  assert.doesNotMatch(page, /onClick: \(\) => window\.print\(\)/)

  const sheet = await read(
    '../src/features/hr/letters/salary-certificate/SalaryCertificatePrintSheet.jsx',
  )
  // Every printed value comes from the same props the on-screen preview
  // receives; the stored total is shown as-is, never recalculated.
  for (const needle of [
    'employee?.name',
    'employee?.employeeNo',
    'employee?.nationality',
    'employee?.nationalIdentifier',
    'employee?.jobTitle',
    'employee?.joiningDate',
    'employee?.division',
    'employee.totalSalary',
    'SALARY_ROWS',
    'form.certDate',
    'form.toEmpName.trim()',
    'form.approvalName',
    'record?.refNo',
    'record?.status',
    'amount(employee[key], text.currency)',
    'Not saved yet',
  ]) {
    assert.ok(sheet.includes(needle), needle)
  }
  // The official notes stay verbatim; validity is the certificate's own one
  // month (derived from the issue date), never the reference's three months.
  for (const note of [
    'without any legal liability on the company or its affiliates',
    'Valid for one month from the issue date; any alteration cancels it.',
    'دون أي مسؤولية قانونية على الشركة أو الشركات التابعة لها',
    'صالحة لمدة شهر واحد من تاريخ الإصدار',
  ]) {
    assert.ok(sheet.includes(note), note)
  }
  assert.doesNotMatch(sheet, /addMonths|setMonth\(\s*3\s*\)/)
  assert.doesNotMatch(sheet, /SAYYED|ZAID|E-10456|IT Supervisor|14,300|10,000 SAR/)

  const css = await read('../src/styles/hr-salary-certificate-print.css')
  assert.match(css, /@page salary-certificate/)
  assert.match(css, /page: salary-certificate/)
  assert.match(css, /counter\(page\)/)
  // The cover lives outside .zrv-hr, so the global print hide must be undone explicitly.
  assert.match(css, /\.zrv-hr-sc-print-cover \* \{[\s\S]*?visibility: visible !important/)
  assert.match(css, /body:has\(\.zrv-hr-sc-print-cover\)/)

  // The old rules that printed the on-screen preview aside are gone, so no
  // duplicate layout can appear; the preview's own styles stay for the screen.
  const screenCss = await read('../src/styles/hr-salary-certificate.css')
  assert.doesNotMatch(screenCss, /@media print/)
  assert.match(screenCss, /\.zrv-hr-sc-preview__salary/)
})
