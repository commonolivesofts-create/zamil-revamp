// Contract regressions found by the HR recruitment audit (docs/testing/hrms-recruitment-audit.md).
// Mocked client only: no Oracle, no browser storage. Every person is fictional.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHrRecruitmentServices } from '../src/features/hr/recruitment/shared/hrRecruitmentService.js'
import {
  blankInterview,
  interviewPayload,
  SPEC_KEYS,
  COMP_KEYS,
} from '../src/features/hr/recruitment/interview-assessment/interviewModel.js'

const FEATURE = new URL('../src/features/hr/recruitment/', import.meta.url)
const TODAY = '2026-10-28'

// Records every call; `routes` maps "METHOD path" to the response or a function of the call.
function fakeClient(routes) {
  const calls = []
  const handle =
    (method) =>
    async (path, ...rest) => {
      const call = {
        method,
        path,
        body: method === 'POST' || method === 'PUT' ? rest[0] : undefined,
        options: method === 'GET' ? (rest[0] ?? {}) : (rest[1] ?? {}),
      }
      calls.push(call)
      const route = routes[`${method} ${path}`]
      if (route === undefined) throw new Error(`Unexpected ${method} ${path}`)
      return typeof route === 'function' ? route(call) : route
    }
  return {
    calls,
    get: handle('GET'),
    post: handle('POST'),
    put: handle('PUT'),
    delete: handle('DELETE'),
  }
}

const services = (client) => createHrRecruitmentServices({ client })

test('offer detail and report preserve saved completion and actual acceptance as separate statuses', async () => {
  for (const [stored, expected] of [
    ['Incomplete', 'INCOMPLETE'],
    ['Complete', 'DRAFT'], // legacy saved offer
    ['Draft', 'DRAFT'],
    ['Sent', 'SENT'],
    ['Completed', 'COMPLETED'],
    ['Accepted', 'ACCEPTED'],
  ]) {
    const data = {
      headerId: '9',
      employeeName: 'Sample Candidate',
      status: stored,
      offerDate: '2026-10-28',
      creationDate: '2026-10-28T08:00:00.000Z',
      line: {},
    }
    const client = fakeClient({
      'GET /hr/employment-offers/9': { data },
      'GET /hr/employment-offers': { data: [data], pagination: { page: 1, total: 1 } },
    })
    const offers = services(client).offers
    assert.equal((await offers.getById('9')).status, expected)
    assert.equal((await offers.list()).items[0].status, expected)
  }
})

test('recruitment actions send the current status and reason, then reload server progress', async () => {
  const client = fakeClient({
    'POST /hr/requisitions/42/recruitment-status': { data: { requisitionId: '42' } },
    'GET /hr/requisitions/42': {
      data: {
        requisitionId: '42',
        requisitionStatus: 'Approved',
        ticketStatus: 'On Hold',
        recruitmentActions: ['reopen', 'cancel'],
        attachments: [],
      },
    },
  })
  const record = await services(client).requisitions.changeRecruitmentStatus(
    '42',
    'hold',
    'Open',
    'Budget review',
  )
  assert.deepEqual(client.calls[0].body, {
    action: 'hold',
    expectedStatus: 'Open',
    reason: 'Budget review',
  })
  assert.equal(record.ticketStatus, 'On Hold')
  assert.equal(record.status, 'Approved')
  assert.deepEqual(record.recruitmentActions, ['reopen', 'cancel'])
})

test('offer acceptance preserves the entered candidate date across the API contract', async () => {
  const client = fakeClient({
    'POST /hr/employment-offers/9/accept': { data: { headerId: '9', acceptedDate: '2020-01-02' } },
    'GET /hr/employment-offers/9': {
      data: {
        headerId: '9',
        status: 'Accepted',
        offerDate: '2020-01-01',
        acceptedDate: '2020-01-02',
        employeeName: 'Example Candidate',
        reqNo: '42',
        line: {},
      },
    },
  })
  const record = await services(client).offers.accept('9', '2020-01-02', 'Candidate signed')
  assert.deepEqual(client.calls[0].body, { acceptedDate: '2020-01-02', reason: 'Candidate signed' })
  assert.equal(record.acceptedDate, '2020-01-02')
  assert.equal(record.status, 'ACCEPTED')
})
const ratingSection = (count, ratePrefix, remarkPrefix) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => [
      [`${ratePrefix}${index + 1}`, '4'],
      [`${remarkPrefix}${index + 1}`, '-'],
    ]).flat(),
  )

const INTERVIEW = Object.freeze({
  headerId: '700',
  intNo: 'IPP-0700',
  status: 'Incomplete',
  positionName: 'Quality Inspector',
  requisitionNo: 'PR-100',
  interviewDate: '28-Oct-26',
  division: 'Food',
  joining: null,
  interviewTime: '10:00',
  interviewType: 'Personal',
  candidateName: 'Test Applicant A',
  age: 30,
  nationality: 'Testland',
  materialStatus: 'Single',
  location: 'Test City',
  secondaryEducation: 'Degree',
  secondaryEducationChk: 'Yes',
  major: 'Testing',
  currentEmployer: 'Sample Co',
  lastPositionHeld: 'Inspector',
  relevantYearsExperience: 4,
  expSalBasic: null,
  expSalTotal: null,
  curSalBasic: null,
  curSalTotal: null,
  personalSpec: {
    ...ratingSection(SPEC_KEYS.length, 'rate', 'remark'),
    remarks: '-',
  },
  jobCompetency: {
    ...ratingSection(COMP_KEYS.length, 'cRating', 'cRemark'),
    cRemarks: '-',
    sumStrength: '-',
    sumWeekness: '-',
  },
  evaluation: {
    status: 'Passed',
    adminManager: 'Sample Manager A',
    managningDirector: 'Sample Director A',
    hrRep: 'Sample HR Rep A',
    deptRep: '-',
    comment: '-',
  },
  attribute3: '300000003618177',
  interviewedBy: 'Sample Interviewer A',
  interviewedBy2: '-',
  interviewedBy3: '-',
  updatedAt: '2026-10-28T08:00:00.000Z',
})

test('interview save sends the required position name and the admin manager entered on the form', async () => {
  const client = fakeClient({
    'POST /hr/interview-assessments': { data: { headerId: '700', intNo: '300000003618177-700' } },
  })
  const rated = (keys) => Object.fromEntries(keys.map((key) => [key, { rating: 4, remark: '' }]))
  const form = {
    ...blankInterview(TODAY),
    requisitionNumber: 'PR-100',
    divisionCode: 'Food',
    interviewTypeCode: 'Personal',
    candidateName: 'Test Applicant A',
    payroll: '300000003618177',
    spec: rated(SPEC_KEYS),
    comp: rated(COMP_KEYS),
    outcome: 'PASSED',
    adminManagerName: 'Sample Manager A',
  }
  const saved = await services(client).interviews.save(null, {
    ...interviewPayload(form),
    positionTitle: 'Quality Inspector',
  })
  assert.equal(client.calls.length, 1, 'a confirmed POST must not depend on a follow-up GET')
  assert.equal(saved.assessmentId, '700')
  assert.equal(saved.assessmentNumber, '300000003618177-700')
  assert.equal(saved.candidateName, 'Test Applicant A')
  assert.equal(saved.adminManagerName, 'Sample Manager A')
  const body = client.calls[0].body
  assert.equal(body.positionName, 'Quality Inspector')
  assert.equal(body.division, 'PKG', 'the legacy Food value is written using its current code')
  assert.equal(body.evaluation.adminManager, 'Sample Manager A')
})

test('interview records keep the managing director and HR representative so an update does not blank them', async () => {
  const client = fakeClient({
    'GET /hr/interview-assessments/700': { data: INTERVIEW },
  })
  const record = await services(client).interviews.getById('700')
  assert.equal(record.positionTitle, 'Quality Inspector')
  assert.equal(record.managingDirector, 'Sample Director A')
  assert.equal(record.hrRepresentative, 'Sample HR Rep A')
  assert.equal(record.adminManagerName, 'Sample Manager A')
  assert.equal(record.divisionCode, 'PKG')
  assert.equal(record.maritalStatusCode, 'Single')
})

test('legacy interview detail values are read instead of failing the whole assessment', async () => {
  const client = fakeClient({
    'GET /hr/interview-assessments/700': {
      data: {
        ...INTERVIEW,
        createdAt: undefined,
        updatedAt: null,
        division: 'الغذاء',
        interviewType: 'Personal Interview',
        materialStatus: 'أعزب',
        secondaryEducationChk: 'نعم',
        expSalBasic: '4500',
        curSalTotal: '6000',
        relevantYearsExperience: '4',
      },
    },
  })
  const record = await services(client).interviews.getById('700')
  assert.equal(
    record.divisionCode,
    null,
    "legacy text that is not today's code reads as blank, not an error",
  )
  assert.equal(record.interviewTypeCode, null)
  assert.equal(record.maritalStatusCode, null)
  assert.equal(record.certificateCheckedCode, null)
  assert.equal(record.expectedBasic, 4500, 'numeric legacy strings become numbers')
  assert.equal(record.currentTotal, 6000)
  assert.equal(record.relevantExperienceYears, 4)
  assert.equal(record.updatedAt, null, 'missing audit timestamps do not fail the record')
})

test('interview report rows include score totals and strengths for suggestions without detail requests', async () => {
  const client = fakeClient({
    'GET /hr/interview-assessments': {
      data: [
        {
          headerId: '700',
          intNo: 'IPP-0700',
          headerStatus: 'Approved',
          evaluationStatus: 'Passed',
          candidateName: 'Test Applicant A',
          positionName: 'Quality Inspector',
          requisitionNo: 'PR-100',
          interviewDate: '28-Oct-26',
          creationDate: '2026-10-28',
          personalSpecTotal: 34,
          jobCompetencyTotal: 26,
          strengths: 'Clear communication',
          weakness: 'Limited shift experience',
        },
      ],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    },
  })
  const result = await services(client).interviews.list({
    status: 'Approved',
    evaluationStatus: 'Passed',
  })
  assert.equal(result.items[0].personalSpecTotal, 34)
  assert.equal(result.items[0].jobCompetencyTotal, 26)
  assert.equal(result.items[0].strengths, 'Clear communication')
  assert.equal(result.items[0].weakness, 'Limited shift experience')
  assert.equal(
    client.calls.length,
    1,
    'suggestion data is available in the report listing; no per-assessment calls are needed',
  )
})

test('the interview page passes the derived position and remark limits match the backend', async () => {
  const page = await readFile(new URL('interview-assessment/InterviewPage.jsx', FEATURE), 'utf8')
  assert.match(page, /\.\.\.interviewPayload\(form\), positionTitle: position/)
  assert.doesNotMatch(page, /maxLength=\{1000\}/)
})

const PROBATION = Object.freeze({
  headerId: '41',
  requestStatus: 'DRAFT',
  formDate: '28-Oct-26',
  evaluationPeriod: 'Q4',
  formType: 'Staff',
  empId: '9001',
  employeeNumber: 'E-9001',
  employeeName: 'Sample Employee 001',
  jobTitle: 'Clerk',
  grade: 3,
  department: 'Testing',
  fromDate: '01-Aug-26',
  toDate: '28-Oct-26',
  comment: '-',
  comments: '-',
  totalRating: 4,
  lines: [
    { lineId: '1', param: 'Attendance', paramAr: '-', rating: 4 },
    { lineId: '2', param: 'Teamwork', paramAr: '-', rating: 0 },
  ],
})

test('probation reads a stored 0 as not rated; a new evaluation omits blank ratings (stored 0)', async () => {
  const client = fakeClient({
    'GET /hr/probation-evaluations/41': { data: PROBATION },
    'POST /hr/probation-evaluations': { data: { headerId: '41' } },
  })
  const service = services(client).probations
  const record = await service.getById('41')
  assert.deepEqual(
    record.lines.map((line) => line.rating),
    [4, ''],
  )
  await service.save(null, { ...record, lines: record.lines })
  const lines = client.calls.find((call) => call.method === 'POST').body.lines
  assert.deepEqual(
    lines,
    [{ rating: 4 }, {}],
    'the backend accepts only 1–5 and defaults an omitted rating to 0',
  )
})

test('probation lookups load form types and requestor; employees are searched on the API as you type', async () => {
  const client = fakeClient({
    'GET /hr/probation-evaluations/lookups/form-types': {
      data: { formTypes: ['Staff', 'Worker'] },
    },
    'GET /hr/probation-evaluations/lookups/employees': {
      data: [
        {
          hierarchyLevel: 2,
          userId: null,
          employeeNumber: '9001',
          fullName: 'Sample Employee 001',
        },
      ],
    },
    'GET /hr/probation-evaluations/lookups/requestor': {
      data: { fullName: 'Sample HR Head A' },
    },
  })
  const signal = new AbortController().signal
  const service = services(client).probations
  const lookups = await service.getLookups({ signal })
  assert.deepEqual(
    lookups.probation.formTypes.map((type) => type.code),
    ['Staff', 'Worker'],
  )
  assert.equal('employees' in lookups, false, 'not preloaded')
  assert.ok(client.calls.every((call) => call.options.signal === signal))
  assert.deepEqual(
    client.calls.map((call) => call.path),
    ['/hr/probation-evaluations/lookups/form-types', '/hr/probation-evaluations/lookups/requestor'],
  )

  const found = await service.searchEmployees('  sam ', { signal })
  const blank = await service.searchEmployees('', { signal })
  const [typed, opened] = client.calls.slice(2)
  assert.deepEqual(typed.options.params, { search: 'sam' }, 'trimmed term sent to the API')
  assert.equal(opened.options.params, undefined, 'blank search lists the hierarchy')
  assert.deepEqual(
    [found.items[0].name, found.items[0].employeeNumber, blank.items.length],
    ['Sample Employee 001', '9001', 1],
  )
})

const ORIENTATION_EMPLOYEE = Object.freeze({
  employeeId: '9002',
  employeeNumber: 'E-9002',
  name: 'Sample Employee 002',
  employmentType: 'Staff',
  startDate: '',
  section: 'Testing',
  division: 'Food',
  position: 'Clerk',
  grade: '',
  departmentName: 'Testing',
})
const ORIENTATION = Object.freeze({
  headerId: '55',
  reference: 'ORT-55',
  status: 'Draft',
  flag: 'Y',
  personId: '9002',
  empNo: 'E-9002',
  empname: 'Sample Employee 002',
  type: 'Staff',
  startDate: null,
  section: 'Testing',
  division: 'Food',
  position: 'Clerk',
  fromOrient: '2026-11-01',
  toOrient: '2026-11-01',
  orientationBy: 'Sample HR Head A',
  createdAt: '2026-10-28T08:00:00.000Z',
  lines: [
    {
      lineId: '1',
      department: 'HR',
      departmentHead: 'Sample HR Head A',
      fromDate: '2026-11-01',
      toDate: '2026-11-01',
      orientationDays: 1,
      timeFrom: '08:00',
      timeTo: '10:00',
      orientationPeriod: '2.00 Hrs',
      remarks: '-',
    },
  ],
})

test('orientation save omits an unknown joining date and lets the server recompute the period', async () => {
  const client = fakeClient({
    'PUT /hr/orientation-trainings/55': { data: { headerId: '55' } },
    'GET /hr/orientation-trainings/55': { data: ORIENTATION },
  })
  await services(client).orientations.save('55', {
    employee: ORIENTATION_EMPLOYEE,
    fromOrient: '2026-11-01',
    toOrient: '2026-11-01',
    orientationBy: '',
    flag: 'Y',
    lines: [{ ...ORIENTATION.lines[0], timeTo: '12:00' }],
  })
  const body = client.calls[0].body
  assert.equal('startDate' in body, false, 'Joi rejects an empty startDate')
  assert.equal(
    'orientationPeriod' in body.lines[0],
    false,
    'the server always computes the period from the times (legacy Orientation Time)',
  )
})

test('orientation lookups load employees and managers from the API and the page forwards the abort signal', async () => {
  const client = fakeClient({
    'GET /hr/orientation-trainings/lookups/employees': {
      data: [
        {
          personId: '9002',
          empNo: 'E-9002',
          fullName: 'Sample Employee 002',
          empType: 'Staff',
        },
      ],
    },
    'GET /hr/orientation-trainings/lookups/managers': {
      data: [{ fullName: 'Sample HR Head A', empNo: 'E-9100' }],
    },
  })
  const signal = new AbortController().signal
  const lookups = await services(client).orientations.getLookups({ signal })
  assert.equal(lookups.employees[0].employeeNumber, 'E-9002')
  assert.equal(lookups.managers[0].name, 'Sample HR Head A')
  assert.ok(client.calls.every((call) => call.options.signal === signal))
  const page = await readFile(new URL('orientation-training/OrientationPage.jsx', FEATURE), 'utf8')
  assert.match(page, /loadLookups=\{\(signal\) => service\.getLookups\(\{ signal \}\)\}/)
})

test('requisition list converts the legacy creation date and the budget lookup sends a trimmed name', async () => {
  const client = fakeClient({
    'GET /hr/requisitions': {
      data: [
        {
          requisitionId: '100020',
          requisitionNumber: 'PR-100',
          requisitionStatus: 'Draft',
          jobName: 'Inspector',
          deptName: 'Quality',
          creationDate: '28-Oct-26',
          lastUpdateDate: null,
        },
      ],
      pagination: {
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
        hasNextPage: false,
      },
    },
  })
  const { items } = await services(client).requisitions.list()
  assert.equal(items[0].updatedAt, '2026-10-28')
  assert.ok(!Number.isNaN(Date.parse(items[0].updatedAt)))
  const page = await readFile(new URL('personnel-requisition/RequisitionPage.jsx', FEATURE), 'utf8')
  assert.match(page, /const budgetName = form\.replacementFor\.trim\(\)/)
})

test('interview lookups load nationalities, requisitions, interviewers and named payroll units from the API', async () => {
  const client = fakeClient({
    'GET /hr/interview-assessments/lookups/nationalities': {
      data: ['Testland'],
    },
    'GET /hr/interview-assessments/lookups/requisitions': {
      data: [{ requisitionNumber: 'PR-100', jobName: 'Quality Inspector' }],
    },
    'GET /hr/interview-assessments/lookups/employees': {
      data: ['Sample Interviewer A'],
    },
    'GET /hr/interview-assessments/lookups/payroll-units': {
      data: [
        { code: '300000003618177', name: 'AAP BU' },
        { code: '300000003618190', name: 'PKG BU' },
      ],
    },
    'GET /hr/interview-assessments/lookups/candidate-sources': {
      data: [
        { code: 'DIRECT_APPLICATION', name: 'Direct application' },
        { code: 'EMPLOYEE_REFERRAL', name: 'Employee referral' },
        { code: 'JOB_BOARD', name: 'Job board' },
        { code: 'LINKEDIN', name: 'LinkedIn' },
        { code: 'BAYT', name: 'Bayt' },
        { code: 'NAUKRIGULF', name: 'Naukrigulf' },
        { code: 'RECRUITMENT_AGENCY', name: 'Recruitment agency' },
        { code: 'WALK_IN', name: 'Walk-in' },
        { code: 'CAMPUS_JOB_FAIR', name: 'Campus/job fair' },
        { code: 'INTERNAL_MOBILITY', name: 'Internal mobility' },
        { code: 'OTHER', name: 'Other' },
      ],
    },
  })
  const signal = new AbortController().signal
  const lookups = await services(client).interviews.getLookups({ signal })
  assert.deepEqual(
    lookups.payrollBusinessUnits.map((unit) => unit.name),
    ['AAP BU', 'PKG BU'],
  )
  assert.deepEqual(lookups.divisions, [
    { code: 'AAP', name: 'AAP' },
    { code: 'PKG', name: 'PKG' },
  ])
  assert.deepEqual(lookups.nationalities, ['Testland'])
  assert.equal(lookups.requisitions[0].requisitionNumber, 'PR-100')
  assert.deepEqual(lookups.employees, ['Sample Interviewer A'])
  assert.deepEqual(lookups.candidateSources, [
    { code: 'DIRECT_APPLICATION', name: 'Direct application' },
    { code: 'EMPLOYEE_REFERRAL', name: 'Employee referral' },
    { code: 'JOB_BOARD', name: 'Job board' },
    { code: 'LINKEDIN', name: 'LinkedIn' },
    { code: 'BAYT', name: 'Bayt' },
    { code: 'NAUKRIGULF', name: 'Naukrigulf' },
    { code: 'RECRUITMENT_AGENCY', name: 'Recruitment agency' },
    { code: 'WALK_IN', name: 'Walk-in' },
    { code: 'CAMPUS_JOB_FAIR', name: 'Campus/job fair' },
    { code: 'INTERNAL_MOBILITY', name: 'Internal mobility' },
    { code: 'OTHER', name: 'Other' },
  ])
  assert.deepEqual(lookups.lookupErrors, [])
  assert.ok(client.calls.every((call) => call.options.signal === signal))
})

test('interview lookups report each failed lookup and still return the others', async () => {
  const client = fakeClient({
    'GET /hr/interview-assessments/lookups/nationalities': () => {
      throw new Error('offline')
    },
    'GET /hr/interview-assessments/lookups/requisitions': { data: [] },
    'GET /hr/interview-assessments/lookups/employees': {
      data: { unexpected: true },
    },
    'GET /hr/interview-assessments/lookups/payroll-units': {
      data: [{ code: '300000003618177', name: 'AAP BU' }],
    },
    'GET /hr/interview-assessments/lookups/candidate-sources': { data: [] },
  })
  const lookups = await services(client).interviews.getLookups()
  assert.deepEqual([...lookups.lookupErrors], ['nationalities', 'employees'])
  assert.equal(lookups.payrollBusinessUnits.length, 1)
})

test('offer lookups load candidates, titles, business units and every allowance type from the API', async () => {
  const allowanceTypes = []
  const client = fakeClient({
    'GET /hr/employment-offers/lookups/candidates': {
      data: [
        {
          headerId: '700',
          intNo: 'IPP-0700',
          candidateName: 'Test Applicant A',
          positionName: 'Quality Inspector',
          requisitionNo: 'PR-100',
        },
      ],
    },
    'GET /hr/employment-offers/lookups/titles': {
      data: [{ meaning: 'Mr.', description: 'السيد' }],
    },
    'GET /hr/employment-offers/lookups/business-units': {
      data: { businessUnits: ['300000003618177'] },
    },
    'GET /hr/employment-offers/lookups/allowances': (call) => {
      allowanceTypes.push(call.options.params.type)
      return {
        data: [{ meaning: `${call.options.params.type} option`, description: '-' }],
      }
    },
  })
  const lookups = await services(client).offers.getLookups()
  assert.equal(lookups.candidates[0].candidateName, 'Test Applicant A')
  assert.equal(lookups.titles[0].meaning, 'Mr.')
  assert.deepEqual([...lookups.businessUnits], ['300000003618177'])
  assert.deepEqual(allowanceTypes.sort(), [
    'annual-vacation',
    'contract-period',
    'housing',
    'medical',
    'ticket',
    'transportation',
  ])
  assert.equal(lookups.allowances.housing[0].meaning, 'housing option')
  assert.equal(lookups.allowances.housing[0].description, '')
  assert.deepEqual(lookups.lookupErrors, [])
})

test('offer lookups mark an invalid business-unit response and a failed allowance as lookup errors', async () => {
  const client = fakeClient({
    'GET /hr/employment-offers/lookups/candidates': { data: [] },
    'GET /hr/employment-offers/lookups/titles': { data: [] },
    'GET /hr/employment-offers/lookups/business-units': { data: [] },
    'GET /hr/employment-offers/lookups/allowances': (call) => {
      if (call.options.params.type === 'medical') throw new Error('offline')
      return { data: [] }
    },
  })
  const lookups = await services(client).offers.getLookups()
  assert.deepEqual([...lookups.lookupErrors], ['businessUnits', 'allowance:medical'])
})

test('requisition capabilities come from the server and the form has no status editor', async () => {
  const routes = (canManageTicket) =>
    fakeClient({
      'GET /hr/requisitions/lookups/job-titles': { data: [] },
      'GET /hr/requisitions/lookups/departments': { data: [] },
      'GET /hr/requisitions/lookups/requestor': {
        data: { fullName: 'Sample Employee 001' },
      },
      'GET /hr/requisitions/lookups/replacement-for': { data: [] },
      'GET /hr/requisitions/lookups/capabilities':
        canManageTicket === undefined
          ? () => {
              throw new Error('offline')
            }
          : { data: { canManageTicket } },
    })
  assert.equal(
    (await services(routes(true)).requisitions.getLookups()).capabilities.canManageTicket,
    true,
  )
  assert.equal(
    (await services(routes(false)).requisitions.getLookups()).capabilities.canManageTicket,
    false,
  )
  const failed = await services(routes(undefined)).requisitions.getLookups()
  assert.equal(failed.capabilities.canManageTicket, false, 'hidden unless the backend confirms')
  assert.equal(
    failed.lookupErrors.includes('capabilities'),
    false,
    'optional capabilities do not block form options',
  )
  const page = await readFile(new URL('personnel-requisition/RequisitionPage.jsx', FEATURE), 'utf8')
  assert.doesNotMatch(page, /<SegmentedStatus|ticketStatusChanged/)
})

test('the recruitment loader and employee picker have no demo-only lookup or employee-search defaults', async () => {
  const loader = await readFile(new URL('shared/components/RecruitmentLoader.jsx', FEATURE), 'utf8')
  const picker = await readFile(new URL('shared/components/EmployeePicker.jsx', FEATURE), 'utf8')
  assert.match(loader, /param,\s*load,\s*loadLookups,\s*demo\s*=\s*false,/)
  assert.doesNotMatch(loader + picker, /hrRecruitmentServices/)
  assert.equal('employees' in services(fakeClient({})), false)
})

// The Oracle RBAC catalogue (XX_ZRV_APP_MODULES / XX_ZRV_RESOURCES on TEST, 2026-10-31) is the
// source of these names; descriptions are NULL there, so the registry sends none. A mismatch is a
// CONFLICT in `npm run db:rbac-register` and blocks registering child permissions.
test('HR registry modules and resources match the Oracle catalogue exactly', async () => {
  const { registeredModules } = await import('../src/config/registry/index.js')
  const byCode = Object.fromEntries(registeredModules.map((module) => [module.code, module]))
  const expected = {
    HR: [
      0,
      {
        REQUISITIONS: 'Personal Requisitions',
        INTERVIEW_ASSESSMENTS: 'Interview Assessments',
        EMPLOYMENT_OFFERS: 'Employment Offers',
        TRANSFER_REQUESTS: 'Transfer Request Form',
        PERSONNEL_RECORD_CHANGES: 'Personnel Record Change',
        CONTRACTOR_EMPLOYEES: 'Employee report',
        EMPLOYEE_REPORT: 'Employee report',
        PROBATION_EVALUATIONS: 'Probation Evaluation Form',
        ORIENTATION_TRAININGS: 'Orientation Training Form',
      },
      'Human Resources',
    ],
  }
  for (const [code, [displayOrder, resources, name]] of Object.entries(expected)) {
    const module = byCode[code]
    assert.equal(module.name, name, code)
    assert.equal(module.displayOrder, displayOrder, `${code} display order`)
    assert.equal(module.description, undefined, `${code} description (NULL in Oracle)`)
    for (const [resourceCode, resourceName] of Object.entries(resources)) {
      const resource = module.resources.find((item) => item.code === resourceCode)
      assert.equal(resource.name, resourceName, `${code}.${resourceCode}`)
      assert.equal(resource.description, undefined, `${code}.${resourceCode} description`)
    }
  }
  const orientation = byCode.HR.resources.find((item) => item.code === 'ORIENTATION_TRAININGS')
  assert.ok(orientation.actions.includes('MANAGE_LINES'))
  const employeeReport = byCode.HR.resources.find((item) => item.code === 'EMPLOYEE_REPORT')
  assert.deepEqual([...employeeReport.actions], ['VIEW'], 'the report is read-only')
})
