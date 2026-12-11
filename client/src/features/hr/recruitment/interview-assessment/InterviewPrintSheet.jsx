import { INTERVIEW_TEXT as T } from '../shared/hrRecruitmentText.js'
import { enDate } from '../shared/hrFormat.js'
import { SPEC_KEYS, COMP_KEYS, SCORE_MAX, BANDS, bandLabel, ratedCount, sumRatings } from './interviewModel.js'

const np = (value) => {
  if (value === null || value === undefined) return 'Not provided'
  const text = String(value).trim()
  return text === '' ? 'Not provided' : text
}

const nameOf = (value) => (value && String(value).trim() ? String(value).trim() : 'Not provided')

export default function InterviewPrintSheet({
  form,
  record,
  statusLabel,
  position,
  divisionName,
  interviewTypeName,
  candidateSourceName,
  maritalStatusName,
  certificateName,
  certificateCheckedName,
  interviewers = [],
}) {
  const assessmentNo = record?.assessmentNumber || 'Pending'
  const requisitionNo = np(form?.requisitionNumber || record?.requisitionNumber)
  const status = statusLabel || T.status?.[record?.status] || record?.status || 'Not provided'
  const interviewTime = np(form?.interviewTime || record?.interviewTime)
  const preScreeningDate = form?.preScreeningDate ? enDate(form.preScreeningDate) : np(record?.preScreeningDate ? enDate(record.preScreeningDate) : '')
  const division = np(divisionName)
  const joiningDate = form?.expectedJoiningDate ? enDate(form.expectedJoiningDate) : 'Not provided'
  const type = np(interviewTypeName)

  // Candidate info
  const candidate = {
    name: np(form?.candidateName),
    email: np(form?.candidateEmail),
    source: np(candidateSourceName),
    age: np(form?.candidateAge),
    nationality: np(form?.nationality),
    marital: np(maritalStatusName),
    location: np(form?.location),
    certificate: np(certificateName),
    certificateChecked: np(certificateCheckedName),
    major: np(form?.major),
    employer: np(form?.currentEmployer),
    lastPosition: np(form?.lastPosition),
    experience: np(form?.relevantExperienceYears),
  }

  // Salary
  const currentBasic = Number(form?.currentBasic) || 0
  const currentTotal = Number(form?.currentTotal) || 0
  const expectedBasic = Number(form?.expectedBasic) || 0
  const expectedTotal = Number(form?.expectedTotal) || 0
  const deltaAmount = expectedTotal && currentTotal ? Math.abs(expectedTotal - currentTotal) : null
  const pct = expectedTotal && currentTotal ? Math.round(((expectedTotal - currentTotal) / currentTotal) * 100) : null
  const signedPct = pct === null ? 'Not provided' : `${pct > 0 ? '+' : ''}${pct}%`

  const fmt = (v) => (v ? Number(v).toLocaleString('en-US') : 'Not provided')

  // Assessment
  const specTotal = sumRatings(form?.spec || {}, SPEC_KEYS)
  const compTotal = sumRatings(form?.comp || {}, COMP_KEYS)
  const specRated = ratedCount(form?.spec || {}, SPEC_KEYS)
  const compRated = ratedCount(form?.comp || {}, COMP_KEYS)
  const specBand = bandLabel(specTotal, BANDS?.spec || [], specRated > 0)
  const compBand = bandLabel(compTotal, BANDS?.comp || [], compRated > 0)

  // Criteria rows
  const criteriaRows = [
    ...SPEC_KEYS.map((key, i) => ({
      group: 'spec',
      no: i + 1,
      label: T.criteria?.[key]?.[0] ?? key,
      rating: form?.spec?.[key]?.rating,
      remark: np(form?.spec?.[key]?.remark),
    })),
    ...COMP_KEYS.map((key, i) => ({
      group: 'comp',
      no: SPEC_KEYS.length + i + 1,
      label: T.criteria?.[key]?.[0] ?? key,
      rating: form?.comp?.[key]?.rating,
      remark: np(form?.comp?.[key]?.remark),
    })),
  ]

  // Overall comments
  const commentParts = []
  if (form?.hrComment?.trim()) commentParts.push(`HR Comment: ${form.hrComment.trim()}`)
  if (form?.specRemarks?.trim()) commentParts.push(`Personal Specification Remarks: ${form.specRemarks.trim()}`)
  if (form?.compRemarks?.trim()) commentParts.push(`Competency Remarks: ${form.compRemarks.trim()}`)
  if (form?.strengths?.trim()) commentParts.push(`Strengths: ${form.strengths.trim()}`)
  if (form?.weakness?.trim()) commentParts.push(`Areas for Improvement: ${form.weakness.trim()}`)
  const overallComments = commentParts.length ? commentParts.join('\n') : 'Not provided'

  const outcomeLabel = T.outcomes?.[form?.outcome] || np(form?.outcome)
  const interviewersList = (interviewers || []).filter((n) => String(n).trim())
  const interviewerName = interviewersList.length ? interviewersList.join(', ') : 'Not provided'
  const adminManager = np(form?.adminManagerName)
  const deptRep = np(form?.departmentRepresentative)
  const hrRep = np(form?.hrRepresentative)
  const managingDirector = np(form?.managingDirector)

  const renderCircles = (rating) => {
    if (rating === 'N/A' || rating === 'NA') return <span className="zrv-hr-int-print__na">N/A</span>
    const r = Number(rating)
    if (!Number.isInteger(r) || r < 1 || r > 5) return <span className="zrv-hr-int-print__na">—</span>
    return (
      <span className="zrv-hr-int-print__circles">
        {[1, 2, 3, 4, 5].map((n) => (
          <span
            key={n}
            className={`zrv-hr-int-print__circle${n <= r ? ' zrv-hr-int-print__circle--filled' : ''}`}
          />
        ))}
      </span>
    )
  }

  return (
    <section className="zrv-hr-int-print" aria-hidden="true">
      {/* Header */}
      <header className="zrv-hr-int-print__header">
        <div className="zrv-hr-int-print__brand">
          <div className="zrv-hr-int-print__brand-main">ZAMIL PLASTIC®</div>
          <div className="zrv-hr-int-print__brand-sub">DIGITALIZATION</div>
        </div>
        <div className="zrv-hr-int-print__header-sep" />
        <div className="zrv-hr-int-print__org">
          <div>HUMAN RESOURCES</div>
          <div>RECRUITMENT &amp; SELECTION</div>
        </div>
        <div className="zrv-hr-int-print__header-icon" aria-hidden="true">
          <svg viewBox="0 0 40 40" width="32" height="32">
            <circle cx="20" cy="20" r="19" fill="#087A50" />
            <g fill="#fff">
              <circle cx="13" cy="16" r="3" />
              <circle cx="20" cy="14" r="3.5" />
              <circle cx="27" cy="16" r="3" />
              <rect x="9" y="22" width="8" height="6" rx="2" />
              <rect x="16" y="20" width="9" height="8" rx="2" />
              <rect x="24" y="22" width="7" height="6" rx="2" />
            </g>
            <rect x="14" y="6" width="12" height="6" rx="2" fill="#72BFA2" />
            <circle cx="17" cy="9" r="1" fill="#fff" />
            <circle cx="20" cy="9" r="1" fill="#fff" />
            <circle cx="23" cy="9" r="1" fill="#fff" />
          </svg>
        </div>
        <div className="zrv-hr-int-print__wave" aria-hidden="true">
          <svg viewBox="0 0 120 60" preserveAspectRatio="none">
            <path d="M0,60 Q30,20 60,40 T120,10 L120,0 L0,0 Z" fill="#D4EDE3" opacity="0.6" />
            <path d="M0,60 Q40,30 80,50 T120,20 L120,0 L0,0 Z" fill="#087A50" opacity="0.15" />
          </svg>
        </div>
      </header>

      <div className="zrv-hr-int-print__title-row">
        <div className="zrv-hr-int-print__title-bar" />
        <h1 className="zrv-hr-int-print__title">Interview Assessment</h1>
        <div className="zrv-hr-int-print__title-illustration" aria-hidden="true">
          <svg viewBox="0 0 80 60" width="70" height="52">
            <rect x="4" y="8" width="72" height="48" rx="6" fill="#D4EDE3" />
            <circle cx="24" cy="26" r="6" fill="#087A50" />
            <circle cx="40" cy="24" r="7" fill="#087A50" />
            <circle cx="58" cy="26" r="6" fill="#087A50" />
            <rect x="18" y="34" width="12" height="12" rx="3" fill="#72BFA2" />
            <rect x="33" y="32" width="14" height="14" rx="3" fill="#72BFA2" />
            <rect x="52" y="34" width="12" height="12" rx="3" fill="#72BFA2" />
            <rect x="10" y="46" width="60" height="4" rx="2" fill="#087A50" opacity="0.3" />
          </svg>
        </div>
      </div>

      {/* Section 1: Interview Details */}
      <section className="zrv-hr-int-print__section">
        <div className="zrv-hr-int-print__section-head">
          <span className="zrv-hr-int-print__section-icon">
            <svg viewBox="0 0 16 16" width="12" height="12"><circle cx="8" cy="5" r="3" fill="#fff"/><path d="M2 14c0-3 3-5 6-5s6 2 6 5" fill="#fff"/></svg>
          </span>
          <h3>Interview Details</h3>
        </div>
        <div className="zrv-hr-int-print__section-body">
          <div className="zrv-hr-int-print__grid zrv-hr-int-print__grid--3">
            <div className="zrv-hr-int-print__field"><label>Assessment No.</label><p>{assessmentNo}</p></div>
            <div className="zrv-hr-int-print__field"><label>Requisition No.</label><p>{requisitionNo}</p></div>
            <div className="zrv-hr-int-print__field"><label>Position</label><p>{np(position)}</p></div>
            <div className="zrv-hr-int-print__field"><label>Status</label><p><span className="zrv-hr-int-print__status-pill">{status}</span></p></div>
            <div className="zrv-hr-int-print__field"><label>Time</label><p>{interviewTime}</p></div>
            <div className="zrv-hr-int-print__field"><label>Pre-screening Date</label><p>{preScreeningDate}</p></div>
            <div className="zrv-hr-int-print__field"><label>Division</label><p>{division}</p></div>
            <div className="zrv-hr-int-print__field"><label>Joining Date</label><p>{joiningDate}</p></div>
            <div className="zrv-hr-int-print__field"><label>Type</label><p>{type}</p></div>
          </div>
        </div>
      </section>

      {/* Section 2: Candidate & Interviewer */}
      <div className="zrv-hr-int-print__two-col">
        <section className="zrv-hr-int-print__section zrv-hr-int-print__section--half">
          <div className="zrv-hr-int-print__section-head">
            <span className="zrv-hr-int-print__section-icon">
              <svg viewBox="0 0 16 16" width="12" height="12"><circle cx="8" cy="5" r="3" fill="#fff"/><path d="M2 14c0-3 3-5 6-5s6 2 6 5" fill="#fff"/></svg>
            </span>
            <h3>Candidate Information</h3>
          </div>
          <div className="zrv-hr-int-print__section-body">
            <div className="zrv-hr-int-print__field"><label>Name</label><p>{candidate.name}</p></div>
            <div className="zrv-hr-int-print__field"><label>E-mail</label><p>{candidate.email}</p></div>
            <div className="zrv-hr-int-print__field"><label>Candidate Source</label><p>{candidate.source}</p></div>
            <div className="zrv-hr-int-print__field"><label>Age</label><p>{candidate.age}</p></div>
            <div className="zrv-hr-int-print__field"><label>Nationality</label><p>{candidate.nationality}</p></div>
            <div className="zrv-hr-int-print__field"><label>Marital Status</label><p>{candidate.marital}</p></div>
            <div className="zrv-hr-int-print__field"><label>Location</label><p>{candidate.location}</p></div>
            <div className="zrv-hr-int-print__field"><label>Certificate</label><p>{candidate.certificate}</p></div>
            <div className="zrv-hr-int-print__field"><label>Certificate Checked</label><p>{candidate.certificateChecked}</p></div>
            <div className="zrv-hr-int-print__field"><label>Major</label><p>{candidate.major}</p></div>
            <div className="zrv-hr-int-print__field"><label>Current Employer</label><p>{candidate.employer}</p></div>
            <div className="zrv-hr-int-print__field"><label>Last Position</label><p>{candidate.lastPosition}</p></div>
            <div className="zrv-hr-int-print__field"><label>Relevant Experience (Years)</label><p>{candidate.experience}</p></div>
          </div>
        </section>

        <section className="zrv-hr-int-print__section zrv-hr-int-print__section--half">
          <div className="zrv-hr-int-print__section-head">
            <span className="zrv-hr-int-print__section-icon">
              <svg viewBox="0 0 16 16" width="12" height="12"><circle cx="5" cy="5" r="2.5" fill="#fff"/><circle cx="11" cy="5" r="2.5" fill="#fff"/><path d="M1 14c0-2.5 2-4 4-4s4 1.5 4 4M7 14c0-2.5 2-4 4-4s4 1.5 4 4" fill="#fff"/></svg>
            </span>
            <h3>Interviewer Information</h3>
          </div>
          <div className="zrv-hr-int-print__section-body">
            <div className="zrv-hr-int-print__field"><label>Interviewer</label><p>{interviewerName}</p></div>
            <div className="zrv-hr-int-print__field"><label>Division</label><p>{division}</p></div>
            <div className="zrv-hr-int-print__field"><label>Department</label><p>{deptRep !== 'Not provided' ? deptRep : 'Not provided'}</p></div>
            <div className="zrv-hr-int-print__field"><label>Designation</label><p>{adminManager !== 'Not provided' ? adminManager : 'Not provided'}</p></div>
            <div className="zrv-hr-int-print__field"><label>HR Representative</label><p>{hrRep}</p></div>
            <div className="zrv-hr-int-print__field"><label>Managing Director</label><p>{managingDirector}</p></div>
          </div>
        </section>
      </div>

      {/* Section 3: Salary Details */}
      <section className="zrv-hr-int-print__section">
        <div className="zrv-hr-int-print__section-head">
          <span className="zrv-hr-int-print__section-icon">
            <svg viewBox="0 0 16 16" width="12" height="12"><rect x="2" y="4" width="12" height="9" rx="1" fill="none" stroke="#fff" strokeWidth="1.5"/><path d="M2 7h12" stroke="#fff" strokeWidth="1.5"/></svg>
          </span>
          <h3>Salary Details</h3>
        </div>
        <div className="zrv-hr-int-print__section-body">
          <table className="zrv-hr-int-print__table">
            <thead>
              <tr>
                <th>Salary Component</th>
                <th>Current Salary</th>
                <th>Expected Salary</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Basic Salary</td>
                <td>{fmt(currentBasic)}</td>
                <td>{fmt(expectedBasic)}</td>
              </tr>
              <tr className="zrv-hr-int-print__row-alt">
                <td>Total Salary</td>
                <td>{fmt(currentTotal)}</td>
                <td>{fmt(expectedTotal)}</td>
              </tr>
            </tbody>
          </table>
          <div className="zrv-hr-int-print__salary-summary">
            <div><label>Total Salary Difference</label><p>{deltaAmount === null ? 'Not provided' : fmt(deltaAmount)}</p></div>
            <div><label>Percentage Difference</label><p>{signedPct}</p></div>
          </div>
        </div>
      </section>

      {/* Section 4: Interview Assessment Results */}
      <section className="zrv-hr-int-print__section">
        <div className="zrv-hr-int-print__section-head">
          <span className="zrv-hr-int-print__section-icon">
            <svg viewBox="0 0 16 16" width="12" height="12"><path d="M3 8l3 3 7-7" stroke="#fff" strokeWidth="2" fill="none"/></svg>
          </span>
          <h3>Interview Assessment</h3>
        </div>
        <div className="zrv-hr-int-print__section-body">
          <table className="zrv-hr-int-print__table zrv-hr-int-print__table--assess">
            <thead>
              <tr>
                <th className="zrv-hr-int-print__th-no">No.</th>
                <th>Assessment Criteria</th>
                <th className="zrv-hr-int-print__th-rating">Rating (1 – 5)</th>
                <th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {criteriaRows.map((row) => (
                <tr key={row.group + row.no} className={row.no % 2 === 0 ? 'zrv-hr-int-print__row-alt' : ''}>
                  <td className="zrv-hr-int-print__td-no">{row.no}</td>
                  <td>{row.label}</td>
                  <td className="zrv-hr-int-print__td-rating">{renderCircles(row.rating)}</td>
                  <td className="zrv-hr-int-print__td-remarks">{row.remark}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="zrv-hr-int-print__assess-summary">
            <div><label>Personal Specification</label><p>{specTotal}/{SCORE_MAX.spec} · {specBand}</p></div>
            <div><label>Competency</label><p>{compTotal}/{SCORE_MAX.comp} · {compBand}</p></div>
            <div><label>Overall Interview Result</label><p>{outcomeLabel}</p></div>
          </div>
        </div>
      </section>

      {/* Section 5: Overall Comments & Recommendation */}
      <div className="zrv-hr-int-print__two-col">
        <section className="zrv-hr-int-print__section zrv-hr-int-print__section--half">
          <div className="zrv-hr-int-print__section-head">
            <span className="zrv-hr-int-print__section-icon">
              <svg viewBox="0 0 16 16" width="12" height="12"><path d="M2 3h12v8H5l-3 3V3z" fill="#fff"/></svg>
            </span>
            <h3>Overall Comments</h3>
          </div>
          <div className="zrv-hr-int-print__section-body">
            <div className="zrv-hr-int-print__comments-box">{overallComments}</div>
          </div>
        </section>

        <section className="zrv-hr-int-print__section zrv-hr-int-print__section--half">
          <div className="zrv-hr-int-print__section-head">
            <span className="zrv-hr-int-print__section-icon">
              <svg viewBox="0 0 16 16" width="12" height="12"><circle cx="8" cy="6" r="4" fill="#fff"/><path d="M5 10l-1 4 4-2 4 2-1-4" fill="#fff"/></svg>
            </span>
            <h3>Recommendation</h3>
          </div>
          <div className="zrv-hr-int-print__section-body">
            <div className="zrv-hr-int-print__recommend-box">
              <div className="zrv-hr-int-print__recommend-line"><strong>Interview Result:</strong> {outcomeLabel}</div>
              <div className="zrv-hr-int-print__recommend-line"><strong>Interview Type:</strong> {type}</div>
              <div className="zrv-hr-int-print__recommend-line"><strong>Joining Date:</strong> {joiningDate}</div>
              <div className="zrv-hr-int-print__recommend-line"><strong>Approval Status:</strong> {status}</div>
            </div>
          </div>
        </section>
      </div>

      {/* Section 6: Endorsement */}
      <section className="zrv-hr-int-print__section">
        <div className="zrv-hr-int-print__section-head">
          <span className="zrv-hr-int-print__section-icon">
            <svg viewBox="0 0 16 16" width="12" height="12"><path d="M3 12l2-2 4 2 4-4" stroke="#fff" strokeWidth="1.5" fill="none"/></svg>
          </span>
          <h3>Endorsement</h3>
        </div>
        <div className="zrv-hr-int-print__section-body">
          <div className="zrv-hr-int-print__endorsement">
            <div className="zrv-hr-int-print__sig">
              <div className="zrv-hr-int-print__sig-line" />
              <div className="zrv-hr-int-print__sig-label">Interviewer</div>
              <div className="zrv-hr-int-print__sig-name">{interviewerName}</div>
              <div className="zrv-hr-int-print__sig-date">Date: ______________</div>
            </div>
            <div className="zrv-hr-int-print__sig">
              <div className="zrv-hr-int-print__sig-line" />
              <div className="zrv-hr-int-print__sig-label">Recruitment Manager</div>
              <div className="zrv-hr-int-print__sig-name">{adminManager}</div>
              <div className="zrv-hr-int-print__sig-date">Date: ______________</div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="zrv-hr-int-print__footer">
        <span className="zrv-hr-int-print__footer-line" />
        <div className="zrv-hr-int-print__footer-row">
          <span>ZAMIL DIGITALIZATION / HUMAN RESOURCES</span>
          <span className="zrv-hr-int-print__page-no">Page 01 / 01</span>
        </div>
      </footer>
    </section>
  )
}