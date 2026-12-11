// Business Visa Request (legacy visa_request): readers, request body, validation,
// the service's requests and the Letters sidebar entry. Mocked: a recording
// client; no network, no Oracle.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { authorizedNavigation, resolveNavigationEntries } from '../src/config/appNavigation.js'
import { registry } from '../src/config/registry/index.js'
import { NATIONALITIES } from '../src/features/hr/letters/business-visa-request/nationalities.js'
import {
  blankRequest,
  createBusinessVisaService,
  documentName,
  fileProblem,
  readOptions,
  readRequest,
  requestBody,
  validateRequest,
} from '../src/features/hr/letters/business-visa-request/businessVisaService.js'

const FORM = {
  ...blankRequest('2026-11-04'),
  division: '300000003618177',
  dept: 'Human Resources',
  visitorName: ' Visitor ',
  visitorPhone: '+1 555',
  nationality: 'german',
  profession: 'Engineer',
  passportNo: 'P1',
  issueDate: '2024-01-01',
  expiryDate: '2030-01-01',
  companyName: 'Partner Co',
  tel: '1',
  fax: '2',
  arrivalDate: '2026-12-01',
  comingFrom: 'Berlin',
  travelRoute: 'BER-DMM',
  visitPurpose: 'Meeting',
  saudiEmbassy: 'Berlin',
  visaSingle: true,
}
const RECORD = {
  id: 7,
  requestNo: '300000003618177 - 0007',
  status: 'Draft',
  requestedBy: 'Requester',
  editable: true,
  documents: [{ lineId: 3, name: 'passport', fileName: 'passport.pdf' }],
  ...FORM,
}

test('the legacy nationality list is complete and unique', () => {
  assert.equal(NATIONALITIES.length, 210)
  assert.equal(new Set(NATIONALITIES.map((item) => item.value)).size, NATIONALITIES.length)
  assert.ok(NATIONALITIES.every((item) => item.label && !/[<>]/.test(item.label)))
})

test('readers keep the request shape and reject unexpected data', () => {
  const record = readRequest(RECORD)
  assert.equal(record.requestId, '7')
  assert.equal(record.status, 'DRAFT')
  assert.equal(
    readRequest({ ...RECORD, status: 'Accepted' }).status,
    'ACCEPTED',
    'the legacy workflow status is recognized',
  )
  assert.equal(record.visaSingle, true)
  assert.equal(record.visaMultiple, false)
  assert.deepEqual(
    record.documents.map((item) => item.attachmentId),
    ['3'],
  )
  assert.throws(() => readRequest({ id: 'x' }), { code: 'INVALID_RESPONSE' })
  assert.deepEqual(
    readOptions({ divisions: [{ code: '1', name: 'IPP' }], departments: ['HR', ''] }),
    { divisions: [{ code: '1', name: 'IPP' }], departments: ['HR'] },
  )
})

test('body trims text; validation follows the legacy required fields', () => {
  const body = requestBody(FORM)
  assert.equal(body.visitorName, 'Visitor')
  assert.equal(body.hotelOther, false)
  assert.equal(
    'requestNo' in body || 'status' in body,
    false,
    'the server owns the number and status',
  )
  assert.deepEqual(validateRequest(FORM), {})
  assert.deepEqual(
    validateRequest({ ...FORM, address: '', otherDetails: '' }),
    {},
    'address is optional',
  )
  const errors = validateRequest({
    ...FORM,
    fax: ' ',
    visaSingle: false,
    expiryDate: '2023-01-01',
    hotelOther: true,
  })
  assert.deepEqual(Object.keys(errors).sort(), ['expiryDate', 'fax', 'otherDetails', 'visaType'])
})

test('files follow the legacy allowed types and size', () => {
  assert.equal(fileProblem({ name: 'scan.PDF', size: 1000 }), '')
  assert.match(fileProblem({ name: 'run.exe', size: 1 }), /not allowed/)
  assert.match(fileProblem({ name: 'big.pdf', size: 25 * 1024 * 1024 }), /larger/)
  assert.equal(documentName('passport copy.pdf'), 'passport copy')
})

test('service: create, then each document, then the stored request', async () => {
  const calls = []
  const call =
    (method) =>
    async (path, ...rest) => {
      calls.push([method, path, method === 'GET' ? rest[0]?.params : rest[0]])
      if (method === 'POST' && path.endsWith('/documents')) return { data: { lineId: 4 } }
      if (method === 'POST') return { data: { id: 7 } }
      if (path.endsWith('/hr/business-visa-requests'))
        return { data: { items: [RECORD], page: 1, pageSize: 25, total: 1 } }
      return { data: RECORD }
    }
  const service = createBusinessVisaService({
    client: { get: call('GET'), post: call('POST'), put: call('PUT'), delete: call('DELETE') },
  })
  assert.equal((await service.save(null, FORM)).requestId, '7')
  assert.deepEqual(
    calls.map(([method, path]) => [method, path]),
    [
      ['POST', '/hr/business-visa-requests'],
      ['GET', '/hr/business-visa-requests/7'],
    ],
  )
  await service.addDocument('7', { fileName: 'passport.pdf', file: new Blob(['x']) })
  const upload = calls.at(-2)
  assert.equal(upload[1], '/hr/business-visa-requests/7/documents')
  assert.equal(upload[2].get('name'), 'passport')
  await service.save('7', FORM)
  assert.equal(calls.at(-2)[0], 'PUT')
  await service.removeDocument('7', '3')
  assert.deepEqual(calls.at(-2).slice(0, 2), ['DELETE', '/hr/business-visa-requests/7/documents/3'])
  const page = await service.list({ page: 1, pageSize: 25, q: '', status: 'DRAFT' })
  assert.deepEqual(calls.at(-1)[2], { page: 1, pageSize: 25, status: 'DRAFT' })
  assert.equal(page.items[0].requestNo, RECORD.requestNo)
  await assert.rejects(() => service.getById('../7'), { code: 'INVALID_ID' })
})

test('business visa request print: portal sheet, actual status, no reference samples', () => {
  const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
  const page = read('../src/features/hr/letters/business-visa-request/BusinessVisaPage.jsx')
  const sheet = read(
    '../src/features/hr/letters/business-visa-request/BusinessVisaRequestPrintSheet.jsx',
  )
  const css = read('../src/styles/hr-business-visa-print.css')
  const screenCss = read('../src/styles/hr-business-visa.css')
  // Portal printing, only while printing; the screen preview never prints.
  assert.match(page, /createPortal/)
  assert.match(page, /zrv-hr-bv-print-cover/)
  assert.match(page, /BusinessVisaRequestPrintSheet/)
  assert.match(page, /form=\{form\}/)
  assert.match(page, /record=\{record\}/)
  assert.match(page, /divisionName=\{divisionName\}/)
  assert.match(page, /nationality=\{nationalityLabel\(form\.nationality\)\}/)
  assert.match(page, /attachments=\{attachments\}/)
  assert.match(page, /language=\{language\}/)
  assert.match(page, /setPrinting\(true\)/)
  assert.match(page, /hr-business-visa-print\.css/)
  assert.doesNotMatch(screenCss, /@media print/)
  // Actual workflow status and request number from the stored record.
  assert.match(sheet, /record\?\.requestNo/)
  assert.match(sheet, /record\.status === 'DRAFT'/)
  assert.match(sheet, /text\.notSaved/)
  assert.doesNotMatch(sheet, /'APPROVED'|"APPROVED"|>APPROVED</)
  // Existing readings preserved: visa type, expense parties, other details,
  // composed trip line, embassy line and attachment filenames.
  assert.match(sheet, /f\.visaSingle && text\.single/)
  assert.match(sheet, /f\.visaMultiple && text\.multiple/)
  assert.match(sheet, /paidBy\('travel'\)/)
  assert.match(sheet, /paidBy\('hotel'\)/)
  assert.match(sheet, /f\.travelOther \|\| f\.hotelOther \? f\.otherDetails\.trim\(\)/)
  assert.match(sheet, /text\.via\(f\.travelRoute\.trim\(\)\)/)
  assert.match(sheet, /text\.visaSentTo\(embassy\)/)
  assert.match(sheet, /namesOf\(attachments\)/)
  assert.match(sheet, /f\.visitorName\.trim\(\)/)
  assert.match(sheet, /f\.passportNo\.trim\(\)/)
  assert.match(sheet, /f\.companyName\.trim\(\)/)
  // No invented reference content: no request type, departure date or samples.
  assert.doesNotMatch(sheet, /Intercompany/i)
  assert.doesNotMatch(sheet, /departure/i)
  for (const needle of ['3000003618177', '1234564564', 'Three Cheers', 'image\.png', 'tttttt'])
    assert.doesNotMatch(sheet, new RegExp(needle), `no reference sample: ${needle}`)
  assert.doesNotMatch(css, /#C9A227|navy\s*:/i)
  // Print isolation + accurate page counter, keyed off the cover class.
  assert.match(css, /@page business-visa-request/)
  assert.match(css, /counter\(page\) ' \/ ' counter\(pages\)/)
  assert.match(css, /body:has\(\.zrv-hr-bv-print-cover\)/)
  assert.match(css, /visibility: visible !important/)
  assert.match(css, /display: none !important/)
})

test('sidebar: under Human resources → Letters, behind its switch and VIEW permission', () => {
  const entries = (env, keys) => {
    const set = new Set(keys)
    return authorizedNavigation(
      { status: 'ready', mfaVerified: false, has: (key) => set.has(key) },
      resolveNavigationEntries(registry.entries, env),
    )
      .flatMap((section) => section.items)
      .filter((item) => item.id.startsWith('hr-business-visa'))
  }
  const on = entries({ VITE_FEATURE_HR_BUSINESS_VISA: 'true', DEV: false }, [
    'HR.BUSINESS_VISA_LETTERS:VIEW',
  ])
  assert.deepEqual(
    on.map((item) => [item.id, item.subgroup]),
    [['hr-business-visa', 'hr-letters']],
  )
  assert.deepEqual(entries({ VITE_FEATURE_HR_BUSINESS_VISA: 'true', DEV: false }, []), [])
  assert.deepEqual(entries({ DEV: false }, ['HR.BUSINESS_VISA_LETTERS:VIEW']), [])
})
