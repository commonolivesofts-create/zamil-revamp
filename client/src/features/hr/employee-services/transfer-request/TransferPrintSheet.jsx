// Transfer Request print sheet — approved Version 2.
//
// Print-only document rendered through a portal when the user prints, so the
// application screen is never the print target. Every value comes from the
// form/record the editor already holds (no new fields): the employee, the
// current and requested assignments, the transfer types that actually move,
// the director superior, company, blood type, salary flags, the requester
// and the real approval route and office sign-offs. The form has no free-text
// justification or remarks field, so Section 03 renders its approved empty
// state instead of invented text.
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { TRANSFER_TEXT as T } from '../shared/hrEmployeeServicesText.js'

const clean = (value) =>
  value == null || String(value).trim() === '' ? '' : String(value).trim()
const GOLD = '#C9A227'
const FOREST = '#154B3B'
const EMERALD = '#28634F'

const PERSON_ICON = (className) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
    <circle cx="24" cy="24" r="21" fill="none" stroke="#FFFFFF" strokeWidth="2.4" />
    <circle cx="24" cy="17" r="6.5" fill="none" stroke="#FFFFFF" strokeWidth="2.4" />
    <path d="M11 38c3.5-6.5 8-9.5 13-9.5S33.5 31.5 37 38" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
)
const DOC_ICON = (className) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
    <rect x="10" y="6" width="24" height="36" rx="3" fill="none" stroke="#FFFFFF" strokeWidth="2.4" />
    <path d="M16 15h12M16 22h12M16 29h7" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M30 32l9 9M36 35l5 5-2 2-5-5z" fill="#FFFFFF" />
  </svg>
)
const CAL_ICON = (
  <svg viewBox="0 0 48 48" className="zrv-hr-trf-print__cal-icon" aria-hidden="true">
    <rect x="7" y="10" width="34" height="31" rx="4" fill="none" stroke={EMERALD} strokeWidth="2.6" />
    <path d="M7 19h34M15 5v8M33 5v8" stroke={EMERALD} strokeWidth="2.6" strokeLinecap="round" />
    <circle cx="16" cy="27" r="2.2" fill={EMERALD} />
    <circle cx="24" cy="27" r="2.2" fill={EMERALD} />
    <circle cx="32" cy="27" r="2.2" fill={EMERALD} />
    <circle cx="16" cy="34" r="2.2" fill={EMERALD} />
    <circle cx="24" cy="34" r="2.2" fill={GOLD} />
  </svg>
)
const BUILDING_ICON = (tone) => (
  <svg viewBox="0 0 48 48" className="zrv-hr-trf-print__building" aria-hidden="true">
    <path d="M10 42V16l11-6v32zM21 42V22l13-5v25zM34 42V24l6 3v15z" fill={tone === 'light' ? '#FFFFFF' : EMERALD} opacity={tone === 'light' ? '0.92' : '1'} />
    <path d="M14 20h3M14 26h3M14 32h3M25 27h3M25 33h3" stroke={tone === 'light' ? EMERALD : '#FFFFFF'} strokeWidth="2" strokeLinecap="round" />
  </svg>
)
const ILLUSTRATION = (
  <svg viewBox="0 0 320 118" className="zrv-hr-trf-print__illustration" aria-hidden="true">
    <path d="M6 44 C70 8 190 4 314 30" fill="none" stroke={GOLD} strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" />
    <path d="M14 78 C110 108 220 106 306 66" fill="none" stroke="#A8BFB2" strokeWidth="2" />
    {/* left cluster */}
    <g>
      <rect x="52" y="44" width="34" height="56" rx="3" fill="#A8BFB2" />
      <rect x="90" y="30" width="38" height="70" rx="3" fill={EMERALD} />
      <path d="M99 42h6M111 42h6M99 53h6M111 53h6M99 64h6M111 64h6M99 75h6M111 75h6M99 86h6M111 86h6" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M61 56h5M61 67h5M61 78h5" stroke={FOREST} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M109 8c6 0 10 4 10 9 0 6-10 15-10 15S99 23 99 17c0-5 4-9 10-9z" fill={GOLD} />
      <circle cx="109" cy="17" r="3.6" fill="#FFFFFF" />
    </g>
    {/* curved arrow */}
    <path d="M138 52 C168 34 196 36 224 50" fill="none" stroke={EMERALD} strokeWidth="3" strokeLinecap="round" />
    <path d="M214 40l13 9-13 9z" fill={EMERALD} />
    {/* right cluster */}
    <g>
      <rect x="232" y="58" width="30" height="42" rx="3" fill="#A8BFB2" />
      <rect x="264" y="36" width="36" height="64" rx="3" fill={FOREST} />
      <path d="M273 48h6M285 48h6M273 59h6M285 59h6M273 70h6M285 70h6M273 81h6M285 81h6M273 92h6M285 92h6" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M241 70h5M241 80h5M241 90h5" stroke={FOREST} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M282 14c6 0 10 4 10 9 0 6-10 15-10 15s-10-9-10-15c0-5 4-9 10-9z" fill={GOLD} />
      <circle cx="282" cy="23" r="3.6" fill="#FFFFFF" />
    </g>
    <path d="M44 100h236" stroke="#A8BFB2" strokeWidth="2" strokeLinecap="round" />
  </svg>
)
const BRIEFCASE_ICON = (
  <svg viewBox="0 0 24 24" className="zrv-hr-trf-print__info-icon" aria-hidden="true">
    <rect x="3" y="8" width="18" height="11" rx="2" fill="none" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M9 8V6a3 3 0 0 1 3-3h0a3 3 0 0 1 3 3v2M3 13h18" fill="none" stroke={EMERALD} strokeWidth="1.8" />
  </svg>
)
const PEOPLE_ICON = (
  <svg viewBox="0 0 24 24" className="zrv-hr-trf-print__info-icon" aria-hidden="true">
    <circle cx="9" cy="8" r="3.2" fill="none" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M3.5 20c1-3.6 3-5.2 5.5-5.2s4.5 1.6 5.5 5.2M16 5.5a3.2 3.2 0 0 1 0 5.8M17.5 14.9c1.7.7 2.7 2.3 3.2 5.1" fill="none" stroke={EMERALD} strokeWidth="1.8" strokeLinecap="round" />
  </svg>
)
const BUILDING_SMALL_ICON = (
  <svg viewBox="0 0 24 24" className="zrv-hr-trf-print__info-icon" aria-hidden="true">
    <path d="M5 21V5l7-2v18M12 21V9l7 3v9M3 21h18" fill="none" stroke={EMERALD} strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M8 8h1M8 12h1M8 16h1M15 14h1M15 18h1" stroke={EMERALD} strokeWidth="1.8" strokeLinecap="round" />
  </svg>
)
const DROPLET_ICON = (
  <svg viewBox="0 0 24 24" className="zrv-hr-trf-print__info-icon" aria-hidden="true">
    <path d="M12 3c3.5 4.2 6 7.3 6 10.4A6 6 0 0 1 6 13.4C6 10.3 8.5 7.2 12 3z" fill="none" stroke={EMERALD} strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
)
const COMMENT_ICON = (
  <svg viewBox="0 0 24 24" className="zrv-hr-trf-print__info-icon" aria-hidden="true">
    <path d="M4 4h16v11H9l-5 4z" fill="none" stroke={EMERALD} strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
)
const JUSTIFY_DOC_ICON = (
  <svg viewBox="0 0 48 48" className="zrv-hr-trf-print__justify-icon" aria-hidden="true">
    <rect x="11" y="6" width="26" height="36" rx="3" fill="none" stroke={EMERALD} strokeWidth="2.4" />
    <path d="M18 16h12M18 23h12M18 30h8" stroke={EMERALD} strokeWidth="2.4" strokeLinecap="round" />
  </svg>
)
const ARROW_CIRCLE = (
  <svg viewBox="0 0 48 48" className="zrv-hr-trf-print__arrow" aria-hidden="true">
    <circle cx="24" cy="24" r="22" fill={EMERALD} />
    <path d="M13 24h19M26 15l9 9-9 9" fill="none" stroke="#FFFFFF" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const yesNo = (value) => (value === 'YES' ? 'Yes' : value === 'NO' ? 'No' : 'Not selected')
const stateLabel = (state) =>
  T.approvalsStep.state[state] ?? (state ? String(state) : 'Waiting')
const officeStateLabel = (item) =>
  item.state === 'APPROVED'
    ? item.date
      ? T.approvalsStep.officeDone(enDate(item.date))
      : 'Approved'
    : 'Waiting'

/**
 * Props are the resolved names/labels the editor already shows on screen:
 * employeeName, employeeNumber, jobTitle, requestNo, statusLabel,
 * requestDate/effectiveDate (ISO), current/target ({ department, section,
 * jobTitle }), moveLabels, company, bloodType, director ({ name,
 * directorId, area }), salaryChange/budgetedSalary (YES/NO), requester
 * ({ name, employeeNumber }), approvals/office ({ role, state, date? }) and
 * optional justification/remarks (always empty today — empty state shown).
 */
export default function TransferPrintSheet({
  employeeName = '',
  employeeNumber = '',
  jobTitle = '',
  requestNo = '',
  statusLabel = 'Not saved',
  requestDate = '',
  effectiveDate = '',
  current = {},
  target = {},
  moveLabels = [],
  company = '',
  bloodType = '',
  director = {},
  salaryChange = '',
  budgetedSalary = '',
  requester = {},
  approvals = [],
  office = [],
  justification = '',
  remarks = '',
}) {
  const name = clean(employeeName) || 'Employee not selected'
  const subline = (assignment) =>
    [clean(assignment?.jobTitle), clean(assignment?.section), clean(assignment?.department)]
      .filter(Boolean)
      .join(' · ')
  const directorSub = clean(director?.area) || (clean(director?.directorId) ? `Employee ID ${clean(director.directorId)}` : '')

  const infoItem = (icon, label, value) => (
    <div className="zrv-hr-trf-print__info">
      <span className="zrv-hr-trf-print__info-head">{icon}<small>{label}</small></span>
      <b>{value || '—'}</b>
    </div>
  )

  const approvalBlock = (key, heading, state, extra) => (
    <div className="zrv-hr-trf-print__approval-block" key={key}>
      <span className="zrv-hr-trf-print__approval-head">{heading}</span>
      <span className="zrv-hr-trf-print__approval-state">{state}</span>
      {extra}
      <span className="zrv-hr-trf-print__sign-line" aria-hidden="true" />
    </div>
  )

  return (
    <article className="zrv-hr-trf-print" aria-hidden="true">
      <header>
        <div className="zrv-hr-trf-print__brandrow">
          <div className="zrv-hr-trf-print__brand">
            <span className="zrv-hr-trf-print__brand-main">ZAMIL PLASTIC</span>
            <span className="zrv-hr-trf-print__brand-sub">DIGITALIZATION</span>
          </div>
          <div className="zrv-hr-trf-print__org">HUMAN RESOURCES / EMPLOYEE SERVICES</div>
        </div>
        <div className="zrv-hr-trf-print__titleblock">
          <div className="zrv-hr-trf-print__title">
            <span className="zrv-hr-trf-print__title-goldbar" aria-hidden="true" />
            <div>
              <h1>
                <span className="zrv-hr-trf-print__title-strong">Transfer</span>
                <span className="zrv-hr-trf-print__title-italic">Request</span>
              </h1>
              <p className="zrv-hr-trf-print__subtitle">Request for employee transfer</p>
            </div>
          </div>
          {ILLUSTRATION}
        </div>
      </header>

      <section className="zrv-hr-trf-print__ribbon">
        {PERSON_ICON('zrv-hr-trf-print__ribbon-icon')}
        <div className="zrv-hr-trf-print__ribbon-emp">
          <h2>{name.toUpperCase()}</h2>
          <p>
            {clean(employeeNumber) ? `Employee Number: ${clean(employeeNumber)}` : 'Employee Number: —'}
            {clean(jobTitle) ? `  |  ${clean(jobTitle)}` : ''}
          </p>
        </div>
        <span className="zrv-hr-trf-print__ribbon-divider" aria-hidden="true" />
        {DOC_ICON('zrv-hr-trf-print__ribbon-icon')}
        <div className="zrv-hr-trf-print__ribbon-no">
          <small>Request No.</small>
          <b>{clean(requestNo) || 'Not saved'}</b>
        </div>
        <span className="zrv-hr-trf-print__ribbon-divider" aria-hidden="true" />
        <div className="zrv-hr-trf-print__ribbon-status">
          <small>Status</small>
          <span className="zrv-hr-trf-print__status-pill">{statusLabel}</span>
        </div>
        <span className="zrv-hr-trf-print__ribbon-gold" aria-hidden="true" />
      </section>

      <section className="zrv-hr-trf-print__dates">
        <div className="zrv-hr-trf-print__date zrv-hr-trf-print__date--left">
          {CAL_ICON}
          <div>
            <small>Request Date</small>
            <b>{requestDate ? enDate(requestDate) : '—'}</b>
          </div>
        </div>
        <div className="zrv-hr-trf-print__date zrv-hr-trf-print__date--right">
          {CAL_ICON}
          <div>
            <small>Effective Date</small>
            <b>{effectiveDate ? enDate(effectiveDate) : '—'}</b>
          </div>
        </div>
      </section>

      <section className="zrv-hr-trf-print__section">
        <div className="zrv-hr-trf-print__section-head">
          <span className="zrv-hr-trf-print__section-num">01</span>
          <h3>Transfer details</h3>
        </div>
        <div className="zrv-hr-trf-print__move">
          <div className="zrv-hr-trf-print__assignment zrv-hr-trf-print__assignment--from">
            <small>From</small>
            <div className="zrv-hr-trf-print__assignment-body">
              {BUILDING_ICON('dark')}
              <div>
                <b>{clean(current.department) || '—'}</b>
                <span>{subline(current) || '—'}</span>
              </div>
            </div>
          </div>
          <span className="zrv-hr-trf-print__move-arrow">{ARROW_CIRCLE}</span>
          <div className="zrv-hr-trf-print__assignment zrv-hr-trf-print__assignment--to">
            <small>To</small>
            <div className="zrv-hr-trf-print__assignment-body">
              {BUILDING_ICON('light')}
              <div>
                <b>{clean(target.department) || '—'}</b>
                <span>{subline(target) || '—'}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="zrv-hr-trf-print__section">
        <div className="zrv-hr-trf-print__section-head">
          <span className="zrv-hr-trf-print__section-num">02</span>
          <h3>Transfer information</h3>
        </div>
        <div className="zrv-hr-trf-print__info-grid">
          {infoItem(BRIEFCASE_ICON, 'Transfer Type', moveLabels.length ? moveLabels.join(' · ') : 'No change selected')}
          {infoItem(DROPLET_ICON, 'Blood Type', clean(bloodType))}
          {infoItem(BUILDING_SMALL_ICON, 'Company', clean(company))}
        </div>
        <div className="zrv-hr-trf-print__info-row">
          <div className="zrv-hr-trf-print__info-box">
            <span className="zrv-hr-trf-print__info-head">{PEOPLE_ICON}<small>Director Superior</small></span>
            <b>{clean(director?.name) || '—'}</b>
            {directorSub && <span>{directorSub}</span>}
          </div>
          <div className="zrv-hr-trf-print__info-box">
            <span className="zrv-hr-trf-print__info-head">{BRIEFCASE_ICON}<small>Salary</small></span>
            <b>{`Change in salary: ${yesNo(salaryChange)}`}</b>
            <span>{`Budgeted salary: ${yesNo(budgetedSalary)}`}</span>
          </div>
        </div>
      </section>

      <section className="zrv-hr-trf-print__section">
        <div className="zrv-hr-trf-print__section-head">
          <span className="zrv-hr-trf-print__section-num">03</span>
          <h3>Justification</h3>
        </div>
        <div className="zrv-hr-trf-print__justify">
          <span className="zrv-hr-trf-print__corner zrv-hr-trf-print__corner--tl" aria-hidden="true" />
          <span className="zrv-hr-trf-print__corner zrv-hr-trf-print__corner--br" aria-hidden="true" />
          <div className="zrv-hr-trf-print__justify-label">
            {JUSTIFY_DOC_ICON}
            <small>Transfer Justification</small>
          </div>
          <span className="zrv-hr-trf-print__justify-divider" aria-hidden="true" />
          <p className={clean(justification) ? '' : 'zrv-hr-trf-print__empty'}>
            {clean(justification) || 'Not provided.'}
          </p>
        </div>
        <div className="zrv-hr-trf-print__remarks">
          <span className="zrv-hr-trf-print__info-head">{COMMENT_ICON}<small>Additional Remarks</small></span>
          <p className={clean(remarks) ? '' : 'zrv-hr-trf-print__empty'}>{clean(remarks) || 'Not provided'}</p>
        </div>
      </section>

      <section className="zrv-hr-trf-print__section">
        <div className="zrv-hr-trf-print__section-head">
          <span className="zrv-hr-trf-print__section-num">04</span>
          <h3>Approval</h3>
        </div>
        <div className="zrv-hr-trf-print__approvals">
          {approvalBlock(
            'requested',
            'Requested by',
            clean(requester?.employeeNumber) ? `Employee No. ${clean(requester.employeeNumber)}` : 'Requester',
            <b className="zrv-hr-trf-print__approval-name">{clean(requester?.name) || '—'}</b>,
          )}
          {approvals.map((item) =>
            approvalBlock(
              `route-${item.role}`,
              T.route[item.role] || item.role,
              stateLabel(item.state),
              null,
            ),
          )}
          {office.map((item) =>
            approvalBlock(
              `office-${item.role}`,
              T.office[item.role] || item.role,
              officeStateLabel(item),
              null,
            ),
          )}
        </div>
      </section>

      <footer className="zrv-hr-trf-print__footer">
        <span>ZAMIL DIGITALIZATION / HUMAN RESOURCES</span>
        <span>01 / 01</span>
      </footer>
    </article>
  )
}
