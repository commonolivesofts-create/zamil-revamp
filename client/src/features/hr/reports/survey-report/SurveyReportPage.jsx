import { useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import GlobalErrorScreen from '@/components/feedback/GlobalErrorScreen.jsx'
import ContentSkeleton from '@/components/feedback/ContentSkeleton.jsx'
import { isGlobalDataLoadFailure } from '@/services/api/apiClient.js'
import {
  Card,
  Foot,
  Hero,
  Hint,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { SURVEY_PATHS } from '../../employee-services/shared/employeeServicesPaths.js'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-insight-report.css'
import '@/styles/hr-employee-services-forms.css'
import '@/styles/hr-survey-report.css'
import '@/styles/hr-survey-report-print.css'
import SurveyReportPrintSheet from './SurveyReportPrintSheet.jsx'
import {
  ALL,
  ANSWERS,
  allYearsOf,
  scopeOptions,
  scopeVersion,
  surveyService,
  versionOfYear,
} from '../../employee-services/employee-survey/surveyService.js'
import EmptyState from '@/components/feedback/EmptyState.jsx'

// The legacy graphical report: pmform_codebase/views/survey/graph_report.php,
// laid out like the recruitment insight reports. The survey year decides the
// questionnaire (2026 on: the 2026 questionnaire; earlier: the legacy one), and
// with it the questions, categories, scoring and comparable years.
const TITLE = 'Survey report'
const BREADCRUMB = Object.freeze(['Human resources', 'Reports'])
const USE_TOP = '__USE_TOP__'
const TONES = Object.freeze(['zrv-hr-sv-sa', 'zrv-hr-sv-a', 'zrv-hr-sv-d', 'zrv-hr-sv-sd'])
const CHART_SERIES = Object.freeze(
  ANSWERS.map((label, index) => Object.freeze({ index, label, toneClass: TONES[index] })),
)
const Y_TICKS = Object.freeze([100, 80, 60, 40, 20, 0])
const DIMENSIONS = Object.freeze([
  ['age', 'Age', 'ages'],
  ['jobLevel', 'Job level', 'jobs'],
  ['department', 'Department', 'departments'],
  ['experience', 'Experience', 'experiences'],
])
const CHARTS = Object.freeze([
  ['age', 'By age', 'users'],
  ['job', 'By job level', 'briefcase'],
  ['department', 'By department', 'building-2'],
  ['experience', 'By experience', 'clock'],
])
const BLANK = Object.freeze({ age: ALL, jobLevel: ALL, department: ALL, experience: ALL })
const pct = (value) => {
  const num = Number(value) || 0
  return `${Number(num.toFixed(1))}%`
}
const isGlobalLoadError = (resource) =>
  resource.status === 'error' &&
  (resource.error?.code === 'ABORTED' || isGlobalDataLoadFailure(resource.error))

function retryGlobalFailures(resources) {
  resources.filter(isGlobalLoadError).forEach((resource) => resource.reload())
}

const Legend = () => (
  <div className="zrv-hr-sv-legend" role="list" aria-label="Answer scale">
    {CHART_SERIES.map((series) => (
      <span key={series.label} className="zrv-hr-sv-legend__item" role="listitem">
        <i className={`zrv-hr-sv-legend__dot ${series.toneClass}`} aria-hidden="true" />
        {series.label}
      </span>
    ))}
  </div>
)

// Grouped vertical percentage bar chart (0% to 100%) per category.
export function GroupedBarChart({ chart, label }) {
  if (!chart.rows.length)
    return <EmptyState kind="filtered" variant="compact" title="No responses for this selection" />
  return (
    <div className="zrv-hr-sv-chart">
      <div className="zrv-hr-sv-chart__scroll">
        <div
          className="zrv-hr-sv-chart__frame"
          style={{ '--groups': chart.rows.length }}
          role="img"
          aria-label={`${label}: ${chart.rows
            .map(
              (row) =>
                `${row.label} (${CHART_SERIES.map((s) => `${s.label} ${pct(row.values[s.index])}`).join(', ')})`,
            )
            .join('; ')}`}
        >
          <div className="zrv-hr-sv-chart__yaxis" aria-hidden="true">
            {Y_TICKS.map((tick) => (
              <span key={tick} style={{ bottom: `${tick}%` }}>
                {tick}%
              </span>
            ))}
          </div>
          <div className="zrv-hr-sv-chart__plot">
            <div className="zrv-hr-sv-chart__grid" aria-hidden="true">
              {Y_TICKS.map((tick) => (
                <span key={tick} style={{ bottom: `${tick}%` }} />
              ))}
            </div>
            <ul className="zrv-hr-sv-chart__groups">
              {chart.rows.map((row, index) => {
                const summary = CHART_SERIES.map(
                  (s) => `${s.label}: ${pct(row.values[s.index])}`,
                ).join(' · ')
                return (
                  <li
                    key={row.label}
                    className="zrv-hr-sv-col"
                    style={{ '--i': index }}
                    title={`${row.label} — ${summary}`}
                  >
                    <div className="zrv-hr-sv-col__bars">
                      {CHART_SERIES.map((series) => {
                        const raw = Number(row.values[series.index]) || 0
                        const clamped = Math.max(0, Math.min(100, raw))
                        return (
                          <div
                            key={series.label}
                            className="zrv-hr-sv-col__slot"
                            title={`${row.label} · ${series.label}: ${pct(raw)}`}
                          >
                            <div
                              className={`zrv-hr-sv-col__fill ${series.toneClass}${
                                clamped === 0 ? ' zrv-hr-is-zero' : ''
                              }`}
                              style={{ height: `${clamped}%` }}
                            />
                            <span
                              className={`zrv-hr-sv-col__val${
                                clamped === 0 ? ' zrv-hr-is-zero' : ''
                              }`}
                              style={{ bottom: clamped > 0 ? `calc(${clamped}% + 5px)` : '6px' }}
                            >
                              {pct(raw)}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                    <span className="zrv-hr-sv-col__label" title={row.label}>
                      {row.label}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}

// Answers as 100 % stacked bars, one per group (each group's four answers sum to 100).
export function StackedBars({ chart, label }) {
  if (!chart.rows.length)
    return <EmptyState kind="filtered" variant="compact" title="No responses for this selection" />
  return (
    <ul className="zrv-hr-sv-bars" aria-label={label}>
      {chart.rows.map((row, index) => (
        <li key={row.label} style={{ '--i': index }}>
          <span className="zrv-hr-sv-bars__l" title={row.label}>
            {row.label}
          </span>
          <span
            className="zrv-hr-sv-bars__t"
            role="img"
            aria-label={`${row.label}: ${ANSWERS.map((name, at) => `${name} ${pct(row.values[at])}`).join(', ')}`}
          >
            {row.values.map(
              (value, at) =>
                value > 0 && (
                  <i
                    key={ANSWERS[at]}
                    className={TONES[at]}
                    style={{ flexGrow: value }}
                    title={`${ANSWERS[at]}: ${pct(value)}`}
                  >
                    {value >= 9 ? pct(value) : ''}
                  </i>
                ),
            )}
          </span>
        </li>
      ))}
    </ul>
  )
}

// One select of the filter row.
function Pick({ id, label, value, onChange, disabled = false, children }) {
  return (
    <label className="zrv-ir-field" htmlFor={id}>
      <span>{label}</span>
      <select id={id} value={value} onChange={onChange} disabled={disabled}>
        {children}
      </select>
    </label>
  )
}

// The headline score (server: category-department overallSummary): for the
// 2026 questionnaire the section scores weighted by section, for the legacy one
// the plain average; each section's own score (and weight) underneath.
function OverallEngagement({ resource, activeFilters, scopeLabel }) {
  const data = resource.status === 'ready' ? resource.data : null
  const score = data?.hasData ? data.score : null
  return (
    <section
      className="zrv-hr-sv-overall"
      aria-label="Overall engagement score"
      aria-busy={resource.status === 'loading' || resource.refreshing || undefined}
    >
      <Card
        index={0}
        icon="activity"
        label="Overall engagement score"
        theme="primary"
        wide
        aside={
          <Hint>
            {data && !data.weighted ? 'Average of all answers' : 'Weighted by section'} ·{' '}
            {scopeLabel}
          </Hint>
        }
      >
        <div className="zrv-hr-sv-overall__grid">
          <div className="zrv-hr-sv-overall__main">
            {resource.status === 'error' ? (
              <ResourceState
                resource={resource}
                label="overall engagement score"
                empty="No survey data."
              >
                {() => null}
              </ResourceState>
            ) : (
              <SurveyMetric
                status={resource.status}
                hasData={Boolean(score)}
                value={score ? Math.round(score.weightedPercent ?? 0) : undefined}
                suffix="%"
                unit={score ? `${score.weightedScore} / 5` : ''}
              />
            )}
            <Foot>
              {score ? `${score.responses} answers · ` : ''}
              {activeFilters
                ? `${activeFilters} filter${activeFilters === 1 ? '' : 's'} applied`
                : 'All respondents'}
            </Foot>
          </div>
          {data && (
            <ul className="zrv-hr-sv-overall__sections" aria-label="Score by section">
              {data.sections.map((section) => {
                const percent = section.score.weightedPercent
                return (
                  <li key={section.key}>
                    <span className="zrv-hr-sv-overall__name" title={section.en}>
                      {section.en}
                    </span>
                    {section.weight !== null ? (
                      <span
                        className="zrv-hr-sv-overall__weight"
                        title="Weight in the overall score"
                      >
                        {section.weight}%
                      </span>
                    ) : (
                      <span aria-hidden="true" />
                    )}
                    <span
                      className="zrv-hr-sv-overall__track"
                      role="img"
                      aria-label={
                        percent === null
                          ? `${section.en}: no answers`
                          : `${section.en}: ${Math.round(percent)}%${section.weight !== null ? `, weight ${section.weight}%` : ''}`
                      }
                    >
                      <i style={{ width: `${percent ?? 0}%` }} />
                    </span>
                    <b>{percent === null ? '—' : `${Math.round(percent)}%`}</b>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </Card>
    </section>
  )
}

function SurveyMetric({ status, hasData, value, suffix, unit }) {
  if (status === 'loading') return <Hero value={undefined} suffix={suffix} unit={unit} />
  if (status === 'error')
    return <EmptyState kind="error" variant="compact" title="Unavailable" role={null} />
  if (!hasData)
    return <EmptyState kind="filtered" variant="compact" title="No responses for this selection" />
  return <Hero value={value} suffix={suffix} unit={unit} />
}

export default function SurveyReportPage() {
  // Every survey year (and the questionnaires), loaded once.
  const base = useResource('hr-survey-filters', (signal) => surveyService.filters(null, { signal }))
  return (
    <div className="zrv-hr zrv-hr--survey zrv-hr--compact zrv-ir">
      <header className="zrv-ir-head">
        <div className="zrv-ir-head__title">
          <nav aria-label="Breadcrumb">
            <ol className="zrv-ir-crumb">
              {BREADCRUMB.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
          </nav>
          <h1 className="zrv-hr-title">{TITLE}</h1>
        </div>
        <div className="zrv-ir-head__actions">
          <Link className="zrv-ir-btn" to={SURVEY_PATHS.form}>
            <OrvexaIcon name="clipboard-list" size={16} />
            Survey form
          </Link>
          <Link className="zrv-ir-btn" to={SURVEY_PATHS.responses}>
            <OrvexaIcon name="table" size={16} />
            Responses
          </Link>
          <Link className="zrv-ir-btn" to={SURVEY_PATHS.categories}>
            <OrvexaIcon name="layers" size={16} />
            Category report
          </Link>
          <button type="button" className="zrv-ir-btn" onClick={() => window.print()}>
            <OrvexaIcon name="printer" size={16} />
            Print
          </button>
        </div>
      </header>
      {isGlobalLoadError(base) ? (
        <div className="zrv-global-error-slot zrv-global-error-slot--card">
          <GlobalErrorScreen inline onRetry={() => retryGlobalFailures([base])} retryAll={false} />
        </div>
      ) : base.status === 'ready' ? (
        <SurveyScope base={base.data} />
      ) : base.status === 'loading' ? (
        <div className="zrv-route-loading">
          <ContentSkeleton variant="table" label={`Loading ${TITLE}`} pageChrome stats />
        </div>
      ) : (
        <section className="zrv-ir-card zrv-hr-sv-pad">
          <ResourceState resource={base} label="report filters" empty="No report filters.">
            {() => null}
          </ResourceState>
        </section>
      )}
    </div>
  )
}

// Holds the selected survey year (or "All years" of one questionnaire) and
// loads that questionnaire's questions and demographic lists. A change of
// questionnaire starts the report afresh (its questions and categories differ);
// another year of the same questionnaire keeps the chosen question and filters.
function SurveyScope({ base }) {
  const [scope, setScope] = useState(() => base.years[0] ?? allYearsOf('v2'))
  const version = scopeVersion(scope)
  const choices = scopeOptions(base)
  const questions = useResource(`hr-survey-questions:${version}`, (signal) =>
    surveyService.questions(allYearsOf(version), { signal }),
  )
  const lists = useResource(`hr-survey-filters:${version}`, (signal) =>
    surveyService.filters(allYearsOf(version), { signal }),
  )
  const resources = [questions, lists]
  if (resources.some(isGlobalLoadError)) {
    return (
      <div className="zrv-global-error-slot zrv-global-error-slot--card">
        <GlobalErrorScreen inline onRetry={() => retryGlobalFailures(resources)} retryAll={false} />
      </div>
    )
  }
  if (questions.status !== 'ready' || lists.status !== 'ready') {
    const pending = questions.status !== 'ready' ? questions : lists
    // First load of this questionnaire: the same report skeleton as the route
    // fallback. A questionnaire change starts the report afresh by design.
    if (pending.status === 'loading' && !pending.data) {
      return (
        <div className="zrv-route-loading">
          <ContentSkeleton variant="table" label={`Loading ${TITLE}`} pageChrome stats />
        </div>
      )
    }
    return (
      <section className="zrv-ir-card zrv-hr-sv-pad">
        <ResourceState
          resource={pending}
          label={pending === questions ? 'survey questions' : 'report filters'}
          empty="No survey questions."
        >
          {() => null}
        </ResourceState>
      </section>
    )
  }
  if (!questions.data.length) {
    return (
      <section className="zrv-ir-card zrv-hr-sv-pad">
        <EmptyState title="No survey questions are available" />
      </section>
    )
  }
  return (
    <SurveyReport
      key={version}
      questions={questions.data}
      filters={lists.data}
      scope={scope}
      choices={choices}
      onScope={setScope}
      years={base.years.filter((year) => versionOfYear(year) === version)}
    />
  )
}

function SurveyReport({ questions, filters, scope, choices, onScope, years: versionYears }) {
  const categories = [...new Map(questions.map((item) => [item.category, item])).values()]
  const [draft, setDraft] = useState({ question: questions[0]?.key ?? '', ...BLANK })
  const [applied, setApplied] = useState(draft)
  const [categoryDraft, setCategoryDraft] = useState({
    category: categories[0]?.category ?? '',
    department: USE_TOP,
  })
  const [categoryApplied, setCategoryApplied] = useState(categoryDraft)
  const [years, setYears] = useState(() => versionYears.slice(0, 2))
  const scopeChoice = choices.find((item) => item.value === scope)
  const questionnaire = scopeVersion(scope) === 'v2' ? '2026 questionnaire' : 'Legacy questionnaire'
  const [yearsApplied, setYearsApplied] = useState(years)

  // Legacy: the demographic lists narrow to the answers of the chosen question.
  const options = useResource(
    draft.question ? `hr-survey-qf:${scope}:${draft.question}` : null,
    (signal) => surveyService.questionFilters(draft.question, scope, { signal }),
  )
  const optionsReady = options.status === 'ready'
  const lists = options.status === 'ready' ? options.data : filters
  const distribution = useResource(
    applied.question ? `hr-survey-dist:${scope}:${JSON.stringify(applied)}` : null,
    (signal) => surveyService.distribution(applied.question, applied, scope, { signal }),
    { keepPreviousData: true },
  )
  const categoryFilter = {
    ...applied,
    department:
      categoryApplied.department === USE_TOP ? applied.department : categoryApplied.department,
  }
  const category = useResource(
    categoryApplied.category
      ? `hr-survey-cat:${scope}:${categoryApplied.category}:${JSON.stringify(categoryFilter)}`
      : null,
    (signal) =>
      surveyService.categoryScore(categoryApplied.category, categoryFilter, scope, { signal }),
    { keepPreviousData: true },
  )
  // Overall score: every section of the questionnaire; follows the applied demographics.
  const overallFilter = {
    age: applied.age,
    jobLevel: applied.jobLevel,
    department: applied.department,
    experience: applied.experience,
  }
  const overall = useResource(
    `hr-survey-overall:${scope}:${JSON.stringify(overallFilter)}`,
    (signal) => surveyService.overall(overallFilter, scope, { signal }),
    { keepPreviousData: true },
  )
  const yearwise = useResource(
    applied.question && yearsApplied.length
      ? `hr-survey-years:${applied.question}:${yearsApplied.join(',')}`
      : null,
    (signal) => surveyService.yearwise(applied.question, yearsApplied, { signal }),
    { keepPreviousData: true },
  )

  const reportResources = [options, distribution, category, overall, yearwise]
  const reportGlobalFailure = reportResources.some(isGlobalLoadError)
  if (reportGlobalFailure) {
    return (
      <div className="zrv-global-error-slot zrv-global-error-slot--card">
        <GlobalErrorScreen
          inline
          onRetry={() => retryGlobalFailures(reportResources)}
          retryAll={false}
        />
      </div>
    )
  }

  const question = questions.find((item) => item.key === applied.question)
  const draftQuestion = questions.find((item) => item.key === draft.question)
  const dirty = JSON.stringify(draft) !== JSON.stringify(applied)
  const set = (key) => (event) => setDraft((current) => ({ ...current, [key]: event.target.value }))
  const toggleYear = (year) =>
    setYears((current) =>
      current.includes(year)
        ? current.filter((item) => item !== year)
        : [...current, year].sort().reverse(),
    )
  const result = distribution.status === 'ready' ? distribution.data : null
  const score = result?.hasData ? result.score : null
  const categoryScore = category.status === 'ready' && category.data.hasData ? category.data : null
  const activeFilters = DIMENSIONS.filter(([key]) => applied[key] !== ALL).length

  return (
    <>
      <form
        className="zrv-ir-card zrv-hr-sv-filters"
        onSubmit={(event) => {
          event.preventDefault()
          setApplied(draft)
        }}
        aria-busy={options.status === 'loading' || undefined}
        aria-label="Question and filters"
      >
        <div className="zrv-hr-sv-filters__grid">
          <Pick
            id="sv-year"
            label="Survey year"
            value={scope}
            onChange={(event) => onScope(event.target.value)}
          >
            {choices.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Pick>
          <Pick
            id="sv-question"
            label="Question"
            value={draft.question}
            onChange={(event) => setDraft({ ...BLANK, question: event.target.value })}
          >
            {categories.map((group) => (
              <optgroup key={group.category} label={group.sectionEn}>
                {questions
                  .filter((item) => item.category === group.category)
                  .map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.en || item.key}
                    </option>
                  ))}
              </optgroup>
            ))}
          </Pick>
          {DIMENSIONS.map(([key, label, list]) => (
            <Pick
              key={key}
              id={`sv-${key}`}
              label={label}
              value={draft[key]}
              onChange={set(key)}
              disabled={!optionsReady}
            >
              <option value={ALL}>All</option>
              {lists[list].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Pick>
          ))}
          <button
            type="submit"
            className="zrv-ir-btn zrv-ir-btn--primary zrv-hr-sv-apply"
            disabled={!draft.question}
          >
            <OrvexaIcon name="check" size={15} />
            Apply
          </button>
        </div>
        <p className="zrv-hr-sv-sub zrv-hr-sv-scope">
          <span>
            <OrvexaIcon name="clipboard-list" size={14} /> {questionnaire} · {questions.length}{' '}
            statements · {scopeChoice?.label ?? scope}
          </span>
        </p>
        {(draftQuestion?.ar || dirty || options.status === 'loading') && (
          <p className="zrv-hr-sv-sub">
            {draftQuestion?.ar && (
              <span lang="ar" dir="rtl">
                {draftQuestion.ar}
              </span>
            )}
            {dirty && <em role="status">Apply to update the report.</em>}
            {options.status === 'loading' && <em role="status">Loading filter options.</em>}
          </p>
        )}
        {options.status === 'error' && (
          <ResourceState resource={options} label="question filters" empty="No filter options.">
            {() => null}
          </ResourceState>
        )}
      </form>

      <OverallEngagement
        resource={overall}
        activeFilters={activeFilters}
        scopeLabel={scopeChoice?.label ?? scope}
      />

      <section
        className="zrv-ir-overview"
        aria-label="Overview"
        aria-busy={distribution.status === 'loading' || distribution.refreshing || undefined}
      >
        <div className="zrv-ir-overview__slot">
          <Card
            index={0}
            icon="gauge"
            label="Weighted score"
            theme="mint"
            aside={<Hint>{score?.reverse ? 'Reverse-scored' : question?.sectionEn}</Hint>}
          >
            <SurveyMetric
              status={distribution.status}
              hasData={Boolean(score)}
              value={score ? Math.round(score.weightedPercent ?? 0) : undefined}
              suffix="%"
              unit={score ? `${score.weightedScore} / 5` : ''}
            />
            {score && (
              <span
                className="zrv-hr-sv-bars__t zrv-hr-sv-total"
                role="img"
                aria-label={ANSWERS.map(
                  (name, at) =>
                    `${name} ${pct([score.stronglyAgree, score.agree, score.disagree, score.stronglyDisagree][at])}`,
                ).join(', ')}
              >
                {[score.stronglyAgree, score.agree, score.disagree, score.stronglyDisagree].map(
                  (value, at) =>
                    value > 0 && (
                      <i key={ANSWERS[at]} className={TONES[at]} style={{ flexGrow: value }}>
                        {value >= 9 ? pct(value) : ''}
                      </i>
                    ),
                )}
              </span>
            )}
          </Card>
        </div>
        <div className="zrv-ir-overview__slot">
          <Card index={1} icon="users" label="Responses" theme="primary">
            <SurveyMetric
              status={distribution.status}
              hasData={Boolean(score)}
              value={score ? score.responses : undefined}
              unit="answers to this question"
            />
            <Foot>
              {activeFilters
                ? `${activeFilters} filter${activeFilters === 1 ? '' : 's'} applied`
                : 'All respondents'}
            </Foot>
          </Card>
        </div>
        <div className="zrv-ir-overview__slot">
          <Card index={2} icon="thumbs-up" label="Agreement" theme="amber">
            <SurveyMetric
              status={distribution.status}
              hasData={Boolean(score)}
              value={score ? Math.round(score.stronglyAgree + score.agree) : undefined}
              suffix="%"
              unit="agree or strongly agree"
            />
            <Foot>{score ? `${pct(score.disagree + score.stronglyDisagree)} disagree` : ''}</Foot>
          </Card>
        </div>
        <div className="zrv-ir-overview__slot">
          <Card
            index={3}
            icon="layers"
            label="Category"
            theme="mint"
            aside={<Hint>{categoryScore ? `${categoryScore.questionCount} questions` : ''}</Hint>}
          >
            {category.status === 'error' ? (
              <ResourceState resource={category} label="category score" empty="No category data.">
                {() => null}
              </ResourceState>
            ) : (
              <Hero
                value={
                  categoryScore
                    ? Math.round(categoryScore.score.weightedPercent ?? 0)
                    : category.status === 'ready'
                      ? 0
                      : undefined
                }
                suffix="%"
                unit={
                  categoryScore
                    ? `${categoryScore.score.weightedScore} / 5 · ${categoryScore.score.responses} answers`
                    : category.status === 'ready'
                      ? 'No answers'
                      : ''
                }
              />
            )}
            <form
              className="zrv-hr-sv-cat"
              onSubmit={(event) => {
                event.preventDefault()
                setCategoryApplied(categoryDraft)
              }}
            >
              <select
                aria-label="Question category"
                value={categoryDraft.category}
                onChange={(event) =>
                  setCategoryDraft((current) => ({ ...current, category: event.target.value }))
                }
              >
                {categories.map((group) => (
                  <option key={group.category} value={group.category}>
                    {group.sectionEn}
                  </option>
                ))}
              </select>
              <select
                aria-label="Category department"
                value={categoryDraft.department}
                onChange={(event) =>
                  setCategoryDraft((current) => ({ ...current, department: event.target.value }))
                }
              >
                <option value={USE_TOP}>Department above</option>
                <option value={ALL}>All departments</option>
                {filters.departments.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              <button type="submit" className="zrv-ir-btn" aria-label="Apply category">
                <OrvexaIcon name="check" size={15} />
              </button>
            </form>
          </Card>
        </div>
      </section>

      {distribution.status !== 'ready' ? (
        <section className="zrv-ir-card zrv-hr-sv-pad">
          <ResourceState resource={distribution} label="survey results" empty="No results.">
            {() => null}
          </ResourceState>
        </section>
      ) : !result.hasData ? (
        <section className="zrv-ir-card zrv-hr-sv-pad">
          <EmptyState
            kind="filtered"
            title="No survey response found for the selected filter combination"
            text="Try changing the filters."
          />
        </section>
      ) : (
        <>
          <Legend />
          <section className="zrv-hr-sv-charts" aria-label="Answers by group">
            {CHARTS.map(([key, title, icon]) => {
              const entry = result.charts[key]
              const count = entry.chart.rows.length
              return (
                <article key={key} className="zrv-ir-card">
                  <header className="zrv-ir-card__head zrv-hr-sv-chart__head">
                    <h2>
                      <OrvexaIcon name={icon} size={16} />
                      {title}
                    </h2>
                    {count > 0 && (
                      <Hint>
                        {count} {count === 1 ? 'group' : 'groups'}
                      </Hint>
                    )}
                  </header>
                  <div className="zrv-hr-sv-body">
                    <GroupedBarChart chart={entry.chart} label={title} />
                  </div>
                </article>
              )
            })}
          </section>
        </>
      )}

      <section className="zrv-ir-card" aria-labelledby="sv-years-title">
        <header className="zrv-ir-card__head zrv-hr-sv-years__head">
          <h2 id="sv-years-title">
            <OrvexaIcon name="calendar" size={16} />
            By survey year · {questionnaire}
          </h2>
          <form
            className="zrv-hr-sv-years__f"
            onSubmit={(event) => {
              event.preventDefault()
              setYearsApplied(years)
            }}
          >
            <div className="zrv-hr-esf-chips" role="group" aria-label="Survey years">
              {versionYears.map((year) => (
                <label
                  key={year}
                  className={`zrv-hr-esf-chip zrv-hr-is-ok${years.includes(year) ? ' zrv-hr-is-on' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={years.includes(year)}
                    onChange={() => toggleYear(year)}
                  />
                  <span>{year}</span>
                </label>
              ))}
            </div>
            <button type="submit" className="zrv-ir-btn" disabled={!years.length}>
              <OrvexaIcon name="check" size={15} />
              Compare
            </button>
          </form>
        </header>
        <div className="zrv-hr-sv-body">
          {!yearsApplied.length ? (
            <EmptyState
              variant="compact"
              icon="calendar-days"
              title="Select at least one survey year"
            />
          ) : yearwise.status === 'ready' ? (
            <GroupedBarChart chart={yearwise.data.chart} label="Answers by survey year" />
          ) : (
            <ResourceState
              resource={yearwise}
              label="year comparison"
              empty="No year comparison to show."
            >
              {() => null}
            </ResourceState>
          )}
        </div>
      </section>
      <div className="zrv-hr-sv-print-cover" aria-hidden="true">
        <SurveyReportPrintSheet
          overall={overall.status === 'ready' ? overall.data : null}
          result={result}
          question={question ? { en: question.en, sectionEn: question.sectionEn } : null}
          applied={applied}
          categoryApplied={categoryApplied}
          categoryScore={categoryScore}
          yearsApplied={yearsApplied}
          yearChart={yearwise.status === 'ready' ? yearwise.data.chart : null}
          activeFilters={activeFilters}
        />
      </div>
    </>
  )
}
