// Personal Status Change print sheet.
//
// Print-only document rendered through a portal when the user prints, so the
// application screen is never the print target. Every value comes from the
// form/record the editor already holds (no new fields): the employee, the
// current record, the requested record, the dates, the remarks/views and the
// actual approval states. Blank values are shown as a dash, never invented.
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { RECORD_CHANGE_TEXT as T, ES_COMMON_TEXT as C } from '../shared/hrEmployeeServicesText.js'
import { PAY_KEYS, amountDelta, changeTypes, changedKeys } from './recordChangeModel.js'

const clean = (value) => (value == null || String(value).trim() === '' ? '' : String(value).trim())
const dash = (value) => clean(value) || '—'

const GLYPHS = {
  id: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <circle cx="8.5" cy="11" r="2.4" />
      <path d="M5.4 16c.5-1.7 1.7-2.5 3.1-2.5S11.1 14.3 11.6 16" />
      <path d="M14 10h4M14 13h3M14 16h2" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2.2" />
      <path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17" />
      <path d="M8 13h2M12 13h2M16 13h1M8 16.5h2M12 16.5h2" />
    </>
  ),
  briefcase: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="2.2" />
      <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3 12h18M10 12v2h4v-2" />
    </>
  ),
  award: (
    <>
      <circle cx="12" cy="9" r="5.2" />
      <path d="M8.7 13.5 7 21l5-2.4 5 2.4-1.7-7.5" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 8.5 4.5L12 12 3.5 7.5 12 3Z" />
      <path d="m4.5 11.5 7.5 4 7.5-4M4.5 15.5 12 19.5l7.5-4" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19c.7-3 2.8-4.6 5.5-4.6S13.8 16 14.5 19" />
      <path d="M15.5 5.3a3 3 0 0 1 0 5.7M17 14.7c2 .6 3.2 2 3.6 4.3" />
    </>
  ),
  wallet: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="2.4" />
      <path d="M3 9.5h18M16.5 14.5h1.5" />
    </>
  ),
  building: (
    <>
      <path d="M4 21V5.5L12 3l8 2.5V21" />
      <path d="M9 21v-4h6v4M8 8h1M15 8h1M8 11.5h1M15 11.5h1" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s6-5.1 6-10a6 6 0 1 0-12 0c0 4.9 6 10 6 10Z" />
      <circle cx="12" cy="11" r="2.2" />
    </>
  ),
  flag: (
    <>
      <path d="M6 21V4M6 4.8c3.5-2 6.5 2 10 0v8.5c-3.5 2-6.5-2-10 0" />
    </>
  ),
  file: (
    <>
      <path d="M7 3.5h6.5L19 9v11.5H7Z" />
      <path d="M13.5 3.5V9H19M9.5 13h5M9.5 16h3.5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.4" />
      <path d="M5 20c.8-3.4 3.3-5.2 7-5.2s6.2 1.8 7 5.2" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.2 12 2.6 2.6 5-5.4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  x: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6" />
    </>
  ),
  quote: (
    <>
      <path d="M9.5 6.5H5.5v5h4v6H3.5v-7c0-2.5 1.5-4 4-4h2ZM20.5 6.5h-4v5h4v6h-6v-7c0-2.5 1.5-4 4-4h2Z" />
    </>
  ),
  arrow: (
    <>
      <path d="M4 12h14M13.5 6.5 19 12l-5.5 5.5" />
    </>
  ),
  moon: (
    <>
      <path d="M20 15.2A8.5 8.5 0 0 1 8.8 4 8.5 8.5 0 1 0 20 15.2Z" />
    </>
  ),
}

function Glyph({ name, className = '' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`zrv-hr-pcr-print__glyph ${className}`.trim()}
      aria-hidden="true"
    >
      {GLYPHS[name]}
    </svg>
  )
}

const TITLE_ART = (
  <svg
    viewBox="0 0 210 124"
    className="zrv-hr-pcr-print__title-art"
    fill="none"
    aria-hidden="true"
  >
    <circle cx="150" cy="62" r="56" fill="#E7F1EB" />
    <circle cx="150" cy="62" r="42" fill="none" stroke="#A8BFB2" strokeWidth="1.3" />
    <circle cx="150" cy="62" r="28" fill="#FFFFFF" stroke="#28634F" strokeWidth="1.4" />
    <path
      d="M22 96c22-4 38-12 52-26 13-13 23-29 39-38"
      stroke="#507966"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeDasharray="2.5 3.5"
    />
    <path
      d="M118 28c8-8 18-11 28-10-2 11-9 20-20 24-4 1-8 1-11 0 1-5 2-10 3-14Z"
      fill="#A8BFB2"
    />
    <path
      d="M31 70c11-6 22-6 32-1-6 11-16 17-28 16-4 0-7-1-10-3 1-4 3-8 6-12Z"
      fill="#507966"
    />
    <rect x="106" y="47" width="88" height="56" rx="9" fill="#154B3B" />
    <rect x="112" y="53" width="76" height="44" rx="6" fill="none" stroke="#A8BFB2" strokeWidth="1.2" />
    <circle cx="128" cy="72" r="9" fill="#E7F1EB" />
    <path d="M123 72a5 5 0 0 1 10 0M128 67.5v2.2" stroke="#28634F" strokeWidth="1.6" />
    <path d="M144 65h31M144 72h25M144 79h20" stroke="#E7F1EB" strokeWidth="2" strokeLinecap="round" opacity=".9" />
    <circle cx="64" cy="44" r="15" fill="#28634F" />
    <path d="M55 44h13M63 39l5 5-5 5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="196" cy="112" r="5" fill="#28634F" />
    <circle cx="88" cy="18" r="4" fill="#A8BFB2" />
  </svg>
)

const TRANSITION_ICON = (
  <svg viewBox="0 0 60 32" className="zrv-hr-pcr-print__arrow-svg" fill="none" aria-hidden="true">
    <rect x="1" y="5" width="18" height="22" rx="4" fill="#E7F1EB" stroke="#A8BFB2" strokeWidth="1.2" />
    <path d="M7 12h6M7 17h6M7 22h4" stroke="#507966" strokeWidth="1.4" strokeLinecap="round" />
    <path d="M24 16h12M32 12l4 4-4 4" stroke="#28634F" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="41" y="5" width="18" height="22" rx="4" fill="#28634F" />
    <path d="M47 12h6M47 17h6M47 22h4" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
)

const approvalTone = (state) =>
  state === 'APPROVED'
    ? 'ok'
    : state === 'REJECTED'
      ? 'bad'
      : state === 'PENDING' || state === 'WAITING'
        ? 'wait'
        : 'draft'

export default function RecordChangePrintSheet({
  employee,
  current,
  revised,
  form,
  saved,
  status,
  hijri,
  approvals,
  shown,
  totalNow,
  totalRevised,
}) {
  const safeShown = (key, values) => (values ? shown(key, values) : '—')
  const types = changeTypes(current, revised)
  const changed = changedKeys(current, revised)
  const requestNo = clean(saved?.requestNumber) || 'Not saved'
  const requestStatus = C.status[status] ?? status
  const jobTitle = safeShown('positionCode', current)
  const documentNames = (form.attachments ?? [])
    .map((file) => clean(file.fileName))
    .filter(Boolean)
    .join(', ')
  const net = Number(totalRevised) - Number(totalNow)
  const netPercent = Number(totalNow) ? Math.round((net / Number(totalNow)) * 1000) / 10 : null
  const netTone = net > 0 ? 'up' : net < 0 ? 'down' : 'same'

  const valueOf = (key, values) => {
    if (!values) return '—'
    if (PAY_KEYS.includes(key)) return clean(values[key]) === '' ? '—' : C.sr(values[key])
    return dash(safeShown(key, values))
  }

  const rowDelta = (key) =>
    PAY_KEYS.includes(key) && current && revised ? amountDelta(current[key], revised[key]) : null

  const detailFields = [
    ['user', 'Requested by', saved?.requestedBy?.name],
    ['building', 'Department', employee?.departmentName],
    ['pin', 'Section', employee?.sectionName],
    ['flag', 'Nationality', employee?.nationality],
    ['calendar', 'Joining date', employee?.startDate ? enDate(employee.startDate) : ''],
    ['moon', 'Effective date (Hijri)', hijri],
    ['file', 'Supporting documents', documentNames],
  ]

  return (
    <article className="zrv-hr-pcr-print" aria-hidden="true">
      <header className="zrv-hr-pcr-print__masthead">
        <div className="zrv-hr-pcr-print__brand">
          <span className="zrv-hr-pcr-print__brand-main">ZAMIL PLASTIC</span>
          <span className="zrv-hr-pcr-print__brand-sub">DIGITALIZATION</span>
        </div>
        <div className="zrv-hr-pcr-print__org">
          <small>Human Resources</small>
          <span>EMPLOYEE SERVICES</span>
        </div>
      </header>

      <div className="zrv-hr-pcr-print__title-row">
        <div className="zrv-hr-pcr-print__title-block">
          <p className="zrv-hr-pcr-print__eyebrow">Personnel record · Form 1110</p>
          <h1 className="zrv-hr-pcr-print__title">
            <span className="zrv-hr-pcr-print__title-strong">Personal Status</span>
            <span className="zrv-hr-pcr-print__title-italic">Change</span>
          </h1>
          <p className="zrv-hr-pcr-print__title-desc">
            A formal record of the employee&apos;s current status, the requested change and its
            approval.
          </p>
        </div>
        {TITLE_ART}
      </div>

      <section className="zrv-hr-pcr-print__summary">
        <span className="zrv-hr-pcr-print__avatar">
          <Glyph name="id" />
        </span>
        <div className="zrv-hr-pcr-print__summary-id">
          <small>Employee</small>
          <h2>{dash(employee?.name)}</h2>
          <p>
            {clean(employee?.employeeNumber) ? `#${clean(employee.employeeNumber)}` : '—'}
            {clean(employee?.departmentName) ? ` · ${clean(employee.departmentName)}` : ''}
            {clean(employee?.sectionName) ? ` · ${clean(employee.sectionName)}` : ''}
          </p>
        </div>
        <dl className="zrv-hr-pcr-print__summary-facts">
          <div>
            <dt>Employee number</dt>
            <dd>{dash(employee?.employeeNumber)}</dd>
          </div>
          <div>
            <dt>Job title</dt>
            <dd>{dash(jobTitle)}</dd>
          </div>
          <div>
            <dt>Request number</dt>
            <dd>{requestNo}</dd>
          </div>
          <div>
            <dt>Approval status</dt>
            <dd>{requestStatus}</dd>
          </div>
        </dl>
      </section>

      <section className="zrv-hr-pcr-print__dates">
        <div className="zrv-hr-pcr-print__date-block">
          <Glyph name="calendar" className="zrv-hr-pcr-print__date-icon" />
          <div>
            <small>Request date</small>
            <b>{form.requestDate ? enDate(form.requestDate) : '—'}</b>
          </div>
        </div>
        <div className="zrv-hr-pcr-print__date-block">
          <Glyph name="calendar" className="zrv-hr-pcr-print__date-icon" />
          <div>
            <small>Effective date</small>
            <b>{form.effectiveDate ? enDate(form.effectiveDate) : '—'}</b>
            {hijri ? <span>{hijri}</span> : null}
          </div>
        </div>
      </section>

      <section className="zrv-hr-pcr-print__section">
        <div className="zrv-hr-pcr-print__section-head">
          <span className="zrv-hr-pcr-print__section-num">01</span>
          <h3>Current personal status</h3>
          <span className="zrv-hr-pcr-print__section-sub">Employee record on file</span>
        </div>
        <div className="zrv-hr-pcr-print__status-grid">
          <div className="zrv-hr-pcr-print__panel">
            <h4>Assignment</h4>
            <div className="zrv-hr-pcr-print__status-fields">
              {[
                ['briefcase', 'Position', safeShown('positionCode', current)],
                ['award', 'Grade', safeShown('gradeCode', current)],
                ['layers', 'Level', safeShown('levelCode', current)],
                ['users', 'Family status', safeShown('familyStatusCode', current)],
              ].map(([icon, label, value]) => (
                <div className="zrv-hr-pcr-print__status-field" key={label}>
                  <Glyph name={icon} className="zrv-hr-pcr-print__field-icon" />
                  <div>
                    <small>{label}</small>
                    <b>{dash(value)}</b>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="zrv-hr-pcr-print__panel">
            <h4>Current monthly pay</h4>
            <div className="zrv-hr-pcr-print__pay-grid">
              {PAY_KEYS.map((key) => (
                <div className="zrv-hr-pcr-print__pay-item" key={key}>
                  <small>{T.items[key][0]}</small>
                  <b>{current ? C.sr(current[key]) : '—'}</b>
                </div>
              ))}
              <div className="zrv-hr-pcr-print__pay-total">
                <span>Total monthly</span>
                <b>{current ? `${C.money(totalNow)} SR` : '—'}</b>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="zrv-hr-pcr-print__section">
        <div className="zrv-hr-pcr-print__section-head">
          <span className="zrv-hr-pcr-print__section-num">02</span>
          <h3>Requested change</h3>
          <span className="zrv-hr-pcr-print__section-sub">Current → requested</span>
        </div>
        {types.length ? (
          <>
            <p className="zrv-hr-pcr-print__type-line">
              {types.map((type) => T.changeTypes[type]).join(' · ')}
            </p>
            <div className="zrv-hr-pcr-print__transitions">
              <div className="zrv-hr-pcr-print__transition zrv-hr-pcr-print__transition--head">
                <span>Field</span>
                <span>Current</span>
                <span />
                <span>Requested</span>
                <span>Change</span>
              </div>
              {changed.map((key) => {
                const delta = rowDelta(key)
                return (
                  <div className="zrv-hr-pcr-print__transition" key={key}>
                    <div className="zrv-hr-pcr-print__transition-field">
                      <b>{T.items[key][0]}</b>
                    </div>
                    <div className="zrv-hr-pcr-print__transition-value">
                      {valueOf(key, current)}
                    </div>
                    <div className="zrv-hr-pcr-print__transition-arrow">
                      {TRANSITION_ICON}
                    </div>
                    <div className="zrv-hr-pcr-print__transition-value zrv-hr-pcr-print__transition-value--new">
                      {valueOf(key, revised)}
                    </div>
                    <div className="zrv-hr-pcr-print__transition-delta">
                      {delta ? (
                        <b>
                          {C.signed(delta.amount)} SR
                          {delta.percent === null ? null : (
                            <small> ({C.signed(delta.percent)}%)</small>
                          )}
                        </b>
                      ) : (
                        <span>—</span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        ) : (
          <p className="zrv-hr-pcr-print__empty">No changes have been recorded for this request.</p>
        )}
      </section>

      <section className="zrv-hr-pcr-print__section">
        <div className="zrv-hr-pcr-print__section-head">
          <span className="zrv-hr-pcr-print__section-num">03</span>
          <h3>Change details</h3>
          <span className="zrv-hr-pcr-print__section-sub">Context &amp; impact</span>
        </div>
        <div className="zrv-hr-pcr-print__details-grid">
          {detailFields.map(([icon, label, value]) => (
            <div className="zrv-hr-pcr-print__detail" key={label}>
              <Glyph name={icon} className="zrv-hr-pcr-print__field-icon" />
              <div>
                <small>{label}</small>
                <b>{dash(value)}</b>
              </div>
            </div>
          ))}
        </div>
        <div className="zrv-hr-pcr-print__impact">
          <div>
            <small>Monthly total before</small>
            <b>{current ? `${C.money(totalNow)} SR` : '—'}</b>
          </div>
          <div>
            <small>Monthly total requested</small>
            <b>{revised ? `${C.money(totalRevised)} SR` : '—'}</b>
          </div>
          <div className={`zrv-hr-pcr-print__impact-net zrv-hr-pcr-print__impact-net--${netTone}`}>
            <small>Net monthly change</small>
            <b>
              {current && revised ? `${C.signed(net)} SR` : '—'}
              {current && revised && netPercent !== null ? (
                <em> {C.signed(netPercent)}%</em>
              ) : null}
            </b>
          </div>
        </div>
      </section>

      <section className="zrv-hr-pcr-print__section zrv-hr-pcr-print__section--remarks">
        <div className="zrv-hr-pcr-print__remarks">
          <div className="zrv-hr-pcr-print__remarks-head">
            <Glyph name="quote" />
            <h3>Additional remarks</h3>
          </div>
          <p>{dash(form.remarks)}</p>
          {clean(form.views) ? (
            <div className="zrv-hr-pcr-print__remarks-views">
              <small>Views &amp; suggestions</small>
              <p>{clean(form.views)}</p>
            </div>
          ) : null}
        </div>
      </section>

      <section className="zrv-hr-pcr-print__section">
        <div className="zrv-hr-pcr-print__section-head">
          <span className="zrv-hr-pcr-print__section-num">04</span>
          <h3>Approval</h3>
          <span className="zrv-hr-pcr-print__section-sub">Actual workflow status</span>
        </div>
        <div className="zrv-hr-pcr-print__approvals">
          {approvals.map((item) => {
            const tone = approvalTone(item.state)
            return (
              <div className="zrv-hr-pcr-print__approval" key={item.key}>
                <Glyph
                  name={tone === 'ok' ? 'check' : tone === 'bad' ? 'x' : 'clock'}
                  className="zrv-hr-pcr-print__approval-icon"
                />
                <div>
                  <small>{item.role}</small>
                  <b>{item.name}</b>
                  <span
                    className={`zrv-hr-pcr-print__approval-state zrv-hr-pcr-print__approval-state--${tone}`}
                  >
                    {C.approval[item.state] ?? item.state}
                  </span>
                  {item.date ? (
                    <span className="zrv-hr-pcr-print__approval-date">{item.date}</span>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <footer className="zrv-hr-pcr-print__footer">
        <span>ZAMIL DIGITALIZATION / HUMAN RESOURCES</span>
        <span>Personal Status Change · {requestNo}</span>
      </footer>
    </article>
  )
}
