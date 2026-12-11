// Project Charter print sheet — approved design.
//
// Print-only document rendered through a portal when the user prints, so the
// application screen is never the print target. Every value comes from the
// form/record the editor already holds (no new fields, no new calculations):
// the idea number, project name and business unit come from the selected
// approved idea; project manager, charter date, prepared by and the actual
// status come from the record; expected start/completion are the entered
// planning dates (the timeline is a planning visual only — no progress is
// derived from them); process impacted, purpose and expected deliverables
// are the entered texts; and the progress counts use the existing
// scheduleProgress() started/completed values against the dynamic milestone
// total. The reference's illustrative benefits (faster turnaround, higher
// efficiency, ...) are not stored by the application, so that panel shows
// the real tracking values instead. Decorative checkmarks are artwork only
// and never imply stage completion.
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { scheduleProgress } from './charterModel.js'

const clean = (value) => (value == null || String(value).trim() === '' ? '' : String(value).trim())
const FOREST = '#154B3B'
const EMERALD = '#28634F'
const SAGE = '#A8BFB2'
const GOLD = '#C9A227'
const SOFT = '#E7F1EB'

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
    <path d="M6 4h11l-2.5 4L17 12H6" fill={SOFT} stroke={EMERALD} strokeWidth="1.8" />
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
    <path d="M12 7v4M10.2 9.2h3.6" stroke={GOLD} strokeWidth="1.8" />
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
  'zrv-hr-pc-print__block-icon',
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
  'zrv-hr-pc-print__block-icon',
  <>
    <path d="M12 3l9 5-9 5-9-5z" fill={SOFT} stroke={EMERALD} strokeWidth="1.8" />
    <path d="M3 13l9 5 9-5M3 17.5l9 5 9-5" stroke={EMERALD} strokeWidth="1.8" />
  </>,
)
const TARGET_ICON = icon(
  'zrv-hr-pc-print__block-icon',
  <>
    <circle cx="12" cy="12" r="8.5" stroke={EMERALD} strokeWidth="1.8" />
    <circle cx="12" cy="12" r="4.8" stroke={EMERALD} strokeWidth="1.8" />
    <circle cx="12" cy="12" r="1.6" fill={GOLD} />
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
  <>
    <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" stroke={EMERALD} strokeWidth="1.8" />
  </>,
)
const PLAY_ICON = icon(
  'zrv-hr-pc-print__mini-icon',
  <path d="M7 4.5l13 7.5-13 7.5z" fill={SOFT} stroke={EMERALD} strokeWidth="1.8" />,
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
      <path d="M5 4.5l7 7.5-7 7.5M12 4.5l7 7.5-7 7.5" fill="none" stroke={GOLD} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </span>
)

const ILLUSTRATION = (
  <svg viewBox="0 0 320 128" className="zrv-hr-pc-print__illustration" aria-hidden="true">
    {/* flowing decorative curves */}
    <path d="M6 30C90 4 220 8 312 34" fill="none" stroke={GOLD} strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" />
    <path d="M4 92C100 120 220 118 314 84" fill="none" stroke={SAGE} strokeWidth="2" />
    <path d="M30 110C120 126 230 120 300 100" fill="none" stroke={EMERALD} strokeWidth="1.6" opacity="0.55" />
    {/* faint office skyline */}
    <g fill={SOFT} stroke={SAGE} strokeWidth="1.4" opacity="0.9">
      <rect x="14" y="52" width="26" height="34" rx="2" />
      <rect x="44" y="60" width="20" height="26" rx="2" />
      <rect x="268" y="56" width="24" height="30" rx="2" />
    </g>
    <path d="M20 62h3M28 62h3M20 70h3M28 70h3M20 78h3M28 78h3M50 68h3M56 68h3M274 64h3M282 64h3M274 72h3M282 72h3" stroke={SAGE} strokeWidth="1.6" strokeLinecap="round" />
    {/* charter clipboard with planning checklist (decorative ticks) */}
    <g>
      <rect x="118" y="16" width="88" height="104" rx="9" fill="#FFFFFF" stroke={EMERALD} strokeWidth="2.6" />
      <rect x="146" y="7" width="32" height="17" rx="6" fill={FOREST} />
      <circle cx="162" cy="15.5" r="3" fill={GOLD} />
      <text x="162" y="42" textAnchor="middle" fontSize="10" fontWeight="700" fill={FOREST} letterSpacing="0.5">PROJECT</text>
      <text x="162" y="55" textAnchor="middle" fontSize="10" fontWeight="700" fill={EMERALD} letterSpacing="0.5">CHARTER</text>
      <path d="M132 68h64M132 82h64M132 96h44" stroke={SAGE} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M136 68l3 3 5-6M136 82l3 3 5-6M136 96l3 3 5-6" fill="none" stroke={EMERALD} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M128 68h4M128 82h4M128 96h4" stroke={GOLD} strokeWidth="2.4" strokeLinecap="round" />
    </g>
    {/* growth chart with gold arrow */}
    <g>
      <path d="M34 104V70M44 104V78M54 104V86M64 104V94" stroke={SAGE} strokeWidth="2" strokeLinecap="round" />
      <rect x="30" y="78" width="9" height="26" rx="2" fill={EMERALD} opacity="0.75" />
      <rect x="42" y="86" width="9" height="18" rx="2" fill={EMERALD} opacity="0.75" />
      <rect x="54" y="66" width="9" height="38" rx="2" fill={EMERALD} />
      <rect x="66" y="56" width="9" height="48" rx="2" fill={FOREST} />
      <path d="M28 66L58 46L80 34" fill="none" stroke={GOLD} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M68 32h13v13" fill="none" stroke={GOLD} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </g>
    {/* target with directional arrow */}
    <g>
      <circle cx="256" cy="44" r="20" fill="none" stroke={EMERALD} strokeWidth="2.6" />
      <circle cx="256" cy="44" r="12" fill="none" stroke={SAGE} strokeWidth="2" />
      <circle cx="256" cy="44" r="4.5" fill={GOLD} />
      <path d="M276 24l14-10M290 14l-2 8M290 14l-8 2" fill="none" stroke={FOREST} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </g>
    {/* hourglass */}
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M226 78h28M226 106h28" stroke={FOREST} strokeWidth="3" />
      <path d="M230 78c0 10 8 12 10 14 2-2 10-4 10-14M230 106c0-10 8-12 10-14 2 2 10 4 10 14" fill={SOFT} stroke={EMERALD} strokeWidth="2.4" />
      <path d="M236 100h8l-4-4z" fill={GOLD} stroke="none" />
      <path d="M234 84h12l-6 5z" fill={GOLD} stroke="none" opacity="0.75" />
    </g>
    <path d="M208 40l3 3 5-6" fill="none" stroke={EMERALD} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="104" cy="34" r="2.4" fill={GOLD} />
    <circle cx="222" cy="58" r="2.4" fill={EMERALD} />
  </svg>
)

const SERVER_ART = (
  <svg viewBox="0 0 120 64" className="zrv-hr-pc-print__block-art" aria-hidden="true">
    <rect x="8" y="8" width="58" height="16" rx="3" fill={SOFT} stroke={EMERALD} strokeWidth="1.8" />
    <rect x="8" y="28" width="58" height="16" rx="3" fill="#FFFFFF" stroke={EMERALD} strokeWidth="1.8" />
    <circle cx="16" cy="16" r="2.4" fill={GOLD} />
    <circle cx="16" cy="36" r="2.4" fill={EMERALD} />
    <path d="M24 16h34M24 36h22" stroke={SAGE} strokeWidth="2" strokeLinecap="round" />
    <path d="M82 52V36M94 52V28M106 52V22" stroke={SAGE} strokeWidth="2" strokeLinecap="round" />
    <rect x="78" y="42" width="8" height="10" rx="1.5" fill={EMERALD} opacity="0.7" />
    <rect x="90" y="34" width="8" height="18" rx="1.5" fill={EMERALD} opacity="0.85" />
    <rect x="102" y="26" width="8" height="26" rx="1.5" fill={FOREST} />
    <path d="M76 38L98 30l14-8" fill="none" stroke={GOLD} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const FOOTER_WAVE = (
  <svg viewBox="0 0 600 44" preserveAspectRatio="none" className="zrv-hr-pc-print__footer-wave" aria-hidden="true">
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16v28H0z" fill={EMERALD} opacity="0.85" />
    <path d="M0 34C140 16 300 44 440 26S580 16 600 22v22H0z" fill={FOREST} />
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16" fill="none" stroke={GOLD} strokeWidth="1.6" />
    <path d="M0 12C160 0 320 20 600 4" fill="none" stroke={SAGE} strokeWidth="1.2" opacity="0.7" />
  </svg>
)

const Row = ({ iconNode, label, value, empty = '—' }) => (
  <div className="zrv-hr-pc-print__row">
    {iconNode}
    <div>
      <small>{label}</small>
      <b className={clean(value) ? undefined : 'zrv-hr-pc-print__empty'}>{clean(value) || empty}</b>
    </div>
  </div>
)

const ContentBlock = ({ iconNode, title, children, art }) => (
  <section>
    <header className="zrv-hr-pc-print__panel-head">
      {iconNode}
      <h3>{title}</h3>
    </header>
    <div className="zrv-hr-pc-print__block-body">
      <p className={clean(children) ? undefined : 'zrv-hr-pc-print__empty'} dir="auto">
        {clean(children) || '—'}
      </p>
      {art}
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

  const teamRows = [
    ['Project team', clean(form?.projectTeam)],
    ['Support resources', clean(form?.supportResources)],
    ['Special needs', clean(form?.specialNeeds)],
    ['Process owner', clean(form?.processOwner)],
    ['Key stakeholders', clean(form?.keyStakeholders)],
    ['Final customer', clean(form?.finalCustomer)],
  ].filter(([, value]) => value)

  return (
    <article className="zrv-hr-pc-print" dir="ltr" aria-hidden="true">
      <header>
        <div className="zrv-hr-pc-print__brandrow">
          <div className="zrv-hr-pc-print__brand">
            <span className="zrv-hr-pc-print__brand-main">ZAMIL PLASTIC</span>
            <span className="zrv-hr-pc-print__brand-sub">DIGITALIZATION</span>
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
                Official document to initiate, plan and track an approved idea for implementation.
              </p>
            </div>
          </div>
          {ILLUSTRATION}
        </div>
      </header>

      <section className="zrv-hr-pc-print__ribbonbar">
        <div className="zrv-hr-pc-print__ribbon-cell">
          {BULB_ICON}
          <div>
            <small>Idea No.</small>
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
            {FOLDER_ICON}
            <h3>Project Overview</h3>
          </header>
          <div className="zrv-hr-pc-print__rows">
            <Row iconNode={USER_ICON} label="Project Manager" value={form?.projectManager} />
            <Row iconNode={CAL_ICON} label="Date" value={dateText === '—' ? '' : dateText} />
            <Row iconNode={PEN_ICON} label="Prepared By" value={form?.preparedBy} />
            <div className="zrv-hr-pc-print__row">
              {FLAG_ICON}
              <div>
                <small>Status</small>
                <span className={`zrv-hr-pc-print__status-pill${record ? '' : ' zrv-hr-pc-print__status-pill--muted'}`}>
                  {statusText}
                </span>
              </div>
            </div>
          </div>
        </div>
        <div>
          <header className="zrv-hr-pc-print__panel-head">
            {CAL_ICON}
            <h3>Project Timeline</h3>
          </header>
          <div className="zrv-hr-pc-print__timeline-body">
            <div className="zrv-hr-pc-print__tl-cell">
              <small>Expected Start</small>
              <b className={form?.expectedStartDate ? undefined : 'zrv-hr-pc-print__empty'}>{startText}</b>
            </div>
            {CHEVRONS}
            <div className="zrv-hr-pc-print__tl-cell zrv-hr-pc-print__tl-cell--end">
              <small>Expected Completion</small>
              <b className={form?.expectedEndDate ? undefined : 'zrv-hr-pc-print__empty'}>{endText}</b>
            </div>
          </div>
          <div className="zrv-hr-pc-print__tl-track" aria-hidden="true">
            <span className="zrv-hr-pc-print__tl-line" />
            <span className="zrv-hr-pc-print__tl-dot zrv-hr-pc-print__tl-dot--start" />
            <span className="zrv-hr-pc-print__tl-dot zrv-hr-pc-print__tl-dot--end" />
            <span className="zrv-hr-pc-print__tl-arrow" />
          </div>
          {!hasTimeline && (
            <p className="zrv-hr-pc-print__tl-note">Dates not set yet — this is a planning timeline only.</p>
          )}
        </div>
      </section>

      <section>
        <ContentBlock iconNode={GEAR_ICON} title="Process Impacted" art={SERVER_ART}>
          {clean(form?.processImpacted)}
        </ContentBlock>
        <ContentBlock iconNode={LAYERS_ICON} title="Expected Deliverables">
          {clean(form?.expectedDeliverables)}
        </ContentBlock>
        <ContentBlock iconNode={TARGET_ICON} title="Purpose">
          {clean(form?.purpose)}
        </ContentBlock>
      </section>

      {teamRows.length > 0 && (
        <section className="zrv-hr-pc-print__team">
          <header className="zrv-hr-pc-print__panel-head zrv-hr-pc-print__panel-head--team">
            {TEAM_ICON}
            <h3>Team &amp; Customers</h3>
          </header>
          <div className="zrv-hr-pc-print__team-grid">
            {teamRows.map(([label, value]) => (
              <div key={label} className="zrv-hr-pc-print__team-cell" dir="auto">
                <small>{label}</small>
                <b>{value}</b>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="zrv-hr-pc-print__progress">
        <header className="zrv-hr-pc-print__panel-head">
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
        {FOOTER_WAVE}
        <div className="zrv-hr-pc-print__footer-row">
          <span>ZAMIL DIGITALIZATION / HUMAN RESOURCES</span>
        </div>
      </footer>
    </article>
  )
}
