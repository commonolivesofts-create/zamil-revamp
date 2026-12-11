import { enDate } from '../shared/hrFormat.js'

const np = (value) => {
  if (value === null || value === undefined) return 'Not provided'
  const text = String(value).trim()
  return text === '' ? 'Not provided' : text
}

/**
 * Circular score gauge (real JSX — a markup string would render as text):
 * soft-sage track, emerald progress arc, actual score in the centre, max
 * score below it and the evaluation result under the circle. Flat colours
 * only, so it prints exactly as designed.
 */
const CircularScoreSvg = ({ total, maxScore, resultText }) => {
  const percentage = maxScore > 0 ? Math.min((total / maxScore) * 100, 100) : 0
  const radius = 80
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference - (percentage / 100) * circumference

  return (
    <svg
      viewBox="0 0 200 200"
      className="zrv-hr-probation-gauge-svg"
      role="img"
      aria-label={`Score ${total} of ${maxScore}, ${resultText}`}
    >
      {/* Soft sage track */}
      <circle cx="100" cy="100" r={radius} fill="none" stroke="#E7F1EB" strokeWidth="12" />
      {/* Emerald progress arc */}
      <circle
        cx="100"
        cy="100"
        r={radius}
        fill="none"
        stroke="#28634F"
        strokeWidth="12"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        transform="rotate(-90 100 100)"
      />
      {/* Thin outer border */}
      <circle cx="100" cy="100" r="88" fill="none" stroke="#A8BFB2" strokeWidth="1" />
      {/* Centre score */}
      <text
        x="100"
        y="102"
        textAnchor="middle"
        fontSize="44"
        fontWeight="800"
        fill="#154B3B"
      >
        {total}
      </text>
      <text x="100" y="126" textAnchor="middle" fontSize="13" fill="#507966">
        / {maxScore}
      </text>
      <text
        x="100"
        y="168"
        textAnchor="middle"
        fontSize="13"
        fontWeight="700"
        fill="#154B3B"
      >
        {resultText}
      </text>
    </svg>
  )
}

const getResultText = (total, maxScore) => {
  if (maxScore <= 0) return 'Not Rated Yet'
  const percentage = Math.min((total / maxScore) * 100, 100)
  // 71+ = Acceptable, below 71 = Not Acceptable
  if (percentage >= 71) return 'Acceptable'
  return 'Not Acceptable'
}

// The editor stores each criterion's rating as 1–5 points (never a separate
// score field); an unrated criterion shows as not rated, not a guessed 5.
const ratingText = (criterion) => {
  const rating = Number(criterion.rating)
  return criterion.rating === '' || criterion.rating == null || Number.isNaN(rating)
    ? 'Not rated'
    : `${rating} / 5`
}

export default function ProbationPrintSheet({
  form,
  record,
  lookups,
  totalRating,
  resultLabel,
  preparedBy,
  approvedBy,
}) {
  // The editor computes the total from the 1–5 ratings; a standalone
  // totalRating field does not exist on the form, so fall back to summing.
  const total =
    totalRating ??
    (form?.lines || []).reduce((sum, line) => sum + (Number(line.rating) || 0), 0)
  const maxScore = 100
  const resultText = resultLabel ?? getResultText(total, maxScore)
  const employee = form?.employee
  const formType = form?.formType
  const criteria = form?.lines || []

  const employeeName = np(employee?.name)
  const employeeNumber = np(employee?.employeeNumber)
  const formTypeLabel = formType ? lookups.probation.formTypes.find((ft) => ft.code === formType)?.name || formType : 'Not selected'
  const department = np(employee?.departmentName)
  const jobTitle = np(employee?.position)
  const jobGrade = np(employee?.grade)
  // Joining date lives on the form (formDate), not only on the employee.
  const joiningDate = form?.formDate
    ? enDate(form.formDate)
    : employee?.startDate
      ? enDate(employee.startDate)
      : 'Not provided'
  const evalPeriodFrom = form?.fromDate ? enDate(form.fromDate) : 'Not provided'
  const evalPeriodTo = form?.toDate ? enDate(form.toDate) : 'Not provided'

  return (
    <section className="zrv-hr-probation-print" aria-hidden="true">
      <header className="zrv-hr-probation-print__header">
        <div className="zrv-hr-probation-print__brand">
          <div className="zrv-hr-probation-print__brand-main">ZAMIL PLASTIC</div>
          <div className="zrv-hr-probation-print__brand-sub">DIGITALIZATION</div>
        </div>
        <div className="zrv-hr-probation-print__org">HUMAN RESOURCES / RECRUITMENT</div>
      </header>

      <div className="zrv-hr-probation-print__title-row">
        <div>
          <h1 className="zrv-hr-probation-print__title">
            Probation evaluation
            <span className="zrv-hr-probation-print__title-sub">
              Performance appraisal for probation period
            </span>
          </h1>
        </div>
        <div className="zrv-hr-probation-print__score-badge">
          <span className="zrv-hr-print-badge">
            {resultText}
          </span>
        </div>
      </div>

      {/* Circular score indicator */}
      <div className="zrv-hr-probation-print__score-indicator">
        <CircularScoreSvg total={total} maxScore={maxScore} resultText={resultText} />
      </div>

      <div className="zrv-hr-probation-print__divider" />
      
      {/* Section 01: Employee Record */}
      <section className="zrv-hr-probation-print__section">
        <div className="zrv-hr-probation-print__section-head">
          <span className="zrv-hr-probation-print__section-num">01</span>
          <h3>Employee record</h3>
          <span className="zrv-hr-probation-print__section-sub">
            Personnel & evaluation details
          </span>
        </div>

        <div className="zrv-hr-probation-print__employee-grid">
          <div className="zrv-hr-probation-print__grid-row">
            <div className="zrv-hr-probation-print__grid-cell">
              <small>EMPLOYEE NAME</small>
              <b>{employeeName}</b>
            </div>
            <div className="zrv-hr-probation-print__grid-cell">
              <small>EMPLOYEE NUMBER</small>
              <b>{employeeNumber}</b>
            </div>
            <div className="zrv-hr-probation-print__grid-cell">
              <small>FORM TYPE</small>
              <b>{formTypeLabel}</b>
            </div>
          </div>

          <div className="zrv-hr-probation-print__grid-row">
            <div className="zrv-hr-probation-print__grid-cell">
              <small>DEPARTMENT</small>
              <b>{department}</b>
            </div>
            <div className="zrv-hr-probation-print__grid-cell">
              <small>JOB TITLE</small>
              <b>{jobTitle}</b>
            </div>
            <div className="zrv-hr-probation-print__grid-cell">
              <small>JOB GRADE</small>
              <b>{jobGrade}</b>
            </div>
          </div>

          <div className="zrv-hr-probation-print__grid-row">
            <div className="zrv-hr-probation-print__grid-cell">
              <small>JOINING DATE</small>
              <b>{joiningDate}</b>
            </div>
            <div className="zrv-hr-probation-print__grid-cell">
              <small>EVALUATION PERIOD FROM</small>
              <b>{evalPeriodFrom}</b>
            </div>
            <div className="zrv-hr-probation-print__grid-cell">
              <small>EVALUATION PERIOD TO</small>
              <b>{evalPeriodTo}</b>
            </div>
          </div>
        </div>
      </section>

      {/* Section 02: Performance Assessment */}
      <section className="zrv-hr-probation-print__section">
        <div className="zrv-hr-probation-print__section-head">
          <span className="zrv-hr-probation-print__section-num">02</span>
          <h3>Performance assessment</h3>
          <span className="zrv-hr-probation-print__section-sub">
            {criteria.length} criteria
          </span>
        </div>

        {criteria.length === 0 ? (
          <div className="zrv-hr-probation-print__empty-state">
            No evaluation criteria available
            <p>No ratings recorded</p>
          </div>
        ) : (
          <table className="zrv-hr-probation-print__table">
            <colgroup>
              <col className="zrv-hr-probation-print__col-criteria" />
              <col className="zrv-hr-probation-print__col-rating" />
            </colgroup>
            <thead>
              <tr>
                <th className="zrv-hr-probation-print__header">
                  EVALUATION CRITERIA
                </th>
                <th className="zrv-hr-probation-print__header">
                  RATING / SCORE
                </th>
              </tr>
            </thead>
            <tbody>
              {criteria.map((criterion, index) => (
                <tr key={index} className="zrv-hr-probation-print__row">
                  <td className="zrv-hr-probation-print__cell-criteria">
                    {criterion.param}
                  </td>
                  <td className="zrv-hr-probation-print__cell-rating">
                    {ratingText(criterion)}
                  </td>
                </tr>
              ))}
              <tr className="zrv-hr-probation-print__footer-row">
                <td className="zrv-hr-probation-print__footer-cell">
                  <small>TOTAL SCORE</small>
                  <b>{total} / 100</b>
                </td>
                <td className="zrv-hr-probation-print__footer-cell">
                  <small>EVALUATION RESULT</small>
                  <b>{resultText}</b>
                </td>
              </tr>
            </tbody>
          </table>
        )}
      </section>

      {/* Section 03: Evaluation Notes */}
      <section className="zrv-hr-probation-print__section">
        <div className="zrv-hr-probation-print__section-head">
          <span className="zrv-hr-probation-print__section-num">03</span>
          <h3>Evaluation notes</h3>
          <span className="zrv-hr-probation-print__section-sub">
            Comments &amp; suggestions
          </span>
        </div>

        <div className="zrv-hr-probation-print__comments-section">
          <small className="zrv-hr-probation-print__label">COMMENTS</small>
          <p className="zrv-hr-probation-print__comments-content">
            {np(form?.comment)}
          </p>
          <hr className="zrv-hr-probation-print__divider-small" />
        </div>

        <div className="zrv-hr-probation-print__suggestions-section">
          <small className="zrv-hr-probation-print__label">SUGGESTIONS</small>
          <p className="zrv-hr-probation-print__suggestions-content">
            {np(form?.comments)}
          </p>
          <hr className="zrv-hr-probation-print__divider-small" />
        </div>

        <div className="zrv-hr-probation-print__signoff">
          <div className="zrv-hr-probation-print__signoff-cell">
            <small>PREPARED & AGREED BY</small>
            <b>{np(preparedBy || record?.preparedBy)}</b>
          </div>
          <div className="zrv-hr-probation-print__signoff-cell">
            <small>APPROVED BY</small>
            <b>{np(approvedBy)}</b>
          </div>
        </div>
      </section>

      <footer className="zrv-hr-probation-print__footer">
        <div className="zrv-hr-probation-print__footer-left">
          ZAMIL DIGITALIZATION / HUMAN RESOURCES
        </div>
        <div className="zrv-hr-probation-print__footer-right">
          <span className="zrv-hr-probation-print__page-no" aria-hidden="true">01 / 01</span>
        </div>
      </footer>
    </section>
  )
}