// Employee Survey Report print sheet — approved light-green design.
//
// Print-only document rendered through a portal when the user prints, so the
// application dashboard (filters, dropdowns, buttons) is never the print
// target. Every value comes from the report the screen already loaded (no
// new calculations, weightings or fields): the overall engagement score and
// the per-section scores/weights, the selected question's score and its
// Strongly Agree/Agree/Disagree/Strongly Disagree split, the category
// score, and the age/job-level/department/experience/year stacked bars.
// The application stores no survey period dates, no participation rate
// (there is no eligible-respondent denominator), no employee suggestions
// and no consent statement, so none are shown or invented — the ribbon and
// panels reuse the applied filters, selected years and actual answer
// counts instead, and "Top Strengths" simply lists the sections with the
// highest actual percentages (display order only, no new formula).
import { ANSWERS } from '../../employee-services/employee-survey/surveyService.js'

const clean = (value) => (value == null || String(value).trim() === '' ? '' : String(value).trim())
const EMERALD = '#28634F'
const SAGE = '#A8BFB2'
const MINT = '#E7F1EB'

// Null/NaN/Infinity-safe percent: returns null when there is no usable value.
const num = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}
const pctText = (value) => {
  const n = num(value)
  return n === null ? '—' : `${Math.round(n)}%`
}
const clamp100 = (value) => {
  const n = num(value)
  return n === null ? 0 : Math.min(100, Math.max(0, n))
}
const scoreText = (score) => {
  const v = num(score?.weightedScore)
  return v === null ? '—' : `${v} / 5`
}

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
}
const icon = (cls, children) => (
  <svg {...iconProps} className={cls}>
    {children}
  </svg>
)
const PEOPLE_ICON = icon(
  'zrv-hr-sv-print__org-icon',
  <>
    <circle cx="9" cy="8" r="3.2" stroke={EMERALD} strokeWidth="1.8" />
    <path
      d="M3.5 20c1-3.6 3-5.2 5.5-5.2s4.5 1.6 5.5 5.2M16 5.5a3.2 3.2 0 0 1 0 5.8M17.5 14.9c1.7.7 2.7 2.3 3.2 5.1"
      stroke={EMERALD}
      strokeWidth="1.8"
    />
  </>,
)
const CAL_ICON = icon(
  'zrv-hr-sv-print__ribbon-icon',
  <>
    <rect x="3.5" y="5" width="17" height="16" rx="2.5" stroke="#FFFFFF" strokeWidth="1.8" />
    <path d="M3.5 10h17M8 2.8V7M16 2.8V7" stroke="#FFFFFF" strokeWidth="1.8" />
  </>,
)
const USERS_ICON = icon(
  'zrv-hr-sv-print__ribbon-icon',
  <>
    <circle cx="9" cy="8" r="3.2" stroke="#FFFFFF" strokeWidth="1.8" />
    <path
      d="M3.5 20c1-3.6 3-5.2 5.5-5.2s4.5 1.6 5.5 5.2M16 5.5a3.2 3.2 0 0 1 0 5.8M17.5 14.9c1.7.7 2.7 2.3 3.2 5.1"
      stroke="#FFFFFF"
      strokeWidth="1.8"
    />
  </>,
)
const CHART_ICON = icon(
  'zrv-hr-sv-print__head-icon',
  <path d="M4 20V10M10 20V4M16 20v-8M2 20h20" stroke="#FFFFFF" strokeWidth="1.8" />,
)
const CHECK_ICON = icon(
  'zrv-hr-sv-print__check-icon',
  <path d="M5 12.5l4.5 4.5L19 7.5" stroke={EMERALD} strokeWidth="2.2" />,
)

const ILLUSTRATION = (
  <svg viewBox="0 0 320 124" className="zrv-hr-sv-print__illustration" aria-hidden="true">
    <path d="M6 34C90 6 220 6 312 32" fill="none" stroke={SAGE} strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" />
    <path d="M4 96C100 120 220 118 314 88" fill="none" stroke={EMERALD} strokeWidth="1.8" opacity="0.6" />
    <path d="M30 112C120 126 230 122 300 102" fill="none" stroke={SAGE} strokeWidth="1.6" />
    <g fill={MINT} stroke={SAGE} strokeWidth="1.4" opacity="0.9">
      <rect x="16" y="54" width="26" height="34" rx="2" />
      <rect x="46" y="62" width="20" height="26" rx="2" />
      <rect x="264" y="58" width="24" height="30" rx="2" />
    </g>
    {/* survey clipboard */}
    <g>
      <rect x="124" y="14" width="82" height="102" rx="9" fill="#FFFFFF" stroke={EMERALD} strokeWidth="2.6" />
      <rect x="150" y="5" width="30" height="16" rx="6" fill={EMERALD} />
      <circle cx="165" cy="13" r="3" fill="#FFFFFF" />
      <path d="M138 42h54M138 56h54M138 70h38" stroke={SAGE} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M141 42l3 3 5-6M141 56l3 3 5-6M141 70l3 3 5-6" fill="none" stroke={EMERALD} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M132 42h4M132 56h4M132 70h4" stroke={EMERALD} strokeWidth="2.4" strokeLinecap="round" opacity="0.55" />
      <path d="M140 92h50" stroke={MINT} strokeWidth="5" strokeLinecap="round" />
      <path d="M140 92h30" stroke={EMERALD} strokeWidth="5" strokeLinecap="round" />
    </g>
    {/* speech bubbles with stars */}
    <g>
      <path d="M62 26h52a8 8 0 0 1 8 8v12a8 8 0 0 1-8 8H84l-12 10v-10H62a8 8 0 0 1-8-8V34a8 8 0 0 1 8-8z" fill={MINT} stroke={EMERALD} strokeWidth="2" />
      <path d="M88 32l1.7 3.6 4 .5-2.9 2.8.7 4-3.5-1.9-3.5 1.9.7-4-2.9-2.8 4-.5z" fill={EMERALD} />
      <path d="M216 52h46a7 7 0 0 1 7 7v10a7 7 0 0 1-7 7h-24l-10 9v-9h-12a7 7 0 0 1-7-7V59a7 7 0 0 1 7-7z" fill="#FFFFFF" stroke={SAGE} strokeWidth="1.8" />
      <path d="M239 58l1.5 3.1 3.4.5-2.5 2.4.6 3.4-3-1.6-3 1.6.6-3.4-2.5-2.4 3.4-.5z" fill={EMERALD} opacity="0.8" />
    </g>
    {/* employee group */}
    <g>
      <circle cx="86" cy="78" r="8" fill={EMERALD} />
      <path d="M70 104c2-9 8-13 16-13s14 4 16 13z" fill={EMERALD} />
      <circle cx="112" cy="82" r="6.5" fill={SAGE} />
      <path d="M99 104c1.6-7 6-10.5 13-10.5s11.4 3.5 13 10.5z" fill={SAGE} />
    </g>
    {/* circular analytics badge */}
    <g>
      <circle cx="262" cy="34" r="19" fill="#FFFFFF" stroke={EMERALD} strokeWidth="2.4" />
      <path d="M252 42V34M259 42V29M266 42V32M273 42V26" stroke={EMERALD} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M249 45h27" stroke={SAGE} strokeWidth="2" strokeLinecap="round" />
    </g>
    <circle cx="104" cy="40" r="2.4" fill={EMERALD} />
    <circle cx="230" cy="102" r="2.4" fill={SAGE} />
  </svg>
)

const FOOTER_WAVE = (
  <svg viewBox="0 0 600 44" preserveAspectRatio="none" className="zrv-hr-sv-print__footer-wave" aria-hidden="true">
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16v28H0z" fill={EMERALD} opacity="0.35" />
    <path d="M0 34C140 16 300 44 440 26S580 16 600 22v22H0z" fill={EMERALD} opacity="0.75" />
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16" fill="none" stroke={SAGE} strokeWidth="1.6" />
    <path d="M0 12C160 0 320 20 600 4" fill="none" stroke={MINT} strokeWidth="1.4" />
  </svg>
)

// Semicircular gauge: the filled arc is exactly percent/100 of the semicircle.
function Gauge({ percent, big, small }) {
  const frac = clamp100(percent) / 100
  const r = 52
  const len = Math.PI * r
  return (
    <div className="zrv-hr-sv-print__gauge">
      <svg viewBox="0 0 120 68" className="zrv-hr-sv-print__gauge-svg" aria-hidden="true">
        <path d={`M8 62 A${r} ${r} 0 0 1 112 62`} fill="none" stroke={MINT} strokeWidth="11" strokeLinecap="round" />
        <path
          d={`M8 62 A${r} ${r} 0 0 1 112 62`}
          fill="none"
          stroke={EMERALD}
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={`${frac * len} ${len}`}
        />
      </svg>
      <b className="zrv-hr-sv-print__gauge-big">{big}</b>
      {small ? <small className="zrv-hr-sv-print__gauge-small">{small}</small> : null}
    </div>
  )
}

const TONE_CLASS = ['zrv-hr-sv-print__seg--sa', 'zrv-hr-sv-print__seg--a', 'zrv-hr-sv-print__seg--d', 'zrv-hr-sv-print__seg--sd']

function SegmentedBar({ values }) {
  return (
    <span className="zrv-hr-sv-print__segmented" role="img" aria-label={ANSWERS.map((name, at) => `${name} ${pctText(values[at])}`).join(', ')}>
      {values.map(
        (value, at) =>
          num(value) > 0 && (
            <i key={ANSWERS[at]} className={TONE_CLASS[at]} style={{ flexGrow: clamp100(value) }}>
              {clamp100(value) >= 9 ? pctText(value) : ''}
            </i>
          ),
      )}
    </span>
  )
}

function StackedRows({ chart, emptyText }) {
  if (!chart?.rows?.length) return <p className="zrv-hr-sv-print__empty">{emptyText}</p>
  return (
    <ul className="zrv-hr-sv-print__bars">
      {chart.rows.map((row) => (
        <li key={row.label} className="zrv-hr-sv-print__bar-row">
          <span className="zrv-hr-sv-print__bar-label" title={row.label}>
            {row.label}
          </span>
          <SegmentedBar values={row.values} />
        </li>
      ))}
    </ul>
  )
}

const PanelHead = ({ title }) => (
  <header className="zrv-hr-sv-print__panel-head">
    <h3>{title}</h3>
  </header>
)

/**
 * Props are the resolved report values the screen already holds: overall
 * ({ hasData, score, sections }), result (distribution: { hasData, score,
 * charts } or null), question ({ en, sectionEn } or null), applied filters
 * ({ age, jobLevel, department, experience }), categoryApplied
 * ({ category, department }), categoryScore ({ hasData, questionCount,
 * score } or null), yearsApplied (string[]), yearChart ({ rows } or null)
 * and activeFilters (count of non-All demographic filters).
 */
export default function SurveyReportPrintSheet({
  overall = null,
  result = null,
  question = null,
  applied = {},
  categoryApplied = null,
  categoryScore = null,
  yearsApplied = [],
  yearChart = null,
  activeFilters = 0,
}) {
  const overallScore = overall?.hasData ? overall.score : null
  const sections = overall?.sections ?? []
  const score = result?.hasData ? result.score : null
  const agreePct = score ? num(score.stronglyAgree) + num(score.agree) : null
  const disagreePct = score ? num(score.disagree) + num(score.stronglyDisagree) : null

  const strengths = sections
    .filter((section) => num(section.score?.weightedPercent) !== null)
    .slice()
    .sort((a, b) => num(b.score.weightedPercent) - num(a.score.weightedPercent))
    .slice(0, 2)

  const scopeParts = []
  if (clean(applied.age) && applied.age !== '__ALL__') scopeParts.push(`Age: ${applied.age}`)
  if (clean(applied.jobLevel) && applied.jobLevel !== '__ALL__')
    scopeParts.push(`Job level: ${applied.jobLevel}`)
  if (clean(applied.department) && applied.department !== '__ALL__')
    scopeParts.push(`Department: ${applied.department}`)
  if (clean(applied.experience) && applied.experience !== '__ALL__')
    scopeParts.push(`Experience: ${applied.experience}`)
  const scopeText = scopeParts.length ? scopeParts.join(' · ') : 'All respondents'
  const yearsText = yearsApplied?.length ? yearsApplied.join(' · ') : 'All years'
  const answersText = num(overallScore?.responses) !== null ? `${overallScore.responses} answers` : score?.responses != null ? `${score.responses} answers` : '—'
  const catDept = categoryApplied?.department
  const catDeptText =
    !catDept || catDept === '__USE_TOP__'
      ? applied.department && applied.department !== '__ALL__'
        ? applied.department
        : 'Department above'
      : catDept === '__ALL__'
        ? 'All departments'
        : catDept

  const demoGroups = [
    ['By Age', result?.charts?.age?.chart],
    ['By Job Level', result?.charts?.job?.chart],
    ['By Department', result?.charts?.department?.chart],
    ['By Experience', result?.charts?.experience?.chart],
  ]

  return (
    <article className="zrv-hr-sv-print" dir="ltr" aria-hidden="true">
      <header>
        <div className="zrv-hr-sv-print__brandrow">
          <div className="zrv-hr-sv-print__brand">
            <span className="zrv-hr-sv-print__brand-main">ZAMIL PLASTIC</span>
            <span className="zrv-hr-sv-print__brand-sub">DIGITALIZATION</span>
          </div>
          <div className="zrv-hr-sv-print__org">
            {PEOPLE_ICON}
            <span>
              <span className="zrv-hr-sv-print__org-main">HUMAN RESOURCES</span>
              <span className="zrv-hr-sv-print__org-sub">EMPLOYEE SERVICES</span>
            </span>
          </div>
        </div>
        <div className="zrv-hr-sv-print__titleblock">
          <div className="zrv-hr-sv-print__title">
            <span className="zrv-hr-sv-print__title-accent" aria-hidden="true" />
            <div>
              <h1>
                <span className="zrv-hr-sv-print__title-strong">Employee</span>
                <span className="zrv-hr-sv-print__title-soft">Survey Report</span>
              </h1>
              <p className="zrv-hr-sv-print__subtitle">
                A summary of employee feedback and satisfaction across key workplace areas.
              </p>
            </div>
          </div>
          {ILLUSTRATION}
        </div>
      </header>

      <section className="zrv-hr-sv-print__ribbonbar">
        <div className="zrv-hr-sv-print__ribbon-cell">
          {USERS_ICON}
          <div>
            <small>Survey Title</small>
            <b>Employee Survey Report</b>
          </div>
        </div>
        <span className="zrv-hr-sv-print__ribbon-div" aria-hidden="true" />
        <div className="zrv-hr-sv-print__ribbon-cell">
          {CAL_ICON}
          <div>
            <small>Survey Year</small>
            <b>{yearsText}</b>
          </div>
        </div>
        <span className="zrv-hr-sv-print__ribbon-div" aria-hidden="true" />
        <div className="zrv-hr-sv-print__ribbon-cell">
          {PEOPLE_ICON}
          <div>
            <small>Respondent Scope</small>
            <b>{scopeText}</b>
          </div>
        </div>
        <span className="zrv-hr-sv-print__ribbon-div" aria-hidden="true" />
        <div className="zrv-hr-sv-print__ribbon-cell">
          {CHART_ICON}
          <div>
            <small>Answers</small>
            <b>{answersText}</b>
          </div>
        </div>
      </section>

      <section>
        <div>
          <PanelHead title="Overall Engagement" />
          <div className="zrv-hr-sv-print__gauge-body">
            <Gauge
              percent={overallScore?.weightedPercent}
              big={
                overallScore
                  ? `${scoreText(overallScore)} · ${pctText(overallScore.weightedPercent)}`
                  : '—'
              }
              small={overallScore ? `${overallScore.responses} answers · ${scopeText}` : 'No responses for this selection.'}
            />
          </div>
        </div>

        <div>
          <PanelHead title="Satisfaction by Area" />
          <ul className="zrv-hr-sv-print__sat">
            {sections.length ? (
              sections.map((section) => {
                const percent = section.score?.weightedPercent
                return (
                  <li key={section.key} className="zrv-hr-sv-print__sat-row">
                    <span className="zrv-hr-sv-print__sat-name" title={section.en}>
                      {section.en}
                    </span>
                    <span className="zrv-hr-sv-print__sat-weight">{section.weight}%</span>
                    <span className="zrv-hr-sv-print__sat-track">
                      <i style={{ width: `${clamp100(percent)}%` }} />
                    </span>
                    <b>{pctText(percent)}</b>
                  </li>
                )
              })
            ) : (
              <li className="zrv-hr-sv-print__empty">No survey data.</li>
            )}
          </ul>
        </div>
      </section>

      <section>
        <div>
          <PanelHead title="Key Metrics" />
          <div className="zrv-hr-sv-print__metrics">
            <div className="zrv-hr-sv-print__metric">
              <small>Overall Engagement Score</small>
              <Gauge
                percent={overallScore?.weightedPercent}
                big={overallScore ? pctText(overallScore.weightedPercent) : '—'}
                small={overallScore ? `${scoreText(overallScore)} weighted` : undefined}
              />
            </div>
            <span className="zrv-hr-sv-print__metric-div" aria-hidden="true" />
            <div className="zrv-hr-sv-print__metric">
              <small>Selected Question Score</small>
              <Gauge
                percent={score?.weightedPercent}
                big={score ? pctText(score.weightedPercent) : '—'}
                small={score ? `${scoreText(score)} weighted` : undefined}
              />
            </div>
          </div>
          <div className="zrv-hr-sv-print__metric-list">
            <div>
              <small>Overall Answers</small>
              <b>{overallScore ? overallScore.responses : '—'}</b>
            </div>
            <div>
              <small>Selected Question Answers</small>
              <b>{score ? score.responses : '—'}</b>
            </div>
            <div>
              <small>Filters Applied</small>
              <b>{activeFilters ? `${activeFilters}` : 'All respondents'}</b>
            </div>
          </div>
        </div>

        <div>
          <PanelHead title="Top Strengths" />
          {strengths.length ? (
            <ul className="zrv-hr-sv-print__strengths">
              {strengths.map((section) => (
                <li key={section.key}>
                  {CHECK_ICON}
                  <span>
                    <b>{section.en}</b>
                    <small>{pctText(section.score.weightedPercent)} · weight {section.weight}%</small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="zrv-hr-sv-print__empty-pad">No section results available.</p>
          )}
          <p className="zrv-hr-sv-print__note">Highest section results from the weighted overall score.</p>
        </div>
      </section>

      <section>
        <div>
          <PanelHead title="Agreement" />
          <div className="zrv-hr-sv-print__agreement">
            <div className="zrv-hr-sv-print__agreement-head">
              <span className="zrv-hr-sv-print__agreement-big">{agreePct === null ? '—' : pctText(agreePct)}</span>
              <span className="zrv-hr-sv-print__agreement-sub">
                agree or strongly agree
                {disagreePct !== null ? ` · ${pctText(disagreePct)} disagree` : ''}
              </span>
            </div>
            {score ? (
              <SegmentedBar
                values={[score.stronglyAgree, score.agree, score.disagree, score.stronglyDisagree]}
              />
            ) : (
              <p className="zrv-hr-sv-print__empty">No responses for this selection.</p>
            )}
            <div className="zrv-hr-sv-print__legend">
              {ANSWERS.map((name, at) => (
                <span key={name}>
                  <i className={TONE_CLASS[at]} />
                  {name}
                  {score ? ` ${pctText([score.stronglyAgree, score.agree, score.disagree, score.stronglyDisagree][at])}` : ''}
                </span>
              ))}
            </div>
            <p className="zrv-hr-sv-print__note">Response agreement for the selected question{score ? ` · ${score.responses} answers` : ''}.</p>
          </div>
        </div>

        <div>
          <PanelHead title="Selected Question Summary" />
          <div className="zrv-hr-sv-print__question">
            <small>{clean(question?.sectionEn) || 'Survey category'}</small>
            <p dir="auto">{clean(question?.en) || '—'}</p>
            <div className="zrv-hr-sv-print__question-metrics">
              <div>
                <small>Weighted Score</small>
                <b>{score ? `${scoreText(score)} · ${pctText(score.weightedPercent)}` : '—'}</b>
              </div>
              <div>
                <small>Answers</small>
                <b>{score ? score.responses : '—'}</b>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section>
        <PanelHead title="Category" />
        <div className="zrv-hr-sv-print__category-grid">
          <div>
            <small>Survey Category</small>
            <b>{clean(categoryApplied?.category) || '—'}</b>
          </div>
          <div>
            <small>Department / Business Unit</small>
            <b>{catDeptText}</b>
          </div>
          <div>
            <small>Questions</small>
            <b>{num(categoryScore?.questionCount) !== null && categoryScore?.hasData ? categoryScore.questionCount : '—'}</b>
          </div>
          <div>
            <small>Category Weighted Score</small>
            <b>
              {categoryScore?.hasData
                ? `${scoreText(categoryScore.score)} · ${pctText(categoryScore.score.weightedPercent)}`
                : '—'}
            </b>
          </div>
          <div>
            <small>Category Answers</small>
            <b>{categoryScore?.hasData ? categoryScore.score.responses : '—'}</b>
          </div>
          <div>
            <small>Respondent Scope</small>
            <b>{scopeText}</b>
          </div>
        </div>
      </section>

      <section aria-label="Demographic breakdowns">
        {demoGroups.map(([title, chart]) => (
          <div key={title}>
            <PanelHead title={title} />
            <div className="zrv-hr-sv-print__demo-body">
              <div className="zrv-hr-sv-print__legend zrv-hr-sv-print__legend--mini">
                {ANSWERS.map((name, at) => (
                  <span key={name}>
                    <i className={TONE_CLASS[at]} />
                    {name}
                  </span>
                ))}
              </div>
              <StackedRows chart={chart} emptyText="No responses for this selection." />
            </div>
          </div>
        ))}
        {yearChart?.rows?.length > 0 && (
          <div>
            <PanelHead title="By Survey Year" />
            <div className="zrv-hr-sv-print__demo-body">
              <StackedRows chart={yearChart} emptyText="No responses for this selection." />
            </div>
          </div>
        )}
      </section>

      <footer className="zrv-hr-sv-print__footer">
        {FOOTER_WAVE}
        <div className="zrv-hr-sv-print__footer-row">
          <span>ZAMIL DIGITALIZATION / HUMAN RESOURCES</span>
        </div>
      </footer>
    </article>
  )
}
