// Employee Clearance print sheet — approved design.
//
// Print-only document rendered through a portal when the user prints, so the
// application screen is never the print target. Every value comes from the
// form/record the editor already holds (no new fields): the employee, the
// reference number and actual status, contact, purpose, vacation dates, the
// IT access rows with their chosen actions, the sign-off names, dates and
// signature choices, who receives the computer/laptop, and per-department
// returned items with comments, cost (where the legacy form has one),
// approver and signature. Unsigned cells stay unsigned — nothing here
// invents an approval the record does not hold.
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { STATUS_TEXT } from '../shared/formRecords.js'
import { DISABLED_UNTIL, IT_ACTIONS, IT_SUBJECTS, SECTIONS, hasCost } from './clearanceModel.js'

const clean = (value) =>
  value == null || String(value).trim() === '' ? '' : String(value).trim()
const GOLD = '#C9A227'
const FOREST = '#154B3B'
const EMERALD = '#28634F'
const SAGE = '#A8BFB2'

const dateOf = (value) => (clean(value) ? enDate(clean(value)) : '—')
const actionOf = (value) =>
  clean(value) ? (IT_ACTIONS.find((item) => item.value === value)?.label ?? clean(value)) : '—'
const accessOf = (row) => {
  const value = clean(row?.accessTo)
  if (!value) return '—'
  return row.action === DISABLED_UNTIL ? enDate(value) : value
}
const signatureOf = (value) => clean(value) || 'Not signed'
const costOf = (value) => (clean(value) === '' ? '—' : clean(value))

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
}
const USER_ICON = (
  <svg viewBox="0 0 24 24" className="zrv-hr-ecl-print__avatar-icon" aria-hidden="true">
    <circle cx="12" cy="8" r="3.6" fill={EMERALD} />
    <path d="M5 19.2c1.2-3.4 3.8-5.1 7-5.1s5.8 1.7 7 5.1z" fill={EMERALD} />
  </svg>
)
const PEOPLE_ICON = (
  <svg {...iconProps} className="zrv-hr-ecl-print__org-icon">
    <circle cx="9" cy="8" r="3.2" stroke={EMERALD} strokeWidth="1.8" />
    <path
      d="M3.5 20c1-3.6 3-5.2 5.5-5.2s4.5 1.6 5.5 5.2M16 5.5a3.2 3.2 0 0 1 0 5.8M17.5 14.9c1.7.7 2.7 2.3 3.2 5.1"
      stroke={EMERALD}
      strokeWidth="1.8"
    />
  </svg>
)
const DOC_ICON = (
  <svg {...iconProps} className="zrv-hr-ecl-print__doc-icon">
    <rect x="6" y="3" width="12" height="18" rx="2" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M9 8h6M9 12h6M9 16h3.5" stroke={EMERALD} strokeWidth="1.8" />
  </svg>
)
const KEY_ICON = (
  <svg {...iconProps} className="zrv-hr-ecl-print__info-icon">
    <circle cx="8" cy="14" r="4.5" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M11.2 10.8L20 2M16 6l3 3M13.5 8.5l2.5 2.5" stroke={EMERALD} strokeWidth="1.8" />
  </svg>
)
const CAL_ICON = (
  <svg {...iconProps} className="zrv-hr-ecl-print__info-icon">
    <rect x="3.5" y="5" width="17" height="16" rx="2.5" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M3.5 10h17M8 2.8V7M16 2.8V7" stroke={EMERALD} strokeWidth="1.8" />
    <circle cx="8.2" cy="14.5" r="1.1" fill={EMERALD} stroke="none" />
    <circle cx="12" cy="14.5" r="1.1" fill={EMERALD} stroke="none" />
    <circle cx="15.8" cy="14.5" r="1.1" fill={GOLD} stroke="none" />
  </svg>
)
const PHONE_ICON = (
  <svg {...iconProps} className="zrv-hr-ecl-print__info-icon">
    <path
      d="M5 3h4l1.5 5-2.5 1.5a12 12 0 0 0 6.5 6.5L16 13.5l5 1.5v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z"
      stroke={EMERALD}
      strokeWidth="1.8"
    />
  </svg>
)
const BUILDING_ICON = (
  <svg {...iconProps} className="zrv-hr-ecl-print__info-icon">
    <path d="M5 21V5l7-2v18M12 21V9l7 3v9M3 21h18" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M8 8h1M8 12h1M8 16h1M15 14h1M15 18h1" stroke={EMERALD} strokeWidth="1.8" />
  </svg>
)
const USER_CHECK_ICON = (
  <svg {...iconProps} className="zrv-hr-ecl-print__approval-icon">
    <circle cx="10" cy="8" r="3.4" stroke={EMERALD} strokeWidth="1.8" />
    <path
      d="M4 20c.8-3.4 3-5 6-5 1.6 0 3 .5 4.1 1.4M15.5 18.5l2 2 4-4.2"
      stroke={EMERALD}
      strokeWidth="1.8"
    />
  </svg>
)
const MONITOR_ICON = (
  <svg {...iconProps} className="zrv-hr-ecl-print__approval-icon">
    <rect x="3" y="4" width="18" height="12" rx="2" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M9 20h6M12 16v4" stroke={EMERALD} strokeWidth="1.8" />
  </svg>
)
const ILLUSTRATION = (
  <svg viewBox="0 0 320 124" className="zrv-hr-ecl-print__illustration" aria-hidden="true">
    <path
      d="M8 40C80 8 200 2 312 26"
      fill="none"
      stroke={GOLD}
      strokeWidth="2"
      strokeDasharray="1 6"
      strokeLinecap="round"
    />
    <path d="M6 86C90 116 220 114 312 74" fill="none" stroke={SAGE} strokeWidth="2" />
    <path
      d="M30 104C120 122 230 118 300 96"
      fill="none"
      stroke={EMERALD}
      strokeWidth="1.6"
      opacity="0.55"
    />
    <g>
      <rect x="126" y="20" width="80" height="100" rx="9" fill="#FFFFFF" stroke={EMERALD} strokeWidth="2.6" />
      <rect x="152" y="11" width="28" height="16" rx="6" fill={FOREST} />
      <circle cx="166" cy="19" r="3" fill={GOLD} />
      <circle cx="166" cy="56" r="16" fill="#E7F1EB" stroke={EMERALD} strokeWidth="2.2" />
      <path d="M158 56l6 6 10-11" fill="none" stroke={FOREST} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M140 84h52M140 94h52M140 104h32" stroke={SAGE} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M138 84h10" stroke={GOLD} strokeWidth="2.6" strokeLinecap="round" />
    </g>
    <g>
      <circle cx="262" cy="41" r="14" fill={GOLD} />
      <path d="M254 41l6 6 10-11" fill="none" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </g>
    <g fill="none" strokeLinecap="round">
      <path d="M220 88l34-34" stroke={EMERALD} strokeWidth="3.4" />
      <circle cx="216" cy="92" r="10" stroke={GOLD} strokeWidth="3.2" />
      <path d="M244 64l8 8M252 56l8 8" stroke={EMERALD} strokeWidth="3.2" />
    </g>
    <path d="M60 26h10M65 21v10" stroke={SAGE} strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="100" cy="108" r="2.4" fill={GOLD} />
    <circle cx="216" cy="104" r="2.4" fill={EMERALD} />
  </svg>
)
const FOOTER_WAVE = (
  <svg viewBox="0 0 600 44" preserveAspectRatio="none" className="zrv-hr-ecl-print__footer-wave" aria-hidden="true">
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16v28H0z" fill={EMERALD} opacity="0.85" />
    <path d="M0 34C140 16 300 44 440 26S580 16 600 22v22H0z" fill={FOREST} />
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16" fill="none" stroke={GOLD} strokeWidth="1.6" />
    <path d="M0 12C160 0 320 20 600 4" fill="none" stroke={SAGE} strokeWidth="1.2" opacity="0.7" />
  </svg>
)

/**
 * Props are the resolved values the editor already holds: form (the live
 * clearance answers), record (saved record or null when unsaved) and
 * receiverLabel (the resolved computer/laptop receiver label, or '').
 */
export default function ClearancePrintSheet({ form, record = null, receiverLabel = '' }) {
  const employee = form?.employee ?? record?.employee ?? null
  const employeeName = clean(employee?.name) || '—'
  const department = clean(employee?.departmentName)
  const jobTitle = clean(employee?.jobTitle) || clean(employee?.position)
  const subDetail = jobTitle && jobTitle !== department ? jobTitle : department
  const reference = clean(record?.referenceNo)
  const statusText = record?.status
    ? (STATUS_TEXT[record.status] ?? String(record.status))
    : 'Not saved yet'
  const purpose = clean(form?.purpose)
  const vacation = clean(form?.vacationFrom)
    ? `${dateOf(form.vacationFrom)}${clean(form?.vacationTo) ? ` – ${dateOf(form.vacationTo)}` : ''}`
    : '—'
  const receiver =
    clean(receiverLabel) || clean(form?.computerReceivedBy) || clean(record?.computerReceivedBy)

  const infoItem = (icon, labelText, value) => (
    <div className="zrv-hr-ecl-print__info">
      <span className="zrv-hr-ecl-print__info-head">
        {icon}
        <small>{labelText}</small>
      </span>
      <b>{value}</b>
    </div>
  )
  const signCell = (icon, heading, name, date, signature, role) => (
    <div className="zrv-hr-ecl-print__approval-cell">
      <span className="zrv-hr-ecl-print__approval-head">
        {icon}
        <span>{heading}</span>
      </span>
      <b className="zrv-hr-ecl-print__approval-name">{clean(name) || '—'}</b>
      <small className="zrv-hr-ecl-print__approval-role">{role}</small>
      <small className="zrv-hr-ecl-print__approval-meta">
        {clean(date) ? `Date: ${dateOf(date)}` : 'No date'} · {signatureOf(signature)}
      </small>
      <span className="zrv-hr-ecl-print__sign-line" aria-hidden="true" />
    </div>
  )

  return (
    <article className="zrv-hr-ecl-print" aria-hidden="true">
      <header>
        <div className="zrv-hr-ecl-print__brandrow">
          <div className="zrv-hr-ecl-print__brand">
            <span className="zrv-hr-ecl-print__brand-main">ZAMIL PLASTIC</span>
            <span className="zrv-hr-ecl-print__brand-sub">DIGITALIZATION</span>
          </div>
          <div className="zrv-hr-ecl-print__org">
            {PEOPLE_ICON}
            <span>
              <span className="zrv-hr-ecl-print__org-main">HUMAN RESOURCES</span>
              <span className="zrv-hr-ecl-print__org-sub">EMPLOYEE SERVICES</span>
            </span>
          </div>
        </div>
        <div className="zrv-hr-ecl-print__titleblock">
          <div className="zrv-hr-ecl-print__title">
            <span className="zrv-hr-ecl-print__title-goldbar" aria-hidden="true" />
            <div>
              <h1>
                <span className="zrv-hr-ecl-print__title-strong">Employee</span>
                <span className="zrv-hr-ecl-print__title-italic">Clearance</span>
              </h1>
              <p className="zrv-hr-ecl-print__subtitle">
                Clearance of company items and IT access on leaving or transferring
              </p>
            </div>
          </div>
          {ILLUSTRATION}
        </div>
      </header>

      <section className="zrv-hr-ecl-print__summary">
        <span className="zrv-hr-ecl-print__avatar">{USER_ICON}</span>
        <div className="zrv-hr-ecl-print__summary-emp">
          <h2>{employeeName.toUpperCase()}</h2>
          <p>
            {`Employee Number: ${clean(employee?.employeeNumber) || '—'}`}
            {subDetail ? `  |  ${subDetail}` : ''}
          </p>
        </div>
        <span className="zrv-hr-ecl-print__summary-divider" aria-hidden="true" />
        {DOC_ICON}
        <div className="zrv-hr-ecl-print__summary-no">
          <small>Reference No.</small>
          <b>{reference || 'Not saved yet'}</b>
        </div>
        <span className="zrv-hr-ecl-print__summary-divider" aria-hidden="true" />
        <div className="zrv-hr-ecl-print__summary-status">
          <small>Status</small>
          <span className="zrv-hr-ecl-print__status-pill">{statusText}</span>
        </div>
      </section>

      <section className="zrv-hr-ecl-print__section">
        <div className="zrv-hr-ecl-print__section-head">
          <span className="zrv-hr-ecl-print__section-num">01</span>
          <h3>Clearance Details</h3>
        </div>
        <div className="zrv-hr-ecl-print__info-grid">
          {infoItem(BUILDING_ICON, 'Department', department || jobTitle || '—')}
          {infoItem(KEY_ICON, 'Purpose', purpose || '—')}
          {infoItem(CAL_ICON, 'Vacation', vacation)}
          {infoItem(PHONE_ICON, 'Contact No.', clean(form?.contact) || '—')}
        </div>
      </section>

      <section className="zrv-hr-ecl-print__section">
        <div className="zrv-hr-ecl-print__section-head">
          <span className="zrv-hr-ecl-print__section-num">02</span>
          <h3>IT Access</h3>
        </div>
        <table className="zrv-hr-ecl-print__table">
          <thead>
            <tr>
              <th>Subject</th>
              <th>Action</th>
              <th>Access to</th>
            </tr>
          </thead>
          <tbody>
            {IT_SUBJECTS.map((subject, index) => {
              const row = form?.itMatrix?.[index] ?? {}
              return (
                <tr key={subject}>
                  <td>{subject.replace(':', '')}</td>
                  <td>{actionOf(row.action)}</td>
                  <td>{accessOf(row)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>

      <section className="zrv-hr-ecl-print__section">
        <div className="zrv-hr-ecl-print__section-head">
          <span className="zrv-hr-ecl-print__section-num">03</span>
          <h3>Sign-off</h3>
        </div>
        <div className="zrv-hr-ecl-print__approvals">
          {signCell(
            USER_CHECK_ICON,
            'Department Manager',
            form?.departmentManager?.name,
            form?.departmentManager?.date,
            form?.departmentManager?.signature,
            'Department Manager',
          )}
          {signCell(
            USER_CHECK_ICON,
            'IT Manager',
            form?.itManager?.name,
            form?.itManager?.date,
            form?.itManager?.signature,
            'IT Manager',
          )}
          {signCell(
            MONITOR_ICON,
            'Computer / Laptop',
            receiver,
            '',
            form?.computerSignature,
            'Received by',
          )}
        </div>
      </section>

      <section className="zrv-hr-ecl-print__section">
        <div className="zrv-hr-ecl-print__section-head">
          <span className="zrv-hr-ecl-print__section-num">04</span>
          <h3>Departments Clearance</h3>
        </div>
        <table className="zrv-hr-ecl-print__table">
          <thead>
            <tr>
              <th>Department</th>
              <th>Items returned</th>
              <th>Cost / Dates</th>
              <th>Approver · Signature</th>
            </tr>
          </thead>
          <tbody>
            {SECTIONS.map((section) => {
              const value = form?.sections?.[section.key] ?? { items: [], comments: '' }
              const labels = new Map(section.items.map((item) => [item.code, item.label]))
              const returned = (value.items ?? [])
                .map((code) => labels.get(code) ?? code)
                .join(', ')
              const extra = hasCost(section.key)
                ? `Cost: ${costOf(value.cost)}`
                : `Visa: ${dateOf(value.visaExpiry)} · App: ${dateOf(value.appDate)}`
              return (
                <tr key={section.key}>
                  <td>
                    <b>{section.label}</b>
                    {clean(value.comments) ? (
                      <span className="zrv-hr-ecl-print__cell-note">{clean(value.comments)}</span>
                    ) : null}
                  </td>
                  <td>{returned || '—'}</td>
                  <td>{extra}</td>
                  <td>
                    {clean(value.approver) || '—'}
                    <span className="zrv-hr-ecl-print__cell-note">{signatureOf(value.signature)}</span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>

      <footer className="zrv-hr-ecl-print__footer">
        {FOOTER_WAVE}
        <div className="zrv-hr-ecl-print__footer-row">
          <span>ZAMIL DIGITALIZATION / HUMAN RESOURCES</span>
          <span>01 / 01</span>
        </div>
      </footer>
    </article>
  )
}
