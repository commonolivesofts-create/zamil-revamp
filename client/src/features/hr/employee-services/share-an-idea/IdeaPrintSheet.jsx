// Share an Idea print sheet — approved innovation design.
//
// Print-only document rendered through a portal when the user prints, so the
// application screen is never the print target. Every value comes from the
// form/record the editor already holds (no new fields): the employee ribbon,
// the idea details, the idea description, the investment and server-calculated
// financial values, the actual request status and the footer. Artwork is local
// SVG; no external images or emojis.
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { STATUS_TEXT } from '../shared/formRecords.js'
import { formatSar } from './ideaModel.js'

const clean = (value) => (value == null || String(value).trim() === '' ? '' : String(value).trim())

const labelOf = (list, value) => (list ?? []).find((item) => item.value === value)?.label ?? ''

const Gear = ({ cx, cy, r, fill }) => (
  <g>
    {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
      <rect
        key={angle}
        x={cx - 3}
        y={cy - r - 4}
        width="6"
        height="8"
        rx="1.5"
        fill={fill}
        transform={`rotate(${angle} ${cx} ${cy})`}
      />
    ))}
    <circle cx={cx} cy={cy} r={r} fill={fill} />
    <circle cx={cx} cy={cy} r={r * 0.42} fill="#F7FCF9" />
  </g>
)

const BrandMark = (
  <svg viewBox="0 0 46 30" className="zrv-hr-idea-print__mark" aria-hidden="true">
    <path d="M1 29 L12 1 L19 1 L8 29 Z" fill="#1F7A4D" />
    <path d="M13 29 L24 1 L31 1 L20 29 Z" fill="#2E9B63" />
    <path d="M25 29 L36 1 L43 1 L32 29 Z" fill="#5DBB86" />
  </svg>
)

const PeopleIcon = (
  <svg viewBox="0 0 32 32" className="zrv-hr-idea-print__people" aria-hidden="true">
    <circle cx="12" cy="11" r="4.2" fill="none" stroke="#1F7A4D" strokeWidth="2" />
    <path
      d="M4 26c0-4.4 3.6-7 8-7s8 2.6 8 7"
      fill="none"
      stroke="#1F7A4D"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <circle cx="23" cy="12" r="3.2" fill="none" stroke="#2E9B63" strokeWidth="2" />
    <path
      d="M19 26c.4-3.6 3-5.6 6.4-5.6 2.6 0 4.8 1.4 5.6 3.6"
      fill="none"
      stroke="#2E9B63"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
)

const InnovationArt = (
  <svg viewBox="0 0 460 220" className="zrv-hr-idea-print__art" aria-hidden="true">
    <defs>
      <linearGradient id="ip-bulb" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#F7FCF9" />
        <stop offset="1" stopColor="#CBE7D8" />
      </linearGradient>
    </defs>

    <path
      d="M0 190 C80 150 150 215 240 180 C330 145 390 200 460 165 L460 220 L0 220 Z"
      fill="#E7F1EB"
    />
    <path
      d="M0 205 C90 170 160 225 250 195 C340 165 400 205 460 180"
      fill="none"
      stroke="#C9A227"
      strokeWidth="2.5"
    />
    <path
      d="M0 214 C100 185 170 232 260 205 C350 178 410 212 460 192"
      fill="none"
      stroke="#FFFFFF"
      strokeWidth="1.5"
      opacity="0.8"
    />

    <ellipse
      cx="250"
      cy="112"
      rx="118"
      ry="44"
      fill="none"
      stroke="#C9A227"
      strokeWidth="2.2"
      transform="rotate(-10 250 112)"
    />

    <rect x="214" y="168" width="72" height="10" rx="5" fill="#1F7A4D" />
    <rect x="222" y="160" width="56" height="10" rx="5" fill="#2E9B63" />

    <circle cx="250" cy="104" r="58" fill="url(#ip-bulb)" stroke="#2E9B63" strokeWidth="2.4" />
    <path
      d="M250 62c-18 0-31 13-31 30 0 11 6 18 11 23 3 3 4 6 4 9v5h32v-5c0-3 1-6 4-9 5-5 11-12 11-23 0-17-13-30-31-30Z"
      fill="none"
      stroke="#1F7A4D"
      strokeWidth="1.8"
    />
    <path d="M236 118h28" stroke="#C9A227" strokeWidth="3" strokeLinecap="round" />

    <Gear cx={236} cy={100} r={16} fill="#2E9B63" />
    <Gear cx={266} cy={112} r={12} fill="#C9A227" />

    <path d="M300 150c8-14 22-18 34-14-4 12-16 20-34 14Z" fill="#57B77F" />
    <path d="M312 160c10-8 22-8 30-2-8 8-20 10-30 2Z" fill="#2E9B63" />
    <path d="M196 150c-8-14-22-18-34-14 4 12 16 20 34 14Z" fill="#57B77F" />

    <g transform="translate(70 40)">
      <rect width="38" height="38" rx="10" fill="#2E9B63" />
      <path
        d="M10 26V16M19 26V10M28 26V20"
        stroke="#fff"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </g>
    <g transform="translate(352 40)">
      <rect width="38" height="38" rx="10" fill="#2E9B63" />
      <circle cx="19" cy="19" r="9" fill="none" stroke="#fff" strokeWidth="2.2" />
      <circle cx="19" cy="19" r="3.5" fill="none" stroke="#fff" strokeWidth="2.2" />
    </g>
    <g transform="translate(70 118)">
      <rect width="38" height="38" rx="10" fill="#2E9B63" />
      <circle cx="14" cy="15" r="4" fill="none" stroke="#fff" strokeWidth="2" />
      <circle cx="25" cy="17" r="3" fill="none" stroke="#fff" strokeWidth="2" />
      <path
        d="M7 29c0-4 3-6 7-6s7 2 7 6M21 29c.3-3 2.4-5 5.4-5 2.2 0 4 1 4.6 3"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </g>
    <g transform="translate(352 118)">
      <rect width="38" height="38" rx="10" fill="#2E9B63" />
      <circle cx="19" cy="19" r="6" fill="none" stroke="#fff" strokeWidth="2" />
      <path
        d="M19 9v4M19 25v4M9 19h4M25 19h4M12 12l3 3M23 23l3 3M26 12l-3 3M15 23l-3 3"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </g>
  </svg>
)

const BrainBulb = (
  <svg viewBox="0 0 200 220" className="zrv-hr-idea-print__brain" aria-hidden="true">
    <defs>
      <linearGradient id="ip-brain-bulb" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#F7FCF9" />
        <stop offset="1" stopColor="#CBE7D8" />
      </linearGradient>
    </defs>
    <path
      d="M0 190 C40 170 70 200 110 185 C150 170 175 195 200 180 L200 220 L0 220 Z"
      fill="#D8EADF"
    />
    <ellipse cx="100" cy="196" rx="52" ry="10" fill="#B9D8C7" />
    <rect x="72" y="182" width="56" height="10" rx="5" fill="#2E9B63" />
    <circle cx="100" cy="112" r="62" fill="url(#ip-brain-bulb)" stroke="#2E9B63" strokeWidth="2.4" />
    {[-70, -45, -20, 20, 45, 70].map((angle) => (
      <line
        key={angle}
        x1="100"
        y1="34"
        x2="100"
        y2="22"
        stroke="#C9A227"
        strokeWidth="3"
        strokeLinecap="round"
        transform={`rotate(${angle} 100 112)`}
      />
    ))}
    <path
      d="M100 78c-14 0-24 9-24 21 0 6 2 11 6 15 2 2 3 4 3 6v6h30v-6c0-2 1-4 3-6 4-4 6-9 6-15 0-12-10-21-24-21Z"
      fill="none"
      stroke="#1F7A4D"
      strokeWidth="2"
    />
    <path
      d="M88 96c4-4 8-4 12 0M100 96c4-4 8-4 12 0M88 108c4-4 8-4 12 0M100 108c4-4 8-4 12 0M94 120h12"
      fill="none"
      stroke="#1F7A4D"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
    <path d="M84 132h32" stroke="#C9A227" strokeWidth="3" strokeLinecap="round" />
  </svg>
)

const FieldIcon = ({ name }) => {
  const paths = {
    layers: <path d="M12 3 3 8l9 5 9-5-9-5Zm-9 9 9 5 9-5M3 15l9 5 9-5" />,
    org: <path d="M12 3v4M6 21v-4h12v4M6 17v-4h12v4M12 7v6" />,
    target: (
      <>
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    grid: (
      <>
        <rect x="4" y="4" width="6" height="6" />
        <rect x="14" y="4" width="6" height="6" />
        <rect x="4" y="14" width="6" height="6" />
        <rect x="14" y="14" width="6" height="6" />
      </>
    ),
    plant: <path d="M12 21V9M12 9c0-3 2-5 5-5 0 3-2 5-5 5Zm0 0c0-3-2-5-5-5 0 3 2 5 5 5Z" />,
    calendar: (
      <>
        <rect x="4" y="5" width="16" height="15" rx="2" />
        <path d="M4 9h16M8 3v4M16 3v4" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
      </>
    ),
    doc: (
      <>
        <path d="M6 3h8l4 4v14H6z" />
        <path d="M14 3v4h4M9 12h6M9 16h6" />
      </>
    ),
    chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
    award: (
      <>
        <circle cx="12" cy="9" r="5" />
        <path d="M9 13l-2 8 5-3 5 3-2-8" />
      </>
    ),
    bulb: <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10c1 1 1 2 1 3h6c0-1 0-2 1-3a6 6 0 0 0-4-10Z" />,
    status: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M8 12l3 3 5-6" />
      </>
    ),
  }
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="zrv-hr-idea-print__field-icon"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}

export default function IdeaPrintSheet({ form, record, lookups }) {
  const employee = form?.employee ?? record?.employee ?? null
  const employeeName = clean(employee?.name) || 'Employee not selected'
  const employeeNumber = clean(employee?.employeeNumber)
  const department = clean(employee?.departmentName)
  const division = labelOf(lookups?.divisions, form?.division) || clean(record?.divisionName)
  const investmentCategory =
    labelOf(lookups?.investmentCategories, form?.investmentCategory) ||
    clean(record?.investmentCategory)
  const projectType = labelOf(lookups?.projectTypes, form?.projectType) || clean(record?.projectType)
  const title = clean(form?.title)
  const idea = clean(form?.idea)
  const hasInvestment = form?.hasInvestment ?? record?.hasInvestment ?? ''
  const investmentValue =
    hasInvestment === 'yes'
      ? clean(form?.investmentValue) !== ''
        ? form.investmentValue
        : record?.investmentValue
      : null
  const saving =
    form?.saving !== '' && form?.saving != null ? form.saving : record?.saving
  const feasibility = record?.feasibility ?? null
  const status = record?.status ? (STATUS_TEXT[record.status] ?? record.status) : 'Not saved'
  const requestNo = clean(record?.idNo)
  const ideaDate = record?.creationDate ? enDate(record.creationDate) : ''

  const investmentNeeded =
    hasInvestment === 'yes' ? 'Yes' : hasInvestment === 'no' ? 'No' : '—'
  const investmentAmount =
    hasInvestment === 'yes'
      ? formatSar(investmentValue)
      : hasInvestment === 'no'
        ? 'None'
        : '—'
  const financial = (value, format) =>
    feasibility ? format(value) : 'On save'

  const details = [
    ['layers', 'Idea Title', title || '—'],
    ['user', 'Employee Number', employeeNumber || '—'],
    ['org', 'Department', department || '—'],
    ['plant', 'Division', division || '—'],
    ['target', 'Investment Category', investmentCategory || '—'],
    ['grid', 'Project Type', projectType || '—'],
    ['calendar', 'Idea Date', ideaDate || '—'],
  ]

  const impact = [
    ['Investment Needed', investmentNeeded],
    ['Investment Category', investmentCategory || '—'],
    ['Investment Amount', investmentAmount],
    ['Saving Value (SAR / Year)', formatSar(saving)],
    ['Depreciation', financial(feasibility?.depreciation, formatSar)],
    ['NPV (8 %)', financial(feasibility?.npv, formatSar)],
    ['IRR', feasibility ? `${feasibility.irr ?? 0} %` : 'On save'],
    ['ROI', feasibility ? String(feasibility.roi ?? 0) : 'On save'],
  ]

  return (
    <article className="zrv-hr-idea-print" aria-hidden="true">
      <header className="zrv-hr-idea-print__masthead">
        <div className="zrv-hr-idea-print__brand">
          {BrandMark}
          <div>
            <span className="zrv-hr-idea-print__brand-main">ZAMIL PLASTIC</span>
            <span className="zrv-hr-idea-print__brand-sub">DIGITALIZATION</span>
          </div>
        </div>
        <div className="zrv-hr-idea-print__org">
          {PeopleIcon}
          <div>
            <span>HUMAN RESOURCES</span>
            <span>EMPLOYEE SERVICES</span>
          </div>
        </div>
      </header>

      <section className="zrv-hr-idea-print__hero">
        <div className="zrv-hr-idea-print__hero-copy">
          <h1 className="zrv-hr-idea-print__title">
            <span className="zrv-hr-idea-print__title-line">Share an</span>
            <span className="zrv-hr-idea-print__title-line">
              <span className="zrv-hr-idea-print__title-green">Idea</span>{' '}
              <span className="zrv-hr-idea-print__title-gold">Request</span>
            </span>
          </h1>
          <p className="zrv-hr-idea-print__tagline">
            Submit your idea to drive improvement, innovation and value for Zamil Plastic.
          </p>
        </div>
        <div className="zrv-hr-idea-print__hero-art">{InnovationArt}</div>
      </section>

      <section className="zrv-hr-idea-print__ribbon">
        <div className="zrv-hr-idea-print__ribbon-person">
          <span className="zrv-hr-idea-print__ribbon-avatar">
            <FieldIcon name="user" />
          </span>
          <div>
            <b>{employeeName}</b>
            <small>
              Employee Number: {employeeNumber || '—'}
              {department ? ` · ${department}` : ''}
            </small>
          </div>
        </div>
        <div className="zrv-hr-idea-print__ribbon-meta">
          <div>
            <small>Request No.</small>
            <b>{requestNo || '—'}</b>
          </div>
          <div>
            <small>Status</small>
            <span className="zrv-hr-idea-print__status">{status}</span>
          </div>
        </div>
      </section>

      <section className="zrv-hr-idea-print__details">
        <div className="zrv-hr-idea-print__details-art">{BrainBulb}</div>
        <div className="zrv-hr-idea-print__details-body">
          <div className="zrv-hr-idea-print__panel-head">
            <span className="zrv-hr-idea-print__panel-icon">
              <FieldIcon name="bulb" />
            </span>
            <h2>Idea Details</h2>
          </div>
          <div className="zrv-hr-idea-print__details-grid">
            {details.map(([icon, label, value]) => (
              <div key={label} className="zrv-hr-idea-print__field">
                <FieldIcon name={icon} />
                <div>
                  <small>{label}</small>
                  <b>{value}</b>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="zrv-hr-idea-print__description">
        <div className="zrv-hr-idea-print__description-label">
          <FieldIcon name="doc" />
          <h2>Idea Description</h2>
        </div>
        <div className="zrv-hr-idea-print__description-body">
          <p>{idea || 'Not provided.'}</p>
        </div>
      </section>

      <section className="zrv-hr-idea-print__impact">
        <div className="zrv-hr-idea-print__panel-head">
          <span className="zrv-hr-idea-print__panel-icon">
            <FieldIcon name="chart" />
          </span>
          <h2>Impact</h2>
        </div>
        <div className="zrv-hr-idea-print__impact-grid">
          {impact.map(([label, value]) => (
            <div key={label} className="zrv-hr-idea-print__impact-field">
              <small>{label}</small>
              <b>{value}</b>
            </div>
          ))}
        </div>
      </section>

      <section className="zrv-hr-idea-print__approval">
        <div className="zrv-hr-idea-print__panel-head">
          <span className="zrv-hr-idea-print__panel-icon">
            <FieldIcon name="award" />
          </span>
          <h2>Approval</h2>
        </div>
        <div className="zrv-hr-idea-print__approval-row">
          <div className="zrv-hr-idea-print__approval-step">
            <span className="zrv-hr-idea-print__approval-chip">
              <FieldIcon name="user" /> Requested by
            </span>
            <b>{employeeName}</b>
            <small>Employee</small>
          </div>
          <span className="zrv-hr-idea-print__arrow" aria-hidden="true">
            »
          </span>
          <div className="zrv-hr-idea-print__approval-step">
            <span className="zrv-hr-idea-print__approval-chip">
              <FieldIcon name="status" /> Status
            </span>
            <b>{status}</b>
            <small>Current request status</small>
          </div>
        </div>
      </section>

      <footer className="zrv-hr-idea-print__footer">
        <svg
          className="zrv-hr-idea-print__footer-wave"
          viewBox="0 0 600 60"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 40 C120 10 220 55 340 30 C440 10 520 40 600 20 L600 60 L0 60 Z"
            fill="#154B3B"
          />
          <path
            d="M0 46 C130 20 230 58 350 36 C450 18 530 44 600 28"
            fill="none"
            stroke="#C9A227"
            strokeWidth="2"
          />
          <path
            d="M0 52 C140 30 240 62 360 44 C460 28 540 50 600 38"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.2"
            opacity="0.6"
          />
        </svg>
        <span className="zrv-hr-idea-print__footer-text">ZAMIL DIGITALIZATION</span>
        <span className="zrv-hr-idea-print__footer-text">HUMAN RESOURCES</span>
        <span className="zrv-hr-idea-print__page-no" aria-hidden="true" />
      </footer>
    </article>
  )
}
