// Performance Appraisal print sheet.
//
// Print-only document rendered through a portal when the user prints, so the
// application screen is never the print target. Every value comes from the
// editor/record the page already holds (no new fields): the employee, the
// appraiser, the period, the 20 criteria with ratings and explanations, the
// overall average and grade with its scale description, the grade
// distribution, the development goals, the training needed, both remarks and
// the drawn signatures with their dates. Printed in the language currently
// selected on screen (English or Arabic); blank values are simply omitted.
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { filledLines, yearsUntil } from './appraisalModel.js'

const clean = (value) => (value == null || String(value).trim() === '' ? '' : String(value).trim())
const np = (value) => clean(value) || 'Not provided'

// A signature is stored as a drawn image with its date; legacy records only
// hold a date string. Mirrors signatureOf in AppraisalPage.
const signatureOf = (value) => {
  if (!value) return { image: null, date: null }
  if (typeof value === 'string') {
    return value.startsWith('data:image')
      ? { image: value, date: null }
      : { image: null, date: value }
  }
  return { image: value.image ?? null, date: value.date ?? null }
}
const textBlock = (label, value) =>
  clean(value) ? (
    <div className="zrv-hr-apr-print__text-block">
      <small>{label}</small>
      <p>{clean(value)}</p>
    </div>
  ) : null

const listBlock = (label, values) =>
  values.length ? (
    <div className="zrv-hr-apr-print__text-block">
      <small>{label}</small>
      <ol className="zrv-hr-apr-print__list">
        {values.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ol>
    </div>
  ) : null

export default function AppraisalPrintSheet({
  employee,
  appraiser,
  period,
  form,
  saved,
  criteria,
  scale,
  distribution,
  result,
  band,
  average,
  rated,
  arabic,
  today,
  statusLabel,
  T,
}) {
  const info = T.employeeStep.info
  const periodLabel = period?.label ? `${period.label} (${enDate(period.from)} – ${enDate(period.to)})` : ''
  const years = (from, serverValue) => {
    if (!employee) return ''
    const value = serverValue ?? yearsUntil(from, period?.to, today)
    return value == null ? '' : `${Number(value).toFixed(1)}`
  }
  const employeeSig = signatureOf(form.signatures.employee)
  const appraiserSig = signatureOf(form.signatures.appraiser)
  const signBlock = (name, roleLabel, sig) => (
    <div className="zrv-hr-apr-print__sign">
      <div className="zrv-hr-apr-print__sign-space">
        {sig.image ? (
          <img className="zrv-hr-apr-print__sign-img" src={sig.image} alt="" />
        ) : (
          <span className="zrv-hr-apr-print__sign-empty">{T.meetingStep.notSigned}</span>
        )}
      </div>
      <div className="zrv-hr-apr-print__sign-line" />
      <b>{np(name)}</b>
      <small>
        {roleLabel}
        {sig.date ? ` · ${T.meetingStep.signedOn(enDate(sig.date))}` : ''}
      </small>
    </div>
  )

  return (
    <article className="zrv-hr-apr-print" dir={arabic ? 'rtl' : 'ltr'} aria-hidden="true">
      <header className="zrv-hr-apr-print__masthead">
        <div className="zrv-hr-apr-print__brand">
          <span className="zrv-hr-apr-print__brand-main">ZAMIL PLASTIC</span>
          <span className="zrv-hr-apr-print__brand-sub">DIGITALIZATION</span>
        </div>
        <div className="zrv-hr-apr-print__org">{T.title.toUpperCase()}</div>
      </header>

      <div className="zrv-hr-apr-print__title-row">
        <h1>{T.title}</h1>
        <span className="zrv-hr-apr-print__badge">
          {saved?.appraisalNumber ? `#${saved.appraisalNumber}` : statusLabel}
        </span>
      </div>

      <section className="zrv-hr-apr-print__section">
        <div className="zrv-hr-apr-print__section-head">
          <span className="zrv-hr-apr-print__section-num">01</span>
          <h3>{T.employeeStep.title}</h3>
          <span className="zrv-hr-apr-print__section-note">{info.appraiser}</span>
        </div>
        <div className="zrv-hr-apr-print__grid">
          <div className="zrv-hr-apr-print__field">
            <small>{info.employeeNumber}</small>
            <b>{np(employee?.employeeNumber)}</b>
          </div>
          <div className="zrv-hr-apr-print__field">
            <small>{T.ticket.employee}</small>
            <b>{np(employee?.name)}</b>
          </div>
          <div className="zrv-hr-apr-print__field">
            <small>{info.jobTitle}</small>
            <b>{np(employee?.jobTitle)}</b>
          </div>
          <div className="zrv-hr-apr-print__field">
            <small>{info.grade}</small>
            <b>{np(employee?.grade)}</b>
          </div>
          <div className="zrv-hr-apr-print__field">
            <small>{info.company}</small>
            <b>{np(employee?.companyName)}</b>
          </div>
          <div className="zrv-hr-apr-print__field">
            <small>{info.department}</small>
            <b>{np(employee?.departmentName)}</b>
          </div>
          <div className="zrv-hr-apr-print__field">
            <small>{info.yearsCompany}</small>
            <b>{np(years(employee?.joinedDate, employee?.yearsInCompany))}</b>
          </div>
          <div className="zrv-hr-apr-print__field">
            <small>{info.yearsPosition}</small>
            <b>{np(years(employee?.positionDate, employee?.yearsInPosition))}</b>
          </div>
          <div className="zrv-hr-apr-print__field">
            <small>{info.appraiser}</small>
            <b>{np(appraiser?.name)}</b>
          </div>
          <div className="zrv-hr-apr-print__field">
            <small>{T.employeeStep.period}</small>
            <b>{np(periodLabel)}</b>
          </div>
          <div className="zrv-hr-apr-print__field">
            <small>{T.ticket.status}</small>
            <b>{statusLabel}</b>
          </div>
        </div>
      </section>

      <section className="zrv-hr-apr-print__section">
        <div className="zrv-hr-apr-print__section-head">
          <span className="zrv-hr-apr-print__section-num">02</span>
          <h3>{T.criteriaStep.title}</h3>
          <span className="zrv-hr-apr-print__section-note">
            {T.criteriaStep.rated(rated, criteria.length)}
          </span>
        </div>
        <table className="zrv-hr-apr-print__table">
          <thead>
            <tr>
              <th className="zrv-hr-apr-print__col-n">#</th>
              <th>{T.criteriaStep.explanationFor('').replace(/:$/, '') || 'Criterion'}</th>
              <th className="zrv-hr-apr-print__col-score">{T.resultStep.rating}</th>
              <th>{T.criteriaStep.explanation}</th>
            </tr>
          </thead>
          <tbody>
            {criteria.map((item, index) => {
              const entry = form.ratings[item.code] ?? { rating: null, explanation: '' }
              const score = entry.rating ?? ''
              return (
                <tr key={item.code}>
                  <td className="zrv-hr-apr-print__col-n">{index + 1}</td>
                  <td className="zrv-hr-apr-print__cell-label">{item.label}</td>
                  <td className="zrv-hr-apr-print__cell-score">
                    {score === '' ? '—' : `${score} / 5`}
                  </td>
                  <td className="zrv-hr-apr-print__cell-expl">{clean(entry.explanation) || '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>

      <section className="zrv-hr-apr-print__section">
        <div className="zrv-hr-apr-print__section-head">
          <span className="zrv-hr-apr-print__section-num">03</span>
          <h3>{T.resultStep.title}</h3>
        </div>
        <div className="zrv-hr-apr-print__result">
          <div className="zrv-hr-apr-print__result-cell">
            <small>{T.resultStep.rating}</small>
            <b>
              {average}
              <em> / 5</em>
            </b>
            <span>{T.resultStep.criteria(rated, criteria.length)}</span>
          </div>
          <div className="zrv-hr-apr-print__result-cell zrv-hr-apr-print__result-grade">
            <small>{T.resultStep.grade}</small>
            <b>{result.band?.grade ?? '—'}</b>
            <span>{band ? `${band.title} · ${band.range}` : T.resultStep.notRated}</span>
          </div>
          <div className="zrv-hr-apr-print__result-cell zrv-hr-apr-print__result-desc">
            <small>{T.resultStep.description}</small>
            <b className="zrv-hr-apr-print__result-desc-title">
              {band ? band.title : '—'}
            </b>
            <p>{band ? band.description : T.resultStep.rateFirst}</p>
          </div>
        </div>
        <table className="zrv-hr-apr-print__table zrv-hr-apr-print__dist">
          <thead>
            <tr>
              <th>{T.resultStep.distribution}</th>
              <th>A</th>
              <th>B</th>
              <th>C</th>
              <th>D</th>
              <th>E</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="zrv-hr-apr-print__cell-label">{T.resultStep.percentage}</td>
              {['A', 'B', 'C', 'D', 'E'].map((grade) => (
                <td key={grade} className={result.band?.grade === grade ? 'zrv-hr-apr-print__cell-mine' : ''}>
                  {distribution[grade]}%
                </td>
              ))}
            </tr>
            <tr>
              <td className="zrv-hr-apr-print__cell-label">{T.resultStep.allowed}</td>
              {['A', 'B', 'C', 'D', 'E'].map((grade) => (
                <td key={grade} className={result.band?.grade === grade ? 'zrv-hr-apr-print__cell-mine' : ''}>
                  {result.quotas[grade]}
                </td>
              ))}
            </tr>
            <tr>
              <td className="zrv-hr-apr-print__cell-label">{T.resultStep.allocated}</td>
              {['A', 'B', 'C', 'D', 'E'].map((grade) => (
                <td key={grade} className={result.band?.grade === grade ? 'zrv-hr-apr-print__cell-mine' : ''}>
                  {result.allocation[grade]}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        <table className="zrv-hr-apr-print__table zrv-hr-apr-print__scale">
          <thead>
            <tr>
              <th>{T.employeeStep.scale}</th>
              <th>{T.resultStep.range ?? T.resultStep.grade}</th>
              <th>{T.resultStep.description}</th>
            </tr>
          </thead>
          <tbody>
            {scale.map((item) => (
              <tr key={item.grade}>
                <td className="zrv-hr-apr-print__cell-label">
                  {item.grade} · {item.title}
                </td>
                <td className="zrv-hr-apr-print__cell-score">{item.range}</td>
                <td className="zrv-hr-apr-print__cell-expl">{item.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {listBlock(T.resultStep.goals, filledLines(form.goals))}
        {listBlock(T.resultStep.training, filledLines(form.training))}
      </section>

      <section className="zrv-hr-apr-print__section">
        <div className="zrv-hr-apr-print__section-head">
          <span className="zrv-hr-apr-print__section-num">04</span>
          <h3>{T.meetingStep.title}</h3>
        </div>
        <p className="zrv-hr-apr-print__ack">{T.meetingStep.acknowledgement}</p>
        <div className="zrv-hr-apr-print__remarks">
          {textBlock(T.meetingStep.employeeRemarks, form.employeeRemarks) || (
            <div className="zrv-hr-apr-print__text-block">
              <small>{T.meetingStep.employeeRemarks}</small>
              <p>—</p>
            </div>
          )}
          {textBlock(T.meetingStep.appraiserRemarks, form.appraiserRemarks) || (
            <div className="zrv-hr-apr-print__text-block">
              <small>{T.meetingStep.appraiserRemarks}</small>
              <p>—</p>
            </div>
          )}
        </div>
        <div className="zrv-hr-apr-print__signs">
          {signBlock(employee?.name, T.meetingStep.employeeRole, employeeSig)}
          {signBlock(appraiser?.name, T.meetingStep.appraiserRole, appraiserSig)}
        </div>
      </section>

      <footer className="zrv-hr-apr-print__footer">
        <span>ZAMIL DIGITALIZATION / HUMAN RESOURCES</span>
        <span>01 / 01</span>
      </footer>
    </article>
  )
}
