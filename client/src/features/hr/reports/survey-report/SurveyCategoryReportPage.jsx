import { useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import ContentSkeleton from '@/components/feedback/ContentSkeleton.jsx'
import {
  Card,
  Foot,
  Hero,
  Hint,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { SURVEY_PATHS } from '../../employee-services/shared/employeeServicesPaths.js'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-insight-report.css'
import '@/styles/hr-survey-report.css'
import {
  ANSWERS,
  allYearsOf,
  scopeOptions,
  scopeVersion,
  surveyService,
} from '../../employee-services/employee-survey/surveyService.js'
import EmptyState from '@/components/feedback/EmptyState.jsx'

// The legacy category report: pmform_codebase/views/survey/categoryReportView.php
// (Survey::categoryReport / getCategoryReportData). A survey-year filter, the
// overall score, then one card per question category with its total and a
// department table. The year decides the questionnaire: from 2026 the seven
// weighted categories of the 2026 questionnaire, earlier the eight legacy ones;
// "All years" is offered per questionnaire. The legacy question-wise breakdown
// is disabled in CI3 ("TEMPORARILY DISABLED") and is not ported.
const TITLE = 'Survey category report'
const BREADCRUMB = Object.freeze(['Human resources', 'Reports'])
const TONES = Object.freeze(['zrv-hr-sv-sa', 'zrv-hr-sv-a', 'zrv-hr-sv-d', 'zrv-hr-sv-sd'])
const fixed = (value) => (value === null || value === undefined ? '—' : Number(value).toFixed(2))
const pct = (value) =>
  value === null || value === undefined ? '—' : `${Number(value).toFixed(1)}%`

export default function SurveyCategoryReportPage() {
  const [picked, setPicked] = useState(null)
  const filters = useResource('hr-survey-filters', (signal) =>
    surveyService.filters(null, { signal }),
  )
  const choices = filters.status === 'ready' ? scopeOptions(filters.data) : []
  // Until a year is picked: the latest survey year.
  const scope =
    filters.status === 'ready' ? (picked ?? filters.data.years[0] ?? allYearsOf('v2')) : null
  const report = useResource(
    scope ? `hr-survey-category-report:${scope}` : null,
    (signal) => surveyService.categoryReport(scope, { signal }),
    { keepPreviousData: true },
  )
  const data = report.status === 'ready' ? report.data : null
  const questionnaire =
    scope && scopeVersion(scope) === 'v2' ? '2026 questionnaire' : 'Legacy questionnaire'
  const scopeLabel = choices.find((item) => item.value === scope)?.label ?? ''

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
          <Link className="zrv-ir-btn" to={SURVEY_PATHS.report}>
            <OrvexaIcon name="chart-column" size={16} />
            Graphical report
          </Link>
          <Link className="zrv-ir-btn" to={SURVEY_PATHS.responses}>
            <OrvexaIcon name="table" size={16} />
            Responses
          </Link>
          <button type="button" className="zrv-ir-btn" onClick={() => window.print()}>
            <OrvexaIcon name="printer" size={16} />
            Print
          </button>
        </div>
      </header>

      <section
        className="zrv-ir-card zrv-hr-sv-catrep-top"
        aria-label="Report filter and overall score"
      >
        <label className="zrv-ir-field zrv-hr-sv-catrep-year" htmlFor="sv-cat-year">
          <span>Survey year</span>
          <select
            id="sv-cat-year"
            value={scope ?? ''}
            onChange={(event) => setPicked(event.target.value)}
            disabled={filters.status !== 'ready'}
            aria-describedby="sv-cat-questionnaire"
          >
            {choices.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          {scope && (
            <small id="sv-cat-questionnaire" className="zrv-hr-sv-catrep-q">
              <OrvexaIcon name="clipboard-list" size={13} /> {questionnaire}
              {data ? ` · ${data.categories.length} categories` : ''}
            </small>
          )}
        </label>
        <Card
          index={0}
          icon="gauge"
          label="Overall survey score"
          theme="primary"
          aside={
            <Hint>
              {data ? (data.weighted ? 'Weighted by category' : 'Average of all answers') : ''}
            </Hint>
          }
        >
          {report.status === 'error' || filters.status === 'error' ? (
            <EmptyState kind="error" variant="compact" title="Unavailable" role={null} />
          ) : data && !data.hasData ? (
            <EmptyState variant="compact" title={`No responses for ${scopeLabel || 'this year'}`} />
          ) : (
            <Hero
              value={data ? Math.round(data.overall.weightedPercent ?? 0) : undefined}
              suffix="%"
              unit={data ? `${fixed(data.overall.weightedScore)} / 5` : ''}
            />
          )}
          <Foot>
            {data
              ? `${data.selectedYear || 'All Years'} · ${data.overall.responses} answers`
              : 'Loading…'}
          </Foot>
        </Card>
      </section>

      {report.status === 'loading' && !report.data ? (
        <div className="zrv-route-loading">
          <ContentSkeleton variant="table" label={`Loading ${TITLE}`} pageChrome stats />
        </div>
      ) : report.status === 'ready' ? (
        data.hasData ? (
          <>
            <ul className="zrv-hr-sv-legend zrv-hr-sv-catrep-legend" aria-label="Answers">
              {ANSWERS.map((name, at) => (
                <li key={name}>
                  <i className={TONES[at]} />
                  {name}
                </li>
              ))}
            </ul>
            {data.categories.map((category, index) => (
              <CategoryCard key={category.key} category={category} index={index} />
            ))}
          </>
        ) : (
          <section className="zrv-ir-card zrv-hr-sv-pad">
            <EmptyState
              title={`No survey responses for ${scopeLabel || data.selectedYear || 'this year'}`}
              text={questionnaire}
            />
          </section>
        )
      ) : (
        <section className="zrv-ir-card zrv-hr-sv-pad">
          <ResourceState
            resource={filters.status === 'ready' ? report : filters}
            label={filters.status === 'ready' ? 'category report' : 'survey years'}
            empty="No category data."
          >
            {() => null}
          </ResourceState>
        </section>
      )}
    </div>
  )
}

function CategoryCard({ category, index }) {
  const { total } = category
  const departments = [...category.departments].sort((left, right) =>
    left.department.localeCompare(right.department),
  )
  const titleId = `sv-cat-${category.key}`
  return (
    <section className="zrv-ir-card zrv-hr-sv-catrep" aria-labelledby={titleId}>
      <header className="zrv-hr-sv-catrep__head">
        <span className="zrv-hr-sv-catrep__n" aria-hidden="true">
          {index + 1}
        </span>
        <div className="zrv-hr-sv-catrep__titles">
          <h2 id={titleId}>{category.en}</h2>
          {category.ar && (
            <p lang="ar" dir="rtl">
              {category.ar}
            </p>
          )}
          <small>
            {category.questionCount} questions · {total.responses} answers
            {category.weight !== null && ` · weight ${category.weight}%`}
          </small>
        </div>
        <div className="zrv-hr-sv-catrep__score">
          <b>{pct(total.weightedPercent)}</b>
          <small>{fixed(total.weightedScore)} / 5</small>
        </div>
      </header>
      {total.responses ? (
        <div className="zrv-hr-sv-catrep__wrap">
          <table className="zrv-hr-sv-catrep__table">
            <caption className="zrv-hr-sr">{category.en}: total by department</caption>
            <thead>
              <tr>
                <th scope="col">Department</th>
                <th scope="col">Answers</th>
                {ANSWERS.map((name, at) => (
                  <th key={name} scope="col">
                    <i className={TONES[at]} aria-hidden="true" />
                    {name}
                  </th>
                ))}
                <th scope="col">Weighted score</th>
                <th scope="col">Weighted %</th>
              </tr>
            </thead>
            <tbody>
              {departments.map((row) => (
                <ScoreRow key={row.department} label={row.department} score={row.score} />
              ))}
            </tbody>
            <tfoot>
              <ScoreRow label="All departments / Total" score={total} />
            </tfoot>
          </table>
        </div>
      ) : (
        <EmptyState variant="compact" title="No answers in this category" />
      )}
    </section>
  )
}

function ScoreRow({ label, score }) {
  const shares = [score.stronglyAgree, score.agree, score.disagree, score.stronglyDisagree]
  return (
    <tr>
      <th scope="row">{label}</th>
      <td>{score.responses}</td>
      {score.counts.map((count, at) => (
        <td key={ANSWERS[at]}>
          {count}
          <small>{pct(shares[at])}</small>
        </td>
      ))}
      <td>{fixed(score.weightedScore)}</td>
      <td>
        <span className="zrv-hr-sv-catrep__bar" aria-hidden="true">
          <i style={{ width: `${score.weightedPercent ?? 0}%` }} />
        </span>
        {pct(score.weightedPercent)}
      </td>
    </tr>
  )
}
