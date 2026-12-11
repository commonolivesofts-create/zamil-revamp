import { REQUISITION_TEXT as T } from '../shared/hrRecruitmentText.js'
import { enDate } from '../shared/hrFormat.js'

const np = (value) => {
  if (value === null || value === undefined) return 'Not provided'
  const text = String(value).trim()
  return text === '' ? 'Not provided' : text
}

export default function RequisitionPrintSheet({
  form,
  record,
  department,
  packageValue,
  selectedEducation,
  statusLabel,
  loggedInName,
}) {
  const reqNo = record?.requisitionNumber || T.card.numberPending
  const reqDate = form?.requestDate
    ? enDate(form.requestDate)
    : record?.requestDate
      ? enDate(record.requestDate)
      : 'Not provided'
  const neededDate = form?.neededDate
    ? enDate(form.neededDate)
    : record?.neededDate
      ? enDate(record.neededDate)
      : 'Not provided'

  const requester =
    form?.requesterName || record?.requesterName || loggedInName || 'Not provided'
  const departmentValue =
    department || form?.departmentName || record?.departmentName || 'Not provided'
  const sectionValue = form?.sectionName || record?.sectionName || 'Not provided'

  const reasonLabel =
    form?.reason === 'REPLACEMENT'
      ? 'Replacement'
      : form?.reason === 'ADDITION'
        ? 'Additional headcount'
        : np(form?.reason)

  const replacementFor =
    form?.reason === 'REPLACEMENT' ? np(form?.replacementFor) : 'Not provided'
  const additionReason =
    form?.reason === 'ADDITION' ? np(form?.additionReason) : 'Not provided'

  const budgeted =
    form?.budgeted === 'yes' ? 'Yes' : form?.budgeted === 'no' ? 'No' : 'Not provided'
  const budgetedSalary = np(form?.budgetedSalary)
  const monthlySalary = np(packageValue)

  const education =
    selectedEducation && selectedEducation.length
      ? selectedEducation.join(', ')
      : 'Not provided'
  const gcc = np(form?.gccExp)
  const workExp = np(form?.workExp)
  const skills = np(form?.skills)
  const otherRequirements = np(form?.otherRequirements)
  const supportingDocuments =
    form?.attachments && form.attachments.length
      ? T.review.files(form.attachments.length)
      : 'Not provided'

  const ticketValue = record?.ticketStatus
    ? T.report.ticketStatus[record.ticketStatus] ?? record.ticketStatus
    : 'Not provided'
  const acceptedDate = record?.acceptedDate ? enDate(record.acceptedDate) : 'Not provided'
  const closedDate = record?.closedDate ? enDate(record.closedDate) : 'Not provided'

  return (
    <section className="zrv-hr-req-print" aria-hidden="true">
      <header className="zrv-hr-req-print__header">
        <div className="zrv-hr-req-print__brand">
          <div className="zrv-hr-req-print__brand-main">ZAMIL PLASTIC</div>
          <div className="zrv-hr-req-print__brand-sub">DIGITALIZATION</div>
        </div>
        <div className="zrv-hr-req-print__org">HUMAN RESOURCES / RECRUITMENT</div>
      </header>

      <div className="zrv-hr-req-print__title-row">
        <h1 className="zrv-hr-req-print__title">
          <span className="zrv-hr-req-print__title-strong">Personnel</span>{' '}
          <span className="zrv-hr-req-print__title-italic">requisition</span>
        </h1>
        <div className="zrv-hr-req-print__chevrons" aria-hidden="true">
          <svg viewBox="0 0 120 40" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M2 4 L22 20 L2 36" stroke="#9ca3af" strokeWidth="1.5" fill="none" />
            <path d="M32 4 L52 20 L32 36" stroke="#9ca3af" strokeWidth="1.5" fill="none" />
            <path d="M62 4 L82 20 L62 36" stroke="#9ca3af" strokeWidth="1.5" fill="none" />
            <path d="M92 4 L112 20 L92 36" stroke="#9ca3af" strokeWidth="1.5" fill="none" />
          </svg>
        </div>
      </div>

      <section className="zrv-hr-req-print__position">
        <div className="zrv-hr-req-print__position-top">
          <div>
            <small className="zrv-hr-req-print__label">REQUESTED POSITION</small>
            <h2>{np(form?.jobTitle)}</h2>
          </div>
          <span className="zrv-hr-req-print__status-pill">{statusLabel}</span>
        </div>
        <div className="zrv-hr-req-print__position-meta">
          <div>
            <small className="zrv-hr-req-print__label">REQUEST NO.</small>
            <b>{reqNo}</b>
          </div>
          <div>
            <small className="zrv-hr-req-print__label">REQUEST DATE</small>
            <b>{reqDate}</b>
          </div>
          <div>
            <small className="zrv-hr-req-print__label">NEEDED DATE</small>
            <b>{neededDate}</b>
          </div>
        </div>
      </section>

      <section className="zrv-hr-req-print__section">
        <div className="zrv-hr-req-print__section-head">
          <span className="zrv-hr-req-print__section-num">01</span>
          <h3>Position</h3>
          <span className="zrv-hr-req-print__section-sub">Organisation &amp; ownership</span>
        </div>
        <hr className="zrv-hr-req-print__section-rule" />
        <div className="zrv-hr-req-print__cols">
          <div className="zrv-hr-req-print__field">
            <label>REQUESTER</label>
            <p>{requester}</p>
          </div>
          <div className="zrv-hr-req-print__field">
            <label>DEPARTMENT</label>
            <p>{departmentValue}</p>
          </div>
          <div className="zrv-hr-req-print__field">
            <label>SECTION</label>
            <p>{sectionValue}</p>
          </div>
        </div>
      </section>

      <section className="zrv-hr-req-print__section">
        <div className="zrv-hr-req-print__section-head">
          <span className="zrv-hr-req-print__section-num">02</span>
          <h3>Reason &amp; budget</h3>
          <span className="zrv-hr-req-print__section-sub">Hiring justification</span>
        </div>
        <hr className="zrv-hr-req-print__section-rule" />
        <div className="zrv-hr-req-print__cols">
          <div className="zrv-hr-req-print__field">
            <label>HIRING REASON</label>
            <p>{reasonLabel}</p>
          </div>
          <div className="zrv-hr-req-print__field">
            <label>REPLACEMENT FOR</label>
            <p>{replacementFor}</p>
          </div>
          <div className="zrv-hr-req-print__field">
            <label>ADDITION REASON</label>
            <p>{additionReason}</p>
          </div>
        </div>
        <div className="zrv-hr-req-print__finance">
          <div className="zrv-hr-req-print__field">
            <label>BUDGETED</label>
            <p>{budgeted}</p>
          </div>
          <div className="zrv-hr-req-print__field">
            <label>BUDGETED SALARY</label>
            <p>{budgetedSalary}</p>
          </div>
          <div className="zrv-hr-req-print__field">
            <label>MONTHLY SALARY / PERSON</label>
            <p>{monthlySalary}</p>
          </div>
        </div>
        <div className="zrv-hr-req-print__remarks">
          <div className="zrv-hr-req-print__field">
            <label>REMARKS</label>
            <p>{np(form?.remark)}</p>
          </div>
        </div>
      </section>

      <section className="zrv-hr-req-print__section">
        <div className="zrv-hr-req-print__section-head">
          <span className="zrv-hr-req-print__section-num">03</span>
          <h3>Candidate</h3>
          <span className="zrv-hr-req-print__section-sub">Qualifications &amp; experience</span>
        </div>
        <hr className="zrv-hr-req-print__section-rule" />
        <div className="zrv-hr-req-print__cols">
          <div className="zrv-hr-req-print__field">
            <label>EDUCATION</label>
            <p>{education}</p>
          </div>
          <div className="zrv-hr-req-print__field">
            <label>GCC EXPERIENCE</label>
            <p>{gcc}</p>
          </div>
          <div className="zrv-hr-req-print__field">
            <label>TOTAL WORK EXPERIENCE</label>
            <p>{workExp}</p>
          </div>
        </div>
        <div className="zrv-hr-req-print__cols" style={{ marginTop: '6pt' }}>
          <div className="zrv-hr-req-print__field">
            <label>SKILLS</label>
            <p>{skills}</p>
          </div>
          <div className="zrv-hr-req-print__field">
            <label>OTHER REQUIREMENTS</label>
            <p>{otherRequirements}</p>
          </div>
          <div className="zrv-hr-req-print__field">
            <label>SUPPORTING DOCUMENTS</label>
            <p>{supportingDocuments}</p>
          </div>
        </div>
      </section>

      <section className="zrv-hr-req-print__section">
        <div className="zrv-hr-req-print__section-head">
          <span className="zrv-hr-req-print__section-num">04</span>
          <h3>Review</h3>
          <span className="zrv-hr-req-print__section-sub">Recruitment tracking</span>
        </div>
        <hr className="zrv-hr-req-print__section-rule" />
        <div className="zrv-hr-req-print__review">
          <div className="zrv-hr-req-print__cols">
            <div className="zrv-hr-req-print__field">
              <label>TICKET STATUS</label>
              <p>{ticketValue}</p>
            </div>
            <div className="zrv-hr-req-print__field">
              <label>ACCEPTED DATE</label>
              <p>{acceptedDate}</p>
            </div>
            <div className="zrv-hr-req-print__field">
              <label>CLOSED / FILLED DATE</label>
              <p>{closedDate}</p>
            </div>
          </div>
        </div>
      </section>

      <footer className="zrv-hr-req-print__footer">
        <span>ZAMIL DIGITALIZATION / HUMAN RESOURCES</span>
        <span className="zrv-hr-req-print__page-no" aria-hidden="true" />
      </footer>
    </section>
  )
}
