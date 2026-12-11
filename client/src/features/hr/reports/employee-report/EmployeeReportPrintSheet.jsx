import { COMMON_TEXT, REPORT_TEXT as T } from '../../recruitment/shared/hrRecruitmentText.js'
import { enDate } from '../../recruitment/shared/hrFormat.js'
import { percent } from '../../recruitment/shared/insightFormat.js'

const I = T.insight
const O = I.overview
const C = I.columns
const F = I.facts
const DASH = COMMON_TEXT.dash
const num = (value) => new Intl.NumberFormat('en-US').format(value ?? 0)
const val = (value) => (value === undefined || value === null || value === '' ? DASH : value)

const Icon = ({ d }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d={d} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
const ICONS = {
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  building: 'M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18M2 22h20M9 6h1M14 6h1M9 10h1M14 10h1M9 14h1M14 14h1M10 22v-3h4v3',
  handshake:
    'M11 17l2 2a1 1 0 0 0 1.4 0l3.9-3.9a1 1 0 0 0 0-1.4l-1.9-1.9M2 17v-6a2 2 0 0 1 2-2h4l5 5-3-3H7L3.6 7.4A2 2 0 0 0 2 9.3V17Zm20 0v-6a2 2 0 0 0-2-2h-4l-5 5 3-3h3l3.4-3.6A2 2 0 0 1 22 9.3V17Z',
  calendar: 'M8 2v4M16 2v4M3 8h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  user: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  id: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5ZM8 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm-3 6c.6-1.7 1.7-2.5 3-2.5s2.4.8 3 2.5M14 9h4M14 13h4',
  doc: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z M14 2v6h6M9 13h6M9 17h6',
  list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  check: 'M20 6 9 17l-5-5',
}

function RankPanel({ icon, title, items, more }) {
  const peak = Math.max(1, ...(items ?? []).map((item) => item.count ?? 0))
  return (
    <section className="zrv-hr-er-print__panel">
      <h3>
        <span className="zrv-hr-er-print__panel-icon">
          <Icon d={icon} />
        </span>
        {title}
        {more ? <small>{O.more(more)}</small> : null}
      </h3>
      {items?.length ? (
        <ol className="zrv-hr-er-print__rank">
          {items.map((item, index) => (
            <li key={item.key ?? index}>
              <span className="zrv-hr-er-print__rank-n">{index + 1}</span>
              <span className="zrv-hr-er-print__rank-label">{val(item.label)}</span>
              <span className="zrv-hr-er-print__rank-track" aria-hidden="true">
                <i style={{ width: `${Math.max(0, ((item.count ?? 0) / peak) * 100)}%` }} />
              </span>
              <b>{num(item.count)}</b>
            </li>
          ))}
        </ol>
      ) : (
        <p className="zrv-hr-er-print__empty">{DASH}</p>
      )}
    </section>
  )
}

function Field({ icon, label, children }) {
  return (
    <div className="zrv-hr-er-print__field">
      <span className="zrv-hr-er-print__field-icon">
        <Icon d={icon} />
      </span>
      <span className="zrv-hr-er-print__field-label">{label} :</span>
      <span className="zrv-hr-er-print__field-value">{children}</span>
    </div>
  )
}

// Contractor Employee Report print sheet. Every value comes from the report's
// own filtered, sorted data handed in by the page: workforce counts, the top
// department/contractor rankings with their left-out totals, the started
// breakdown, and every matching employee row in order. Nothing the reference
// illustrates (movements, nationalities, demographics, salary) is shown,
// because the report does not hold it.
export default function EmployeeReportPrintSheet({
  headcount = { total: 0, active: 0, inactive: 0 },
  departments = [],
  departmentsMore = 0,
  contractors = [],
  contractorsMore = 0,
  breakdownItems = [],
  rows = [],
  sortLabel = '',
  sortOrder = '',
  filtersMeta = [],
  generatedOn = '',
}) {
  const total = headcount.total ?? 0
  const active = headcount.active ?? 0
  const inactive = headcount.inactive ?? 0
  const peak = Math.max(1, ...breakdownItems.map((item) => item.count ?? 0))
  return (
    <div className="zrv-hr-er-print">
      <header className="zrv-hr-er-print__brand">
        <div className="zrv-hr-er-print__brand-l">
          <span className="zrv-hr-er-print__logo" aria-hidden="true">
            <i />
            <i />
          </span>
          <span>
            <b>ZAMIL PLASTIC</b>
            <small>DIGITALIZATION</small>
          </span>
        </div>
        <div className="zrv-hr-er-print__brand-r">
          <span className="zrv-hr-er-print__brand-icon">
            <Icon d={ICONS.users} />
          </span>
          <span>
            <b>HUMAN RESOURCES</b>
            <small>REPORTS</small>
          </span>
        </div>
      </header>
      <svg className="zrv-hr-er-print__wave" viewBox="0 0 1200 18" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 12 C 180 2, 320 20, 520 10 S 900 2, 1200 12 L1200 18 L0 18 Z" fill="#154b3b" />
        <path d="M0 15 C 220 6, 420 20, 640 12 S 980 6, 1200 15" fill="none" stroke="#c9a227" strokeWidth="1.6" />
      </svg>

      <div className="zrv-hr-er-print__title">
        <h1>{T.title}</h1>
        <p>
          <Icon d={ICONS.calendar} /> Generated on: {generatedOn ? enDate(generatedOn) : DASH}
        </p>
      </div>

      {filtersMeta?.length ? (
        <p className="zrv-hr-er-print__meta">
          {filtersMeta.map((item) => (
            <span key={item.label}>
              <b>{item.label}:</b> {val(item.value)}
            </span>
          ))}
        </p>
      ) : null}

      <div className="zrv-hr-er-print__summary">
        <section className="zrv-hr-er-print__panel zrv-hr-er-print__headcount">
          <h3>
            <span className="zrv-hr-er-print__panel-icon">
              <Icon d={ICONS.users} />
            </span>
            Headcount
            <small>{O.activeShare(percent(active, total))}</small>
          </h3>
          <p className="zrv-hr-er-print__headcount-sub">Total number of contract employees</p>
          <div className="zrv-hr-er-print__hero">
            <b>{num(total)}</b>
            <span>{O.employees}</span>
          </div>
          <div className="zrv-hr-er-print__twin">
            <div className="zrv-hr-er-print__twin-tile zrv-hr-er-print__twin-tile--ok">
              <Icon d={ICONS.check} />
              <b>{num(active)}</b>
              <span>{O.active}</span>
            </div>
            <div className="zrv-hr-er-print__twin-tile zrv-hr-er-print__twin-tile--warn">
              <Icon d={ICONS.check} />
              <b>{num(inactive)}</b>
              <span>{O.inactive}</span>
            </div>
          </div>
          <div className="zrv-hr-er-print__split" aria-hidden="true">
            <i style={{ flexGrow: total ? active : 1 }} />
            <i style={{ flexGrow: total ? inactive : 1 }} />
          </div>
        </section>

        <RankPanel icon={ICONS.building} title={O.departments} items={departments} more={departmentsMore} />

        <RankPanel icon={ICONS.handshake} title={O.contractors} items={contractors} more={contractorsMore} />

        <section className="zrv-hr-er-print__panel">
          <h3>
            <span className="zrv-hr-er-print__panel-icon">
              <Icon d={ICONS.list} />
            </span>
            {I.breakdown}
          </h3>
          {breakdownItems?.length ? (
            <ol className="zrv-hr-er-print__rank">
              {breakdownItems.map((item) => (
                <li key={item.key}>
                  <span className="zrv-hr-er-print__rank-label">{val(item.label)}</span>
                  <span className="zrv-hr-er-print__rank-track" aria-hidden="true">
                    <i style={{ width: `${((item.count ?? 0) / peak) * 100}%` }} />
                  </span>
                  <b>{num(item.count)}</b>
                </li>
              ))}
            </ol>
          ) : (
            <p className="zrv-hr-er-print__empty">{DASH}</p>
          )}
        </section>
      </div>

      <div className="zrv-hr-er-print__employees-head">
        <h2>
          <Icon d={ICONS.users} /> {I.heading}
          <span>{num(rows.length)}</span>
        </h2>
        {(sortLabel || sortOrder) && (
          <p>
            Sort by: <b>{val(sortLabel)}</b>
            {sortOrder ? ` · ${sortOrder}` : ''}
          </p>
        )}
      </div>

      {rows?.length ? (
        <div className="zrv-hr-er-print__employee-list">
          {rows.map((row, index) => (
            <article key={row.empId || index}>
              <header>
                <span className="zrv-hr-er-print__list-no">{index + 1}</span>
                <span className="zrv-hr-er-print__list-empno">
                  {C.number} {val(row.employeeNumber)}
                </span>
                {row.status ? (
                  <span className={`zrv-hr-er-print__status zrv-hr-er-print__status--${row.status === 'Active' ? 'ok' : 'warn'}`}>
                    {row.status}
                  </span>
                ) : null}
              </header>
              <div className="zrv-hr-er-print__list-fields">
                <Field icon={ICONS.user} label={C.name}>
                  {val(row.name)}
                </Field>
                <Field icon={ICONS.doc} label={C.contractor}>
                  {val(row.contractorName)}
                  {row.contractorNumber ? <small>#{row.contractorNumber}</small> : null}
                </Field>
                <Field icon={ICONS.id} label={F.job}>
                  {val(row.jobTitle)}
                </Field>
                <Field icon={ICONS.calendar} label={C.start}>
                  {row.startDate ? enDate(row.startDate) : DASH}
                </Field>
                <Field icon={ICONS.building} label={C.division}>
                  {val(row.division)}
                </Field>
                <Field icon={ICONS.calendar} label={C.end}>
                  {row.endDate ? enDate(row.endDate) : DASH}
                </Field>
                <Field icon={ICONS.building} label={C.department}>
                  {val(row.department)}
                  {row.productionSection ? <small>{row.productionSection}</small> : null}
                </Field>
                <Field icon={ICONS.check} label={C.status}>
                  {val(row.status)}
                </Field>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="zrv-hr-er-print__no-rows">{I.empty}</p>
      )}

      <footer className="zrv-hr-er-print__foot">
        <svg viewBox="0 0 1200 26" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 14 C 200 4, 380 24, 600 12 S 1000 4, 1200 14 L1200 26 L0 26 Z" fill="#154b3b" />
          <path d="M0 18 C 240 8, 460 24, 700 14 S 1040 8, 1200 18" fill="none" stroke="#c9a227" strokeWidth="1.6" />
        </svg>
        <span>ZAMIL DIGITALIZATION / HUMAN RESOURCES</span>
      </footer>
    </div>
  )
}
