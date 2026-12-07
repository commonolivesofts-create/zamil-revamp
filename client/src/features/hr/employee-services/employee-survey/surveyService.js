// Employee survey reports over /api/v1/survey (the shared apiClient; the
// backend exists, so there is no demo adapter). Readers reject unexpected data.
// The report POSTs only read (legacy AJAX shape) and need
// HR.SURVEY_REPORTS:VIEW; the form's meta and submission are anonymous.
import { apiClient } from '../../../../services/api/apiClient.js'
import {
  invalidResponse,
  isoDate,
  optionalNumber,
  pageOf,
  params,
  text,
} from '../shared/formRecords.js'

export const SURVEY_BASE = '/survey'
// "All" in every legacy report filter: no restriction (and, on a chart, every group).
export const ALL = '__ALL__'
// The answer buckets in the order the server returns its chart series.
export const ANSWERS = Object.freeze(['Strongly Agree', 'Agree', 'Disagree', 'Strongly Disagree'])
// The fixed demographic values the API accepts (surveyReport.validation.js DEMOGRAPHICS).
export const DEMOGRAPHICS = Object.freeze({
  age: Object.freeze(['20-29', '30-39', '40-49', '50-59', '60 or More']),
  jobLevel: Object.freeze(['Manager', 'Supervisor', 'Office Staff', 'Engineer', 'Workers']),
  department: Object.freeze([
    'Administration & HR',
    'Purchasing',
    'Finance',
    'Production Food',
    'Production Non- food',
    'Warehouse',
    'Quality',
    'IT',
    'Technical And Development Moulding',
    'Sales Marketing food',
    'Sales Marketing Non- food',
    'Planning Section',
    'Maintenance Section',
  ]),
  experience: Object.freeze([
    'Less than One Year',
    '1-2 Years',
    '3-5 Years',
    '6-9 Years',
    '10 Years or More',
  ]),
})

const strings = (value) =>
  Array.isArray(value) ? Object.freeze(value.map(text).filter(Boolean)) : Object.freeze([])

export function readQuestions(data) {
  if (!Array.isArray(data)) throw invalidResponse('question list')
  return Object.freeze(
    data.map((item) => {
      if (!item || !text(item.question_key)) throw invalidResponse('question')
      return Object.freeze({
        key: text(item.question_key),
        category: text(item.question_key).replace(/_\d+$/, ''),
        sectionEn: text(item.section_en),
        sectionAr: text(item.section_ar),
        en: text(item.question_en),
        ar: text(item.question_ar),
      })
    }),
  )
}

// The questionnaires: v2 (2026 on) and v1 (legacy, up to 2025). A report shows
// one: a year decides by itself; "All years" is offered per questionnaire.
export const VERSIONS = Object.freeze(['v2', 'v1'])
const ALL_YEARS = 'ALL:'
export const NEW_QUESTIONNAIRE_YEAR = 2026
export const versionOfYear = (year) => (Number(year) >= NEW_QUESTIONNAIRE_YEAR ? 'v2' : 'v1')
// A scope value is a survey year or "ALL:<version>" ("All years" of one questionnaire).
export const allYearsOf = (version) => `${ALL_YEARS}${version}`
export const scopeVersion = (scope) =>
  String(scope).startsWith(ALL_YEARS) ? String(scope).slice(ALL_YEARS.length) : versionOfYear(scope)
export const scopeYear = (scope) => (String(scope).startsWith(ALL_YEARS) ? '' : String(scope))
// Request parameters for a scope: a year decides the questionnaire, else the version.
const scopeParams = (scope) => {
  if (!scope) return {}
  const year = scopeYear(scope)
  return year ? { year } : { version: scopeVersion(scope) }
}

// The year options of the reports: each survey year, then "All years" per questionnaire.
export function scopeOptions(filters) {
  const labelOf = (version) =>
    filters.versions.find((item) => item.id === version)?.label ||
    (version === 'v2' ? '2026 questionnaire' : 'Legacy questionnaire')
  return Object.freeze([
    ...filters.years.map((year) =>
      Object.freeze({ value: year, label: year, version: versionOfYear(year) }),
    ),
    ...VERSIONS.map((version) =>
      Object.freeze({
        value: allYearsOf(version),
        label: `All years · ${labelOf(version)}`,
        version,
      }),
    ),
  ])
}

export function readFilters(data) {
  if (!data || typeof data !== 'object') throw invalidResponse('report filters')
  return Object.freeze({
    ages: strings(data.ages),
    jobs: strings(data.jobs),
    departments: strings(data.departments),
    experiences: strings(data.experiences),
    years: Object.freeze(strings(data.years)),
    version: VERSIONS.includes(data.version) ? data.version : null,
    versions: Object.freeze(
      (Array.isArray(data.versions) ? data.versions : [])
        .filter((item) => VERSIONS.includes(item?.id))
        .map((item) =>
          Object.freeze({
            id: item.id,
            label: text(item.label),
            fromYear: optionalNumber(item.fromYear),
            toYear: optionalNumber(item.toYear),
          }),
        ),
    ),
  })
}

export function readScore(score) {
  const number = (value) => optionalNumber(value) ?? 0
  return Object.freeze({
    stronglyAgree: number(score?.stronglyAgree),
    agree: number(score?.agree),
    disagree: number(score?.disagree),
    stronglyDisagree: number(score?.stronglyDisagree),
    responses: number(score?.totalCount),
    weightedScore: optionalNumber(score?.weightedScore),
    weightedPercent: optionalNumber(score?.weightedPercent),
    reverse: score?.scoringDirection === 'reverse',
  })
}

// A chart as { categories, rows: [{ label, values: [SA, A, D, SD] }] } (percentages per category).
export function readChart(data) {
  const categories = Array.isArray(data?.categories) ? data.categories.map(text) : []
  const series = Array.isArray(data?.series) ? data.series : []
  const of = (name) => series.find((item) => item?.name === name)?.data ?? []
  return Object.freeze({
    rows: Object.freeze(
      categories.map((label, index) =>
        Object.freeze({
          label,
          values: Object.freeze(ANSWERS.map((name) => optionalNumber(of(name)[index]) ?? 0)),
        }),
      ),
    ),
  })
}

export function readDistribution(data) {
  if (!data || typeof data.has_data !== 'boolean') throw invalidResponse('survey distribution')
  return Object.freeze({
    hasData: data.has_data,
    score: readScore(data.scoreSummary),
    charts: Object.freeze(
      Object.fromEntries(
        ['age', 'job', 'department', 'experience'].map((key) => [
          key,
          Object.freeze({
            title: text(data.charts?.[key]?.title),
            selected: data.charts?.[key]?.selected === true,
            chart: readChart(data.charts?.[key]?.data),
          }),
        ]),
      ),
    ),
  })
}

export function readResponse(item) {
  if (!item || !Number.isInteger(Number(item.headerId)) || Number(item.headerId) < 1)
    throw invalidResponse('survey response')
  return Object.freeze({
    responseId: String(item.headerId),
    ageBand: text(item.ageBand),
    jobLevel: text(item.jobLevel),
    department: text(item.department),
    experience: text(item.experience),
    year: text(item.year),
    submittedAt: isoDate(item.submittedAt),
    lineCount: optionalNumber(item.lineCount),
  })
}

export function readResponsePage(data) {
  if (!data || !Array.isArray(data.items)) throw invalidResponse('survey response list')
  return Object.freeze({
    items: Object.freeze(data.items.map(readResponse)),
    pagination: pageOf(data),
  })
}

// The form catalogue (GET /survey/meta): sections in order, each with its
// questions in both languages. Every question must have both texts.
export function readMeta(data) {
  if (!data || !Array.isArray(data.sections) || !Array.isArray(data.questions))
    throw invalidResponse('survey form')
  const questions = data.questions.map((item) => {
    const key = text(item?.key)
    const en = text(item?.text?.en)
    const ar = text(item?.text?.ar)
    if (!key || !en || !ar) throw invalidResponse('survey question')
    return Object.freeze({ key, section: text(item.section), en, ar })
  })
  return Object.freeze({
    sections: Object.freeze(
      data.sections.map((section) =>
        Object.freeze({
          key: text(section?.key),
          en: text(section?.title?.en),
          ar: text(section?.title?.ar),
          questions: Object.freeze(questions.filter((item) => item.section === section?.key)),
        }),
      ),
    ),
    questionCount: questions.length,
  })
}

// The overall engagement score (GET /survey/reports/category-department): the
// section scores weighted by the questionnaire's section weights, plus each
// section's own score and weight.
export function readOverall(data) {
  if (!data || typeof data.has_data !== 'boolean' || !Array.isArray(data.categories))
    throw invalidResponse('overall engagement score')
  return Object.freeze({
    hasData: data.has_data,
    version: text(data.version),
    weighted: data.overallSummary?.scoring === 'section-weighted',
    score: readScore(data.overallSummary),
    sections: Object.freeze(
      data.categories.map((category) =>
        Object.freeze({
          key: text(category?.categoryKey),
          en: text(category?.section?.en),
          weight: optionalNumber(category?.weight),
          score: readScore(category?.total),
        }),
      ),
    ),
  })
}

// One row of the category report: answer counts and shares, and the weighted score.
function readScoreRow(row) {
  const count = (value) => optionalNumber(value) ?? 0
  return Object.freeze({
    ...readScore(row),
    counts: Object.freeze([
      count(row?.stronglyAgreeCount),
      count(row?.agreeCount),
      count(row?.disagreeCount),
      count(row?.stronglyDisagreeCount),
    ]),
  })
}

// The category report (legacy survey/categoryReport): per section, the total
// and each department's scores, plus the overall score (section-weighted).
export function readCategoryReport(data) {
  if (!data || typeof data.has_data !== 'boolean' || !Array.isArray(data.categories))
    throw invalidResponse('category report')
  return Object.freeze({
    hasData: data.has_data,
    version: text(data.version),
    selectedYear: text(data.selectedYear),
    overall: readScoreRow(data.overallSummary),
    weighted: data.overallSummary?.scoring === 'section-weighted',
    categories: Object.freeze(
      data.categories.map((category) =>
        Object.freeze({
          key: text(category?.categoryKey),
          en: text(category?.section?.en),
          ar: text(category?.section?.ar),
          questionCount: optionalNumber(category?.questionCount) ?? 0,
          weight: optionalNumber(category?.weight),
          total: readScoreRow(category?.total),
          departments: Object.freeze(
            (Array.isArray(category?.departments) ? category.departments : []).map((row) =>
              Object.freeze({ department: text(row?.department), score: readScoreRow(row) }),
            ),
          ),
        }),
      ),
    ),
  })
}

// Blank and "All" are sent as "All" (no restriction).
const dimension = (value) => value || ALL

export function createSurveyService({ client }) {
  return Object.freeze({
    async meta({ signal } = {}) {
      return readMeta((await client.get(`${SURVEY_BASE}/meta`, { signal })).data)
    },
    // One anonymous response: { language, demographics, answers, remarks }.
    // Blank remarks are left out.
    async submit({ language, demographics, answers, remarks = {} }) {
      const notes = Object.fromEntries(
        Object.entries(remarks)
          .map(([key, value]) => [key, String(value ?? '').trim()])
          .filter(([, value]) => value),
      )
      const { data } = await client.post(`${SURVEY_BASE}/responses`, {
        language,
        demographics,
        answers,
        remarks: notes,
      })
      if (!data || !Number.isInteger(Number(data.headerId)))
        throw invalidResponse('survey response')
      return Object.freeze({ responseId: String(data.headerId) })
    },
    // The statements of the questionnaire of `scope` (a year or "All years" of one).
    async questions(scope, { signal } = {}) {
      return readQuestions(
        (
          await client.get(`${SURVEY_BASE}/reports/questions`, {
            params: scopeParams(scope),
            signal,
          })
        ).data,
      )
    },
    // Every survey year, and the demographic lists of the questionnaire of `scope`.
    async filters(scope, { signal } = {}) {
      return readFilters(
        (
          await client.get(`${SURVEY_BASE}/reports/filters`, {
            params: scopeParams(scope),
            signal,
          })
        ).data,
      )
    },
    // Legacy: changing the question narrows the demographic lists to its answers.
    async questionFilters(questionKey, scope, { signal } = {}) {
      return readFilters(
        (
          await client.post(
            `${SURVEY_BASE}/reports/question-filters`,
            { question_key: questionKey, ...scopeParams(scope) },
            { signal },
          )
        ).data,
      )
    },
    async distribution(questionKey, filter, scope, { signal } = {}) {
      const { data } = await client.post(
        `${SURVEY_BASE}/reports/distribution`,
        {
          question_key: questionKey,
          ...scopeParams(scope),
          age: dimension(filter.age),
          job_level: dimension(filter.jobLevel),
          department: dimension(filter.department),
          experience: dimension(filter.experience),
        },
        { signal },
      )
      return readDistribution(data)
    },
    async categoryScore(categoryKey, filter, scope, { signal } = {}) {
      const { data } = await client.post(
        `${SURVEY_BASE}/reports/category-score`,
        {
          category_key: categoryKey,
          ...scopeParams(scope),
          age: dimension(filter.age),
          job_level: dimension(filter.jobLevel),
          department: dimension(filter.department),
          experience: dimension(filter.experience),
        },
        { signal },
      )
      if (!data || typeof data.has_data !== 'boolean') throw invalidResponse('category score')
      return Object.freeze({
        hasData: data.has_data,
        questionCount: optionalNumber(data.questionCount),
        score: readScore(data.scoreSummary),
      })
    },
    // The overall score of `scope`; "All" demographics are left out (no restriction).
    async overall(filter, scope, { signal } = {}) {
      const only = (value) => (value && value !== ALL ? value : undefined)
      const { data } = await client.get(`${SURVEY_BASE}/reports/category-department`, {
        params: params({
          ...scopeParams(scope),
          age: only(filter.age),
          jobLevel: only(filter.jobLevel),
          department: only(filter.department),
          experience: only(filter.experience),
        }),
        signal,
      })
      return readOverall(data)
    },
    // The category report of `scope`: one year, or "All years" of one questionnaire.
    async categoryReport(scope, { signal } = {}) {
      const { data } = await client.get(`${SURVEY_BASE}/reports/category-department`, {
        params: scopeParams(scope),
        signal,
      })
      return readCategoryReport(data)
    },
    async yearwise(questionKey, years, { signal } = {}) {
      const { data } = await client.post(
        `${SURVEY_BASE}/reports/yearwise`,
        { question_key: questionKey, years },
        { signal },
      )
      if (!data || typeof data.has_data !== 'boolean') throw invalidResponse('year comparison')
      return Object.freeze({ hasData: data.has_data, chart: readChart(data.chart) })
    },
    async list(
      { page = 1, pageSize = 50, year, age, jobLevel, department, experience, from, to } = {},
      { signal } = {},
    ) {
      const { data } = await client.get(`${SURVEY_BASE}/responses`, {
        params: params({ page, pageSize, year, age, jobLevel, department, experience, from, to }),
        signal,
      })
      return readResponsePage(data)
    },
  })
}

export const surveyService = createSurveyService({ client: apiClient })
