// Project Charter (ZPI.IMS.FM.13) and the employee survey reports: contracts,
// request bodies, client validation, the services' requests, the sidebar
// entries by switch and permission, and source rules. Mocked: a recording
// client stands in for the API; no network, no Oracle.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { authorizedNavigation, resolveNavigationEntries } from '../src/config/appNavigation.js'
import { registry } from '../src/config/registry/index.js'
import {
  charterBody,
  readCharterPage,
  readCharterRecord,
} from '../src/features/hr/employee-services/project-charter/charterContract.js'
import {
  MILESTONES,
  blankCharter,
  isCharterEditable,
  scheduleProgress,
  validateCharter,
} from '../src/features/hr/employee-services/project-charter/charterModel.js'
import { createCharterService } from '../src/features/hr/employee-services/project-charter/charterService.js'
import {
  ALL,
  createSurveyService,
  readChart,
  readDistribution,
} from '../src/features/hr/employee-services/employee-survey/surveyService.js'

const ready = (keys) => {
  const set = new Set(keys)
  return { status: 'ready', mfaVerified: false, has: (key) => set.has(key) }
}
const recorder = (respond) => {
  const calls = []
  const call =
    (method) =>
    async (path, ...rest) => {
      const options = method === 'GET' ? (rest[0] ?? {}) : (rest[1] ?? {})
      calls.push({
        method,
        path,
        params: options.params,
        body: method === 'GET' ? undefined : rest[0],
      })
      return { data: respond(method, path, rest[0]) }
    }
  return { calls, client: { get: call('GET'), post: call('POST'), put: call('PUT') } }
}

const CHARTER = {
  headerId: '12',
  ideaId: '77',
  ideaNum: 'ID-1',
  projectName: 'Line automation',
  projectManager: 'Manager A',
  businessUnit: 'BU',
  expectedStartDate: '2026-12-01',
  expectedEndDate: '2027-03-31',
  purpose: 'Purpose',
  expectedDeliverables: 'Deliverables',
  processOwner: null,
  creationDate: '2026-11-04',
  status: 'Pending',
  rewardExists: false,
  milestones: {
    formProjectTeam: { start: true, complete: true },
    definePhase: { start: true, complete: false },
  },
}

function validCharter() {
  return {
    ...blankCharter('Preparer'),
    ideaId: '77',
    projectManager: 'Manager A',
    expectedStartDate: '2026-12-01',
    expectedEndDate: '2027-03-31',
    purpose: ' Purpose ',
    expectedDeliverables: 'Deliverables',
  }
}

test('charter: records keep all seven milestones, blank text and Pending as the only editable state', () => {
  const record = readCharterRecord(CHARTER)
  assert.equal(record.charterId, '12')
  assert.equal(record.processOwner, '')
  assert.deepEqual(
    Object.keys(record.milestones),
    MILESTONES.map((item) => item.key),
  )
  assert.deepEqual(record.milestones.finalizePlan, { start: false, complete: false })
  assert.deepEqual(scheduleProgress(record.milestones), { started: 2, completed: 1, total: 7 })
  assert.deepEqual(['Pending', 'Approved', ''].map(isCharterEditable), [true, false, false])
  assert.throws(() => readCharterRecord({ headerId: 'x' }), { code: 'INVALID_RESPONSE' })
  assert.equal(
    readCharterPage({ items: [CHARTER], page: 1, pageSize: 20, total: 1 }).pagination.total,
    1,
  )
})

test('charter: validation mirrors the server; the idea is sent on create only', () => {
  assert.deepEqual(validateCharter(validCharter(), { isNew: true }), [])
  const fields = (form, isNew = true) =>
    validateCharter(form, { isNew }).map((problem) => problem.field)
  assert.deepEqual(fields(blankCharter()), [
    'ideaId',
    'projectManager',
    'expectedStartDate',
    'expectedEndDate',
    'purpose',
    'expectedDeliverables',
  ])
  assert.deepEqual(
    fields({ ...blankCharter(), ideaId: '' }, false).includes('ideaId'),
    false,
    'an existing charter keeps its idea',
  )
  assert.deepEqual(fields({ ...validCharter(), expectedEndDate: '2026-11-30' }), [
    'expectedEndDate',
  ])
  assert.deepEqual(fields({ ...validCharter(), processOwner: 'x'.repeat(241) }), ['processOwner'])

  const created = charterBody(validCharter(), { isNew: true })
  assert.equal(created.ideaId, '77')
  assert.equal(created.purpose, 'Purpose')
  assert.equal(created.preparedBy, 'Preparer')
  assert.equal(Object.keys(created.milestones).length, 7)
  const updated = charterBody(validCharter(), { isNew: false })
  assert.equal('ideaId' in updated, false)
  for (const key of ['status', 'projectName', 'businessUnit', 'creationDate', 'ideaNum'])
    assert.equal(key in created, false, `${key} is a server value`)
})

test('charter service: lookups, list filters, create and update return the stored charter', async () => {
  const { calls, client } = recorder((method, path) => {
    if (path === '/projects/charters/lookups/ideas')
      return [{ ideaId: '77', ideaNum: 'ID-1', title: 'Line automation' }]
    if (path === '/projects/charters/lookups/employees')
      return [{ empNo: '1001', fullName: 'Manager A', jobTitle: 'Engineer' }]
    if (path === '/projects/charters')
      return method === 'GET' ? { items: [], page: 1, pageSize: 20, total: 0 } : CHARTER
    if (path === '/projects/charters/12') return CHARTER
    throw new Error(`unexpected ${method} ${path}`)
  })
  const service = createCharterService({ client })
  assert.equal((await service.getLookups()).ideas[0].ideaNum, 'ID-1')
  assert.equal((await service.searchEmployees(' man '))[0].name, 'Manager A')
  assert.deepEqual(calls.at(-1).params, { q: 'man', pageSize: 20 })
  await service.list({ page: 1, pageSize: 20, q: '', createdFrom: '2026-01-01' })
  assert.deepEqual(calls.at(-1).params, { page: 1, pageSize: 20, createdFrom: '2026-01-01' })
  assert.equal((await service.save(null, validCharter())).charterId, '12')
  assert.deepEqual(
    [calls.at(-1).method, calls.at(-1).path, calls.at(-1).body.ideaId],
    ['POST', '/projects/charters', '77'],
  )
  await service.save('12', validCharter())
  assert.deepEqual(
    [calls.at(-1).method, calls.at(-1).path, 'ideaId' in calls.at(-1).body],
    ['PUT', '/projects/charters/12', false],
  )
})

test('survey: charts read as per-group answer rows; "All" is sent for every unset filter', async () => {
  const chart = readChart({
    categories: ['20-29'],
    series: [
      { name: 'Agree', data: [60] },
      { name: 'Strongly Agree', data: [20] },
      { name: 'Disagree', data: [15] },
      { name: 'Strongly Disagree', data: [5] },
    ],
  })
  assert.deepEqual(
    chart.rows,
    [{ label: '20-29', values: [20, 60, 15, 5] }],
    'values in Strongly Agree → Strongly Disagree order',
  )
  const result = readDistribution({
    has_data: true,
    scoreSummary: {
      agree: 50,
      totalCount: 4,
      weightedScore: 3.5,
      weightedPercent: 70,
      scoringDirection: 'reverse',
    },
    charts: {},
  })
  assert.equal(result.score.reverse, true)
  assert.deepEqual(result.charts.age.chart.rows, [])
  assert.throws(() => readDistribution({}), { code: 'INVALID_RESPONSE' })

  const { calls, client } = recorder((method, path) => {
    if (path === '/survey/reports/distribution')
      return { has_data: false, scoreSummary: {}, charts: {} }
    if (path === '/survey/responses')
      return {
        items: [
          { headerId: 5, ageBand: '30-39', submittedAt: '2026-11-03T08:00:00.000Z', year: 2026 },
        ],
        page: 1,
        pageSize: 20,
        total: 1,
      }
    throw new Error(`unexpected ${method} ${path}`)
  })
  const service = createSurveyService({ client })
  await service.distribution('relation_1', { age: '30-39', jobLevel: '' })
  assert.deepEqual(calls.at(-1).body, {
    question_key: 'relation_1',
    age: '30-39',
    job_level: ALL,
    department: ALL,
    experience: ALL,
  })
  const page = await service.list({ page: 1, pageSize: 20, year: '2026', age: '' })
  assert.deepEqual(calls.at(-1).params, { page: 1, pageSize: 20, year: '2026' })
  assert.deepEqual(
    [page.items[0].responseId, page.items[0].submittedAt, page.items[0].year],
    ['5', '2026-11-03', '2026'],
  )
})

test('survey report: empty and failed resources have visible states and retry controls', async () => {
  const report = await readFile(
    new URL('../src/features/hr/reports/survey-report/SurveyReportPage.jsx', import.meta.url),
    'utf8',
  )
  assert.match(report, /No survey questions are available\./)
  assert.match(report, /@\/styles\/hr-employee-services-forms\.css/)
  assert.match(report, /initialResources\.find\(\(resource\) => resource\.status === 'error'\)/)
  assert.match(report, /'report filters'/)
  assert.match(report, /disabled=\{!optionsReady\}/)
  assert.match(report, /label="question filters"/)
  assert.match(report, /No responses for this selection\./)
  assert.match(report, /resource=\{category\}/)
})

test('survey report: demographic breakdown renders grouped percentage bar charts for age, job, department and experience', async () => {
  const report = await readFile(
    new URL('../src/features/hr/reports/survey-report/SurveyReportPage.jsx', import.meta.url),
    'utf8',
  )
  const css = await readFile(new URL('../src/styles/hr-survey-report.css', import.meta.url), 'utf8')
  for (const title of ['By age', 'By job level', 'By department', 'By experience']) {
    assert.ok(report.includes(`'${title}'`), title)
  }
  assert.match(report, /export function GroupedBarChart/)
  assert.match(report, /<GroupedBarChart chart=\{entry\.chart\}/)
  assert.match(report, /\[100, 80, 60, 40, 20, 0\]/)
  assert.match(report, /toFixed\(1\)/)
  assert.match(report, /CHART_SERIES\.map\(\(series\) =>/)
  assert.doesNotMatch(report, /\{clamped > 0 &&/)
  assert.match(css, /\.zrv-hr-sv-chart__groups/)
  assert.match(css, /\.zrv-hr-sv-col__fill/)
  assert.match(css, /\.zrv-hr-sv-col__val/)
})

test('sidebar: charter (Employee Services) and survey report (Reports) need their switch AND VIEW', () => {
  const ids = (env, keys) =>
    authorizedNavigation(ready(keys), resolveNavigationEntries(registry.entries, env))
      .flatMap((section) => section.items)
      .map((item) => item.id)
      .filter((id) => id.startsWith('hr-charter') || id.startsWith('hr-survey'))
  const on = {
    VITE_FEATURE_HR_PROJECT_CHARTER: 'true',
    VITE_FEATURE_HR_SURVEY_REPORT: 'true',
    DEV: false,
  }
  assert.deepEqual(ids(on, ['HR.PROJECT_CHARTERS:VIEW', 'HR.SURVEY_REPORTS:VIEW']), [
    'hr-survey-report',
    'hr-charter',
    'hr-survey-form',
  ])
  // The survey form is anonymous: any signed-in user sees it, without VIEW.
  assert.deepEqual(ids(on, []), ['hr-survey-form'])
  assert.deepEqual(
    ids({ DEV: false }, ['HR.PROJECT_CHARTERS:VIEW', 'HR.SURVEY_REPORTS:VIEW']),
    [],
    'unset is off in production builds',
  )
  const entry = (id) => registry.entries.find((item) => item.id === id)
  assert.deepEqual(
    [entry('hr-charter').subgroup, entry('hr-survey-report').subgroup],
    ['hr-employee-services', 'hr-reports'],
  )
})

test('source: live APIs only, no browser storage, routed', async () => {
  for (const folder of [
    'employee-services/project-charter',
    'employee-services/employee-survey',
    'reports/survey-report',
  ]) {
    const dir = new URL(`../src/features/hr/${folder}/`, import.meta.url)
    for (const file of await readdir(dir)) {
      const source = await readFile(new URL(file, dir), 'utf8')
      assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB/, file)
      assert.doesNotMatch(source, /\/demo\/|DemoClient|DemoData/, `${file}: no demo data`)
    }
  }
  const router = await readFile(new URL('../src/app/router.jsx', import.meta.url), 'utf8')
  for (const path of [
    'hr/talent-management/project-charter',
    'hr/talent-management/project-charter/report',
    'hr/talent-management/project-charter/:charterId',
    'hr/reports/survey',
    'hr/reports/survey/responses',
  ]) {
    assert.ok(router.includes(`path: '${path}'`), path)
  }
})

test('charter form: the manager is the shared employee dropdown and the Idea heading is not duplicated', async () => {
  const page = (
    await readFile(
      new URL(
        '../src/features/hr/employee-services/project-charter/CharterPage.jsx',
        import.meta.url,
      ),
      'utf8',
    )
  ).replace(/\s+/g, ' ')
  assert.match(page, /<EmployeePicker id="pc-projectManager"/)
  assert.match(page, /searchService=\{searchManagers\}/)
  assert.doesNotMatch(page, /NameSuggest|<h3[^>]*>Idea<\/h3>/)
  assert.doesNotMatch(page, /Choose an approved idea, then set the manager/)
})

test('survey form: meta groups questions by section and submit sends an anonymous response', async () => {
  const { calls, client } = recorder((method, path) => {
    if (method === 'GET' && path === '/survey/meta')
      return {
        sections: [
          { key: 'relation', title: { en: 'Relationship', ar: 'العلاقة' } },
          { key: 'teamwork', title: { en: 'Teamwork', ar: 'العمل الجماعي' } },
        ],
        questions: [
          { key: 'relation_1', section: 'relation', text: { en: 'Q1', ar: 'س1' } },
          { key: 'teamwork_1', section: 'teamwork', text: { en: 'Q2', ar: 'س2' } },
        ],
      }
    if (method === 'POST' && path === '/survey/responses') return { headerId: 1001, lineCount: 29 }
    throw new Error(`unexpected ${method} ${path}`)
  })
  const service = createSurveyService({ client })
  const meta = await service.meta()
  assert.equal(meta.questionCount, 2)
  assert.deepEqual(
    meta.sections.map((section) => [section.key, section.questions.map((q) => q.key)]),
    [
      ['relation', ['relation_1']],
      ['teamwork', ['teamwork_1']],
    ],
  )
  const result = await service.submit({
    language: 'ar',
    demographics: { age: '20-29', jobLevel: 'Engineer', department: 'IT', experience: '1-2 Years' },
    answers: { relation_1: 'Agree', teamwork_1: 'Disagree' },
    remarks: { relation_1: '  note ', teamwork_1: '   ' },
  })
  assert.equal(result.responseId, '1001')
  assert.deepEqual(calls.at(-1).body.remarks, { relation_1: 'note' }, 'blank remarks are left out')
  assert.equal(calls.at(-1).body.language, 'ar')
  await assert.rejects(
    createSurveyService({
      client: recorder(() => ({ sections: [], questions: [{ key: 'x', text: { en: 'Q' } }] }))
        .client,
    }).meta(),
    'a question without both texts is rejected',
  )
})

test('survey form: routed for every signed-in user and posts no employee identity', async () => {
  const router = await readFile(new URL('../src/app/router.jsx', import.meta.url), 'utf8')
  assert.match(router, /path: 'hr\/employee-services\/survey'[\s\S]*?<SurveyFormPage \/>/)
  const entry = registry.entries.find((item) => item.id === 'hr-survey-form')
  assert.equal(entry.permission, undefined)
  assert.equal(entry.subgroup, 'hr-employee-services')
  const page = await readFile(
    new URL(
      '../src/features/hr/employee-services/employee-survey/SurveyFormPage.jsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(page, /surveyService\.submit\(\{ language, demographics, answers, remarks \}\)/)
  assert.doesNotMatch(page, /employee(Id|Number|No)/)
})

test('survey report: overall engagement reads the weighted score and each section weight', async () => {
  const { calls, client } = recorder((method, path) => {
    if (method === 'GET' && path === '/survey/reports/category-department')
      return {
        has_data: true,
        overallSummary: { weightedScore: 3.13, weightedPercent: 62.5, totalCount: 3 },
        categories: [
          {
            categoryKey: 'alignment',
            section: { en: 'Organizational Alignment' },
            weight: 15,
            total: { weightedScore: 5, weightedPercent: 100, totalCount: 2 },
          },
          {
            categoryKey: 'wellbeing',
            section: { en: 'Wellbeing' },
            weight: 5,
            total: { weightedScore: null, weightedPercent: null, totalCount: 0 },
          },
        ],
      }
    throw new Error(`unexpected ${method} ${path}`)
  })
  const overall = await createSurveyService({ client }).overall({
    age: ALL,
    jobLevel: 'Engineer',
    department: '',
    experience: ALL,
  })
  assert.deepEqual(calls.at(-1).params, { jobLevel: 'Engineer' }, '"All" is no restriction')
  assert.equal(overall.score.weightedPercent, 62.5)
  assert.equal(overall.score.responses, 3)
  assert.deepEqual(
    overall.sections.map((section) => [section.key, section.weight, section.score.weightedPercent]),
    [
      ['alignment', 15, 100],
      ['wellbeing', 5, null],
    ],
  )
  const page = await readFile(
    new URL('../src/features/hr/reports/survey-report/SurveyReportPage.jsx', import.meta.url),
    'utf8',
  )
  assert.match(page, /<OverallEngagement resource=\{overall\}/)
})
