import { ORIENTATION_TEXT as T } from '../shared/hrRecruitmentText.js'
import { enDate } from '../shared/hrFormat.js'

const np = (value) => {
  if (value === null || value === undefined) return 'Not provided'
  const text = String(value).trim()
  return text === '' ? 'Not provided' : text
}

const dateRange = (from, to) => {
  const fromText = enDate(from)
  const toText = enDate(to)
  if (!fromText && !toText) return 'Not provided'
  if (fromText && toText && fromText !== toText) return `${fromText} – ${toText}`
  return fromText || toText
}

export default function OrientationPrintSheet({ employee, record, form, status, scheduledBy }) {
  const P = T.print
  const lines = Array.isArray(form?.lines) ? form.lines : []
  const statusLabel = T.status[status] ?? status ?? 'Draft'
  const scheduledByName = np(scheduledBy || record?.scheduledByName)

  const employeeName = np(employee?.name)
  const division = np(employee?.divisionName || employee?.division)
  const reference = np(record?.scheduleNumber)
  const startingDate = employee?.startDate ? enDate(employee.startDate) : 'Not provided'

  const fromOrient = form?.fromOrient ? enDate(form.fromOrient) : 'Not provided'
  const toOrient = form?.fromOrient ? enDate(form.fromOrient) : 'Not provided'

  return (
    <section className="zrv-hr-ori-print" aria-hidden="true">
      <header className="zrv-hr-ori-print__header">
        <div className="zrv-hr-ori-print__brand">
          <div className="zrv-hr-ori-print__brand-main">ZAMIL PLASTIC</div>
          <div className="zrv-hr-ori-print__brand-sub">DIGITALIZATION</div>
        </div>
        <div className="zrv-hr-ori-print__org">HUMAN RESOURCES / RECRUITMENT</div>
      </header>

      <div className="zrv-hr-ori-print__title-row">
        <div>
          <div className="zrv-hr-ori-print__eyebrow">NEW EMPLOYEE / ONBOARDING</div>
          <h1 className="zrv-hr-ori-print__title">
            <span className="zrv-hr-ori-print__title-strong">Orientation</span>{' '}
            <span className="zrv-hr-ori-print__title-italic">training</span>
          </h1>
        </div>
        <div className="zrv-hr-ori-print__chevrons" aria-hidden="true">
          <svg viewBox="0 0 120 40" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M2 4 L22 20 L2 36" stroke="#9ca3af" strokeWidth="1.5" fill="none" />
            <path d="M32 4 L52 20 L32 36" stroke="#9ca3af" strokeWidth="1.5" fill="none" />
            <path d="M62 4 L82 20 L62 36" stroke="#9ca3af" strokeWidth="1.5" fill="none" />
            <path d="M92 4 L112 20 L92 36" stroke="#9ca3af" strokeWidth="1.5" fill="none" />
          </svg>
        </div>
      </div>

      <section className="zrv-hr-ori-print__info">
        <div className="zrv-hr-ori-print__info-left">
          <div className="zrv-hr-ori-print__info-field">
            <small>NAME OF EMPLOYEE</small>
            <b>{employeeName}</b>
          </div>
          <div className="zrv-hr-ori-print__info-divider" />
          <div className="zrv-hr-ori-print__info-field">
            <small>DIVISION</small>
            <b>{division}</b>
          </div>
        </div>
        <div className="zrv-hr-ori-print__info-right">
          <div className="zrv-hr-ori-print__info-field">
            <small>REFERENCE #</small>
            <b>{reference}</b>
          </div>
          <div className="zrv-hr-ori-print__info-field">
            <small>STARTING DATE</small>
            <b>{startingDate}</b>
          </div>
        </div>
      </section>

      <section className="zrv-hr-ori-print__section">
        <div className="zrv-hr-ori-print__section-head">
          <span className="zrv-hr-ori-print__section-num">01</span>
          <h3>Orientation duration</h3>
          <span className="zrv-hr-ori-print__section-sub">Training period</span>
        </div>
        <hr className="zrv-hr-ori-print__section-rule" />
        <div className="zrv-hr-ori-print__duration">
          <div className="zrv-hr-ori-print__duration-field">
            <small>FROM</small>
            <b>{fromOrient}</b>
          </div>
          <div className="zrv-hr-ori-print__duration-arrow" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <circle cx="12" cy="12" r="11" stroke="#28634F" strokeWidth="1.5" />
              <path d="M7 12 H17 M13 8 L17 12 L13 16" stroke="#28634F" strokeWidth="1.5" fill="none" />
            </svg>
          </div>
          <div className="zrv-hr-ori-print__duration-field">
            <small>TO</small>
            <b>{toOrient}</b>
          </div>
        </div>
      </section>

      <section className="zrv-hr-ori-print__section">
        <div className="zrv-hr-ori-print__section-head">
          <span className="zrv-hr-ori-print__section-num">02</span>
          <h3>Orientation schedule</h3>
          <span className="zrv-hr-ori-print__section-sub">Department sessions</span>
        </div>
        <hr className="zrv-hr-ori-print__section-rule" />
        <table className="zrv-hr-ori-print__table">
          <thead>
            <tr>
              {P.columns.map((column) => (
                <th key={column}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 ? (
              <tr>
                <td colSpan={P.columns.length} className="zrv-hr-ori-print__empty">
                  No orientation sessions added
                </td>
              </tr>
            ) : (
              lines.map((line, index) => (
                <tr key={`${line.department}-${index}`}>
                  <td>{np(line.department)}</td>
                  <td>{np(line.departmentHead)}</td>
                  <td>{dateRange(line.fromDate, line.toDate)}</td>
                  <td>{np(line.timeFrom)}</td>
                  <td>{np(line.timeTo)}</td>
                  <td>{np(line.remarks)}</td>
                  <td />
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <section className="zrv-hr-ori-print__section">
        <div className="zrv-hr-ori-print__section-head">
          <span className="zrv-hr-ori-print__section-num">03</span>
          <h3>Schedule &amp; signatures</h3>
          <span className="zrv-hr-ori-print__section-sub">HR review</span>
        </div>
        <hr className="zrv-hr-ori-print__section-rule" />
        <div className="zrv-hr-ori-print__scheduled-by">
          <small>ORIENTATION SCHEDULE BY</small>
          <b>{scheduledByName}</b>
        </div>
        <div className="zrv-hr-ori-print__signs">
          <div className="zrv-hr-ori-print__sign-box">
            <div className="zrv-hr-ori-print__sign-line" />
            <span className="zrv-hr-ori-print__sign-status">{statusLabel}</span>
            <b>HR SUPERVISOR</b>
          </div>
          <div className="zrv-hr-ori-print__sign-box">
            <div className="zrv-hr-ori-print__sign-line" />
            <span className="zrv-hr-ori-print__sign-status">{statusLabel}</span>
            <b>MANAGER</b>
          </div>
        </div>
      </section>

      <footer className="zrv-hr-ori-print__footer">
        <span>ZAMIL DIGITALIZATION / HUMAN RESOURCES</span>
        <span className="zrv-hr-ori-print__page-no" aria-hidden="true" />
      </footer>
    </section>
  )
}
