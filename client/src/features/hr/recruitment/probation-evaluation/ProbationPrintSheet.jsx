import { enDate } from '../shared/hrFormat.js'

const np = (value) => {
  if (value === null || value === undefined) return 'Not provided'
  const text = String(value).trim()
  return text === '' ? 'Not provided' : text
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
  const reference = record?.evaluationNumber || ''

  // label/value pairs in reading order; the grid lays them out 3 per row and
  // the compact score cell spans the block on the right.
  const profileFields = [
    ['Employee', employeeName],
    ['Employee No.', employeeNumber],
    ['Form Type', formTypeLabel],
    ['Department', department],
    ['Job Title', jobTitle],
    ['Job Grade', jobGrade],
    ['Joining Date', joiningDate],
    ['Period From', evalPeriodFrom],
    ['Period To', evalPeriodTo],
  ]

  return (
    <section className="zrv-hr-probation-print" aria-hidden="true">
      <header className="zrv-hr-probation-print__header">
        <div className="zrv-hr-probation-print__brand">
          <img className="zrv-hr-probation-print__brand-img" src="/zamil-logo.png" width="398" height="157" alt="Zamil Plastics" />
        </div>
        <div className="zrv-hr-probation-print__org">
          <span className="zrv-hr-probation-print__org-main">Human Resources</span>
          <span className="zrv-hr-probation-print__org-sub">Recruitment &amp; Selection</span>
        </div>
      </header>

      <div className="zrv-hr-probation-print__title-row">
        <div>
          <h1 className="zrv-hr-probation-print__title">
            Probation Evaluation
            <span className="zrv-hr-probation-print__title-sub">
              Performance Appraisal for Probation Period
            </span>
          </h1>
        </div>
        {reference && (
          <div className="zrv-hr-probation-print__ref">
            <small>Reference</small>
            <b>{reference}</b>
          </div>
        )}
      </div>

      {/* Section 01: Employee profile & evaluation summary (score integrated) */}
      <section className="zrv-hr-probation-print__section">
        <div className="zrv-hr-probation-print__section-head">
          <span className="zrv-hr-probation-print__section-num">01</span>
          <h3>Employee profile &amp; evaluation summary</h3>
        </div>

        <div className="zrv-hr-probation-print__profile">
          <div className="zrv-hr-probation-print__profile-grid">
            {profileFields.map(([label, value]) => (
              <div className="zrv-hr-probation-print__profile-cell" key={label}>
                <small>{label}</small>
                <b>{value}</b>
              </div>
            ))}
          </div>
          <div className="zrv-hr-probation-print__score">
            <div className="zrv-hr-probation-print__score-value">
              {total} <small>/ {maxScore}</small>
            </div>
            <div className="zrv-hr-probation-print__score-result">{resultText}</div>
          </div>
        </div>
      </section>

      {/* Section 02: Performance assessment */}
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
              <col className="zrv-hr-probation-print__col-no" />
              <col className="zrv-hr-probation-print__col-criteria" />
              <col className="zrv-hr-probation-print__col-rating" />
            </colgroup>
            <thead>
              <tr>
                <th className="zrv-hr-probation-print__th-no">No.</th>
                <th className="zrv-hr-probation-print__th-criteria">Evaluation Criteria</th>
                <th className="zrv-hr-probation-print__th-rating">Rating / Score</th>
              </tr>
            </thead>
            <tbody>
              {criteria.map((criterion, index) => (
                <tr key={index} className="zrv-hr-probation-print__row">
                  <td className="zrv-hr-probation-print__cell-no">{index + 1}</td>
                  <td className="zrv-hr-probation-print__cell-criteria">
                    {criterion.param}
                  </td>
                  <td className="zrv-hr-probation-print__cell-rating">
                    {ratingText(criterion)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="zrv-hr-probation-print__footer-row">
                <td className="zrv-hr-probation-print__footer-cell" colSpan={2}>
                  <small>Total Score</small>
                  <b>{total} / {maxScore}</b>
                </td>
                <td className="zrv-hr-probation-print__footer-cell">
                  <small>Evaluation Result</small>
                  <b>{resultText}</b>
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </section>

      {/* Section 03: Evaluation notes */}
      <section className="zrv-hr-probation-print__section">
        <div className="zrv-hr-probation-print__section-head zrv-hr-probation-print__section-head--light">
          <span className="zrv-hr-probation-print__section-num">03</span>
          <h3>Evaluation notes</h3>
        </div>

        <div className="zrv-hr-probation-print__notes">
          <div className="zrv-hr-probation-print__note-cell">
            <small>Comments</small>
            <p>{np(form?.comment)}</p>
          </div>
          <div className="zrv-hr-probation-print__note-cell">
            <small>Suggestions</small>
            <p>{np(form?.comments)}</p>
          </div>
        </div>
      </section>

      {/* Section 04: Review & approval */}
      <section className="zrv-hr-probation-print__section">
        <div className="zrv-hr-probation-print__section-head zrv-hr-probation-print__section-head--light">
          <span className="zrv-hr-probation-print__section-num">04</span>
          <h3>Review &amp; approval</h3>
        </div>

        <div className="zrv-hr-probation-print__signoff">
          <div className="zrv-hr-probation-print__signoff-cell">
            <small>Prepared &amp; Agreed By</small>
            <b>{np(preparedBy || record?.preparedBy)}</b>
          </div>
          <div className="zrv-hr-probation-print__signoff-cell">
            <small>Approved By</small>
            <b>{np(approvedBy)}</b>
          </div>
        </div>
      </section>

      <footer className="zrv-hr-probation-print__footer">
        <div className="zrv-hr-probation-print__footer-left">
          ZAMIL DIGITALIZATION / HUMAN RESOURCES
        </div>
        <div className="zrv-hr-probation-print__footer-right" />
      </footer>
    </section>
  )
}
