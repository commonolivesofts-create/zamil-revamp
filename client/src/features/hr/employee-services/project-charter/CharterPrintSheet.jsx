// Project Charter print sheet — premium compact redesign.
//
// Print-only document rendered through a portal when the user prints, so the
// application screen is never the print target. Every value comes from the
// form/record the editor already holds (no new fields, no new calculations):
// the idea number, project name and business unit come from the selected
// approved idea; project manager, dates, prepared by and the actual status
// come from the record/form; process impacted, purpose and expected
// deliverables are the entered texts (plain text, line breaks preserved);
// team/customer fields show only when filled; and the progress counts use
// the existing scheduleProgress() started/completed values against the
// dynamic milestone total. The timeline shows the entered expected dates
// only — it never derives progress from them and never hardcodes values.
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { scheduleProgress } from './charterModel.js'

const clean = (value) =>
  value == null || String(value).trim() === '' ? '' : String(value).trim()
const EMERALD = '#28634F'

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
}
const icon = (cls, children) => (
  <svg {...iconProps} className={cls}>
    {children}
  </svg>
)
const PEOPLE_ICON = icon(
  'zrv-hr-pc-print__org-icon',
  <>
    <circle cx="9" cy="8" r="3.2" stroke={EMERALD} strokeWidth="1.8" />
    <path
      d="M3.5 20c1-3.6 3-5.2 5.5-5.2s4.5 1.6 5.5 5.2M16 5.5a3.2 3.2 0 0 1 0 5.8M17.5 14.9c1.7.7 2.7 2.3 3.2 5.1"
      stroke={EMERALD}
      strokeWidth="1.8"
    />
  </>,
)
const USER_ICON = icon(
  'zrv-hr-pc-print__mini-icon',
  <>
    <circle cx="12" cy="8" r="3.6" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M5 19.5c1.2-3.6 3.9-5.3 7-5.3s5.8 1.7 7 5.3" stroke={EMERALD} strokeWidth="1.8" />
  </>,
)
const CAL_ICON = icon(
  'zrv-hr-pc-print__mini-icon',
  <>
    <rect x="3.5" y="5" width="17" height="16" rx="2.5" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M3.5 10h17M8 2.8V7M16 2.8V7" stroke={EMERALD} strokeWidth="1.8" />
  </>,
)
const PEN_ICON = icon(
  'zrv-hr-pc-print__mini-icon',
  <path
    d="M5 19l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L9 18zM14.5 6.5l3 3M4 21h16"
    stroke={EMERALD}
    strokeWidth="1.8"
  />,
)
const FLAG_ICON = icon(
  'zrv-hr-pc-print__mini-icon',
  <>
    <path d="M6 21V4" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M6 4h11l-2.5 4L17 12H6" fill="#E7F1EB" stroke={EMERALD} strokeWidth="1.8" />
  </>,
)
const BULB_ICON = icon(
  'zrv-hr-pc-print__ribbon-icon',
  <>
    <path
      d="M9 18h6M10 21h4M12 3a6 6 0 0 1 4 10.2c-.7.7-1 1.4-1 2.3H9c0-.9-.3-1.6-1-2.3A6 6 0 0 1 12 3z"
      stroke="#FFFFFF"
      strokeWidth="1.8"
    />
    <path d="M12 7v4M10.2 9.2h3.6" stroke="#C9A227" strokeWidth="1.8" />
  </>,
)
const GRID_ICON = icon(
  'zrv-hr-pc-print__ribbon-icon',
  <>
    <rect x="4" y="4" width="7" height="7" rx="1.5" stroke="#FFFFFF" strokeWidth="1.8" />
    <rect x="13" y="4" width="7" height="7" rx="1.5" stroke="#FFFFFF" strokeWidth="1.8" />
    <rect x="4" y="13" width="7" height="7" rx="1.5" stroke="#FFFFFF" strokeWidth="1.8" />
    <rect x="13" y="13" width="7" height="7" rx="1.5" stroke="#FFFFFF" strokeWidth="1.8" />
  </>,
)
const BUILDING_ICON = icon(
  'zrv-hr-pc-print__ribbon-icon',
  <>
    <path d="M5 21V5l7-2v18M12 21V9l7 3v9M3 21h18" stroke="#FFFFFF" strokeWidth="1.8" />
    <path d="M8 8h1M8 12h1M8 16h1M15 14h1M15 18h1" stroke="#FFFFFF" strokeWidth="1.8" />
  </>,
)
const GEAR_ICON = icon(
  'zrv-hr-pc-print__head-icon',
  <>
    <circle cx="12" cy="12" r="3.2" stroke={EMERALD} strokeWidth="1.8" />
    <path
      d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"
      stroke={EMERALD}
      strokeWidth="1.8"
    />
  </>,
)
const LAYERS_ICON = icon(
  'zrv-hr-pc-print__head-icon',
  <>
    <path d="M12 3l9 5-9 5-9-5z" fill="#E7F1EB" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M3 13l9 5 9-5M3 17.5l9 5 9-5" stroke={EMERALD} strokeWidth="1.8" />
  </>,
)
const TARGET_ICON = icon(
  'zrv-hr-pc-print__head-icon',
  <>
    <circle cx="12" cy="12" r="8.5" stroke={EMERALD} strokeWidth="1.8" />
    <circle cx="12" cy="12" r="4.8" stroke={EMERALD} strokeWidth="1.8" />
    <circle cx="12" cy="12" r="1.6" fill="#C9A227" />
  </>,
)
const FOLDER_ICON = icon(
  'zrv-hr-pc-print__head-icon',
  <path
    d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4l2 2.5h8a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 19.5H5a1.5 1.5 0 0 1-1.5-1.5z"
    stroke={EMERALD}
    strokeWidth="1.7"
  />,
)
const CHART_ICON = icon(
  'zrv-hr-pc-print__head-icon',
  <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" stroke={EMERALD} strokeWidth="1.8" />,
)
const PLAY_ICON = icon(
  'zrv-hr-pc-print__mini-icon',
  <path d="M7 4.5l13 7.5-13 7.5z" fill="#E7F1EB" stroke={EMERALD} strokeWidth="1.8" />,
)
const CHECK_ICON = icon(
  'zrv-hr-pc-print__mini-icon',
  <path d="M5 12.5l4.5 4.5L19 7.5" stroke={EMERALD} strokeWidth="2.1" />,
)
const TEAM_ICON = icon(
  'zrv-hr-pc-print__head-icon',
  <>
    <circle cx="10" cy="9" r="3" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M4.5 19c.8-3 2.8-4.5 5.5-4.5s4.7 1.5 5.5 4.5M15.5 6.5a3 3 0 0 1 0 5.4M17 14.9c1.4.7 2.3 2 2.7 4.1" stroke={EMERALD} strokeWidth="1.8" />
  </>,
)
const CHEVRONS = (
  <span className="zrv-hr-pc-print__chev" aria-hidden="true">
    <svg viewBox="0 0 24 24" className="zrv-hr-pc-print__chev-icon" aria-hidden="true">
      <path d="M5 4.5l7 7.5-7 7.5M12 4.5l7 7.5-7 7.5" fill="none" stroke="#C9A227" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </span>
)

// Small secondary artwork beside the title. Kept short so text stays primary.
const ILLUSTRATION = (
  <svg viewBox="0 0 160 72" className="zrv-hr-pc-print__illustration" aria-hidden="true">
    <path d="M4 14C50 2 110 4 156 16" fill="none" stroke="#C9A227" strokeWidth="1.8" strokeDasharray="1 6" strokeLinecap="round" />
    <path d="M2 58C50 70 110 68 158 54" fill="none" stroke="#A8BFB2" strokeWidth="1.8" />
    <g>
      <rect x="58" y="10" width="44" height="52" rx="5" fill="#FFFFFF" stroke={EMERALD} strokeWidth="2.2" />
      <rect x="72" y="4" width="16" height="10" rx="3" fill="#154B3B" />
      <path d="M66 26h28M66 36h28M66 46h18" stroke="#A8BFB2" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M68 26l2.4 2.4L74 24M68 36l2.4 2.4L74 34M68 46l2.4 2.4L74 44" fill="none" stroke={EMERALD} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </g>
    <g>
      <rect x="12" y="42" width="7" height="16" rx="1.5" fill={EMERALD} opacity="0.7" />
      <rect x="22" y="34" width="7" height="24" rx="1.5" fill={EMERALD} />
      <rect x="32" y="26" width="7" height="32" rx="1.5" fill="#154B3B" />
      <path d="M8 36l16-10 14-10" fill="none" stroke="#C9A227" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M30 14h9v9" fill="none" stroke="#C9A227" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </g>
    <g>
      <circle cx="124" cy="24" r="13" fill="none" stroke={EMERALD} strokeWidth="2.2" />
      <circle cx="124" cy="24" r="7" fill="none" stroke="#A8BFB2" strokeWidth="1.8" />
      <circle cx="124" cy="24" r="2.8" fill="#C9A227" />
      <path d="M134 16l8-6M142 10l-1.4 5M142 10l-5 1.4" fill="none" stroke="#154B3B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  </svg>
)

const Row = ({ iconNode, label, value, empty = '—' }) => (
  <div className="zrv-hr-pc-print__row">
    {iconNode}
    <div>
      <small>{label}</small>
      <b className={clean(value) ? undefined : 'zrv-hr-pc-print__empty'} dir="auto">
        {clean(value) || empty}
      </b>
    </div>
  </div>
)

const ContentBlock = ({ number, iconNode, title, children }) => (
  <section className="zrv-hr-pc-print__block">
    <header className="zrv-hr-pc-print__panel-head">
      <span className="zrv-hr-pc-print__secnum" aria-hidden="true">
        {number}
      </span>
      {iconNode}
      <h3>{title}</h3>
    </header>
    <div className="zrv-hr-pc-print__block-body">
      <p className={clean(children) ? undefined : 'zrv-hr-pc-print__empty'} dir="auto">
        {clean(children) || '—'}
      </p>
    </div>
  </section>
)

/**
 * Props are the resolved values the editor already holds: form
 * ({ ideaId, idea {ideaNum,title,businessUnit}, projectManager,
 * expectedStartDate, expectedEndDate, processImpacted, purpose,
 * expectedDeliverables, milestones, projectTeam, supportResources,
 * specialNeeds, processOwner, keyStakeholders, finalCustomer, preparedBy }),
 * record ({ status, creationDate } or null when unsaved) and progress
 * ({ started, completed, total } from scheduleProgress — recomputed from the
 * milestones when omitted).
 */
export default function CharterPrintSheet({ form, record = null, progress = null, charterDate = '' }) {
  const idea = form?.idea ?? null
  const ideaNum = clean(idea?.ideaNum)
  const projectName = clean(idea?.title)
  const businessUnit = clean(idea?.businessUnit)
  const counts = progress ?? scheduleProgress(form?.milestones ?? {})
  const statusText = record?.status ? clean(record.status) : 'Not saved yet'
  const dateText = charterDate ? enDate(charterDate) : '—'
  const startText = form?.expectedStartDate ? enDate(form.expectedStartDate) : '—'
  const endText = form?.expectedEndDate ? enDate(form.expectedEndDate) : '—'
  const hasTimeline = Boolean(form?.expectedStartDate || form?.expectedEndDate)

  // Fixed six-field grid (Section 5). Empty fields stay blank in place so the
  // columns never shift; the section is hidden only when all six are empty.
  const teamCells = [
    ['Project Team', clean(form?.projectTeam)],
    ['Support Resources', clean(form?.supportResources)],
    ['Special Needs', clean(form?.specialNeeds)],
    ['Process Owner', clean(form?.processOwner)],
    ['Key Stakeholders', clean(form?.keyStakeholders)],
    ['Final Customer', clean(form?.finalCustomer)],
  ]
  const hasTeam = teamCells.some(([, value]) => value)

  return (
    <article className="zrv-hr-pc-print" dir="ltr" aria-hidden="true">
      <header>
        <div className="zrv-hr-pc-print__brandrow">
          <div className="zrv-hr-pc-print__brand">
            <img className="zrv-hr-pc-print__brand-img" src="/zamil-logo.png" width="398" height="157" alt="Zamil Plastics" />
            <span className="zrv-hr-pc-print__brand-sub">INFORMATION TECHNOLOGY</span>
          </div>
          <div className="zrv-hr-pc-print__org">
            {PEOPLE_ICON}
            <span>
              <span className="zrv-hr-pc-print__org-main">HUMAN RESOURCES</span>
              <span className="zrv-hr-pc-print__org-sub">EMPLOYEE SERVICES</span>
            </span>
          </div>
        </div>
        <div className="zrv-hr-pc-print__titleblock">
          <div className="zrv-hr-pc-print__title">
            <span className="zrv-hr-pc-print__ribbon" aria-hidden="true">
              PROJECT
            </span>
            <h1>CHARTER</h1>
            <div className="zrv-hr-pc-print__descrow">
              <span className="zrv-hr-pc-print__goldbar" aria-hidden="true" />
              <p className="zrv-hr-pc-print__subtitle">
                Formally authorizes the project and defines its objectives, scope and key stakeholders.
              </p>
            </div>
          </div>
          {ILLUSTRATION}
        </div>
      </header>

      <section className="zrv-hr-pc-print__ribbonbar" aria-label="Project identification">
        <div className="zrv-hr-pc-print__ribbon-cell">
          {BULB_ICON}
          <div>
            <small>Idea Number</small>
            <b>{ideaNum || '—'}</b>
          </div>
        </div>
        <span className="zrv-hr-pc-print__ribbon-div" aria-hidden="true" />
        <div className="zrv-hr-pc-print__ribbon-cell zrv-hr-pc-print__ribbon-cell--name">
          {GRID_ICON}
          <div>
            <small>Project Name</small>
            <b>{projectName || '—'}</b>
          </div>
        </div>
        <span className="zrv-hr-pc-print__ribbon-div" aria-hidden="true" />
        <div className="zrv-hr-pc-print__ribbon-cell">
          {BUILDING_ICON}
          <div>
            <small>Business Unit</small>
            <b>{businessUnit || '—'}</b>
          </div>
        </div>
      </section>

      <section className="zrv-hr-pc-print__overview">
        <div>
          <header className="zrv-hr-pc-print__panel-head">
            <span className="zrv-hr-pc-print__secnum" aria-hidden="true">
              1
            </span>
            {FOLDER_ICON}
            <h3>Project Overview</h3>
          </header>
          <div className="zrv-hr-pc-print__rows">
            <Row iconNode={USER_ICON} label="Project Manager" value={form?.projectManager} />
            <Row iconNode={PEN_ICON} label="Prepared By" value={form?.preparedBy} />
            <Row iconNode={CAL_ICON} label="Date" value={dateText === '—' ? '' : dateText} />
            <div className="zrv-hr-pc-print__row">
              {FLAG_ICON}
              <div>
                <small>Status</small>
                <span
                  className={`zrv-hr-pc-print__status-pill${record ? '' : ' zrv-hr-pc-print__status-pill--muted'}`}
                >
                  {statusText}
                </span>
              </div>
            </div>
          </div>
        </div>
        <div className="zrv-hr-pc-print__timeline-panel">
          <header className="zrv-hr-pc-print__panel-head">
            <span className="zrv-hr-pc-print__secnum" aria-hidden="true">
              2
            </span>
            {CAL_ICON}
            <h3>Project Timeline</h3>
          </header>
          <div className="zrv-hr-pc-print__timeline-body">
            <div className="zrv-hr-pc-print__tl-cell">
              <small>Expected Start</small>
              <b className={form?.expectedStartDate ? undefined : 'zrv-hr-pc-print__empty'}>
                {startText}
              </b>
            </div>
            {CHEVRONS}
            <div className="zrv-hr-pc-print__tl-cell zrv-hr-pc-print__tl-cell--end">
              <small>Expected Completion</small>
              <b className={form?.expectedEndDate ? undefined : 'zrv-hr-pc-print__empty'}>
                {endText}
              </b>
            </div>
          </div>
          <div className="zrv-hr-pc-print__tl-track" aria-hidden="true">
            <span className="zrv-hr-pc-print__tl-line" />
            <span className="zrv-hr-pc-print__tl-dot zrv-hr-pc-print__tl-dot--start" />
            <span className="zrv-hr-pc-print__tl-dot zrv-hr-pc-print__tl-dot--end" />
            <span className="zrv-hr-pc-print__tl-arrow" />
          </div>
          {!hasTimeline && (
            <p className="zrv-hr-pc-print__tl-note">
              Dates not set yet — this is a planning timeline only.
            </p>
          )}
        </div>
      </section>

      <ContentBlock number="3" iconNode={GEAR_ICON} title="Process Impacted">
        {clean(form?.processImpacted)}
      </ContentBlock>
      <ContentBlock number="4" iconNode={LAYERS_ICON} title="Expected Deliverables">
        {clean(form?.expectedDeliverables)}
      </ContentBlock>
      <ContentBlock number="5" iconNode={TARGET_ICON} title="Purpose">
        {clean(form?.purpose)}
      </ContentBlock>

      {hasTeam && (
        <section className="zrv-hr-pc-print__team">
          <header className="zrv-hr-pc-print__panel-head">
            <span className="zrv-hr-pc-print__secnum" aria-hidden="true">
              6
            </span>
            {TEAM_ICON}
            <h3>Team &amp; Customers</h3>
          </header>
          <div className="zrv-hr-pc-print__team-grid">
            {teamCells.map(([label, value]) => (
              <div key={label} className="zrv-hr-pc-print__team-cell" dir="auto">
                <small>{label}</small>
                <b className={value ? undefined : 'zrv-hr-pc-print__empty'}>{value || '—'}</b>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="zrv-hr-pc-print__progress">
        <header className="zrv-hr-pc-print__panel-head">
          <span className="zrv-hr-pc-print__secnum" aria-hidden="true">
            7
          </span>
          {CHART_ICON}
          <h3>Project Progress</h3>
        </header>
        <div className="zrv-hr-pc-print__progress-grid">
          <div className="zrv-hr-pc-print__progress-cell">
            {PLAY_ICON}
            <div>
              <small>Stages Started</small>
              <b>
                Started {counts.started}/{counts.total}
              </b>
            </div>
          </div>
          <span className="zrv-hr-pc-print__progress-div" aria-hidden="true" />
          <div className="zrv-hr-pc-print__progress-cell">
            {CHECK_ICON}
            <div>
              <small>Stages Completed</small>
              <b>
                Complete {counts.completed}/{counts.total}
              </b>
            </div>
          </div>
          <span className="zrv-hr-pc-print__progress-div" aria-hidden="true" />
          <div className="zrv-hr-pc-print__progress-cell">
            {FLAG_ICON}
            <div>
              <small>Current Status</small>
              <b>{statusText}</b>
            </div>
          </div>
          <span className="zrv-hr-pc-print__progress-div" aria-hidden="true" />
          <div className="zrv-hr-pc-print__progress-cell">
            {PEN_ICON}
            <div>
              <small>Prepared By</small>
              <b className={clean(form?.preparedBy) ? undefined : 'zrv-hr-pc-print__empty'}>
                {clean(form?.preparedBy) || '—'}
              </b>
            </div>
          </div>
        </div>
      </section>

      <footer className="zrv-hr-pc-print__footer">
        <span>ZAMIL DIGITALIZATION / INFORMATION TECHNOLOGY</span>
        <span className="zrv-hr-pc-print__footer-doc">
          Project Charter{ideaNum ? ` | ${ideaNum}` : ''}
        </span>
      </footer>
    </article>
  )
}
