// HR-styled building blocks of the Training Hub skills pages (My skills, Team skills, Job Skills
// Matrix). They reuse the HR module's classes (zrv-hr-*, zrv-ir-*, zrv-report-table) so the pages
// read as part of Human resources; th-hs-* (styles/training-hub.css, "HR restyle: skills") only
// adds layout glue and the skill specifics HR has no equivalent for.
import { useId } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { initials } from '@/features/hr/recruitment/shared/hrFormat.js'
import { ReportPager } from '@/features/hr/recruitment/shared/components/ReportPager.jsx'
import { LEVEL_LABEL } from '../../thFormat.js'
import '@/styles/hr-insight-report.css'
import '@/styles/report-table.css'

/** The body of a skills page: HR report spacing and the insight-card tokens. */
export function SkillsFrame({ children }) {
  return <div className="zrv-ir th-hs">{children}</div>
}

/**
 * HR toolbar: icon tools on the left (`tools`: { label, icon, onClick, disabled, hidden }),
 * primary actions (children) on the right.
 */
export function Toolbar({ label, tools = [], children }) {
  return (
    <div className="zrv-hr-toolbar" role="toolbar" aria-label={label}>
      <div className="zrv-hr-tools">
        {tools
          .filter((tool) => !tool.hidden)
          .map((tool) => (
            <button
              key={tool.label}
              type="button"
              onClick={tool.onClick}
              disabled={tool.disabled}
              title={tool.title ?? tool.label}
            >
              <OrvexaIcon name={tool.icon} size={17} />
              <span>{tool.label}</span>
            </button>
          ))}
      </div>
      {children && <div className="zrv-hr-toolbar__actions">{children}</div>}
    </div>
  )
}

/** A report card with a heading, an optional count, table tools and an "Updating…" note. */
export function TableCard({ title, count, description, tools, refreshing, className, children }) {
  const id = useId()
  return (
    <section
      className={`zrv-ir-card zrv-ir-stream${className ? ` ${className}` : ''}`}
      aria-labelledby={id}
    >
      <header className="zrv-ir-card__head">
        <h2 id={id} className="th-hs-card__head-title">
          {title}
          {count !== undefined && count !== null && <small>{count}</small>}
        </h2>
        {refreshing && (
          <span className="zrv-ir-updating" role="status">
            <OrvexaIcon name="refresh-cw" size={13} />
            Updating…
          </span>
        )}
        {tools && <div className="zrv-ir-tabletools">{tools}</div>}
      </header>
      {description && <p className="th-hs-card__desc">{description}</p>}
      {children}
    </section>
  )
}

/** HR report search box (controlled). */
export function Search({ label, value, onChange, placeholder, full = false }) {
  const id = useId()
  return (
    <label
      className={`zrv-ir-search th-hs-search${full ? ' th-hs-search--full' : ''}`}
      htmlFor={id}
    >
      <OrvexaIcon name="search" size={16} />
      <span className="zrv-hr-sr">{label}</span>
      <input
        id={id}
        type="search"
        maxLength={100}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

/** HR report filter select (controlled, string values); the label is for screen readers. */
export function FilterSelect({ label, value, onChange, children }) {
  const id = useId()
  return (
    <label className="zrv-ir-field th-hs-select" htmlFor={id}>
      <span className="zrv-hr-sr">{label}</span>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </label>
  )
}

/** Empty / no-match state inside a card, with an optional action. */
export function EmptyState({ icon = 'inbox', title, children, action }) {
  return (
    <div className="th-hs-empty" role="status">
      <span className="zrv-hr-bubble" aria-hidden="true">
        <OrvexaIcon name={icon} size={18} />
      </span>
      <div>
        <b>{title}</b>
        {children && <p>{children}</p>}
      </div>
      {action}
    </div>
  )
}

/** HR report pager for a client-side `paginate()` result; nothing for an empty list. */
export function Pager({ pagination, onPage, label }) {
  if (!pagination?.total) return null
  return (
    <ReportPager
      page={pagination.page}
      pages={pagination.totalPages}
      total={pagination.total}
      onPage={onPage}
      label={label}
    />
  )
}

/** HR status pill; tones ok | warn | bad | neutral | info. */
export function Pill({ tone = 'neutral', children }) {
  const cls = tone === 'neutral' || tone === 'info' ? `th-hs-pill--${tone}` : `zrv-hr-is-${tone}`
  return <span className={`zrv-hr-pill ${cls}`}>{children}</span>
}

const POSITION_PILL = Object.freeze({
  APPROVED: ['ok', 'Approved'],
  PENDING: ['warn', 'Pending HR'],
  RETURNED: ['bad', 'Returned'],
  DRAFT: ['neutral', 'Draft'],
})

/** A position profile's status as an HR pill. */
export function PositionPill({ status }) {
  const [tone, label] = POSITION_PILL[status] ?? ['neutral', status]
  return <Pill tone={tone}>{label}</Pill>
}

/** HR initials avatar (`small` for lists). */
export function Avatar({ name, small = false }) {
  return (
    <span className={`zrv-hr-combo__av${small ? ' th-hs-av--sm' : ''}`} aria-hidden="true">
      {initials(name)}
    </span>
  )
}

/** Readiness 0–100 as the HR progress bar with the value; low (< 60) turns red. */
export function ReadinessBar({ value, label }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0))
  return (
    <span className={`th-hs-bar${v < 60 ? ' th-hs-low' : ''}`}>
      <span
        className="zrv-hr-bar"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v}
        aria-label={label}
      >
        <i style={{ '--v': v / 100 }} />
      </span>
      <b>{v}%</b>
    </span>
  )
}

/**
 * The HR ticket strip for a person or a position: avatar (or icon), facts and a reference on the
 * right. `items`: [{ k, v, big }].
 */
export function Ticket({ label, name, icon, items, refLabel, refValue }) {
  return (
    <section className="zrv-hr-ticket th-hs-ticket" aria-label={label}>
      {icon ? (
        <span className="zrv-hr-bubble" aria-hidden="true">
          <OrvexaIcon name={icon} size={22} />
        </span>
      ) : (
        <span className="zrv-hr-avatar" aria-hidden="true">
          {initials(name)}
        </span>
      )}
      <dl className="zrv-hr-ticket__meta">
        {items.map((item) => (
          <div key={item.k}>
            <dt>{item.k}</dt>
            <dd className={item.big ? 'zrv-hr-is-big' : undefined}>{item.v || '—'}</dd>
          </div>
        ))}
      </dl>
      <span className="zrv-hr-ticket__perf" aria-hidden="true" />
      <div className="zrv-hr-ticket__no">
        <span>{refLabel}</span>
        {refValue || '—'}
      </div>
    </section>
  )
}

/**
 * A level picker on the HR rating pips (native radios: Tab enters, arrows move). `levels` is the
 * list of values (L0–L4 for ratings, L1–L4 for targets); `target` marks the position's target;
 * `fill` tints the levels below the chosen one.
 */
export function LevelPips({
  name,
  label,
  value,
  onChange,
  target,
  levels = [0, 1, 2, 3, 4],
  disabled = false,
  fill = true,
}) {
  return (
    <div
      className="zrv-hr-pips th-hs-pips"
      role="radiogroup"
      aria-label={label}
      data-val={fill ? levels.indexOf(value) : undefined}
    >
      {levels.map((level) => {
        const text = `L${level} ${LEVEL_LABEL[level] ?? ''}`.trim()
        const isTarget = level === target
        return (
          <label
            key={level}
            title={isTarget ? `${text} (target)` : text}
            className={isTarget ? 'th-hs-pip--target' : undefined}
          >
            <input
              type="radio"
              name={name}
              value={level}
              checked={level === value}
              disabled={disabled}
              aria-label={isTarget ? `${text}, the target` : text}
              onChange={() => onChange(level)}
            />
            <span aria-hidden="true">{level}</span>
          </label>
        )
      })}
    </div>
  )
}

/** Requirement picker R / O / U on the HR pips (no fill). */
export function RequirementPips({ name, label, value, onChange, disabled = false }) {
  const options = [
    ['R', 'Required'],
    ['O', 'Optional'],
    ['U', 'Not needed'],
  ]
  return (
    <div className="zrv-hr-pips th-hs-pips th-hs-pips--plain" role="radiogroup" aria-label={label}>
      {options.map(([code, text]) => (
        <label key={code} title={text}>
          <input
            type="radio"
            name={name}
            value={code}
            checked={value === code}
            disabled={disabled}
            aria-label={text}
            onChange={() => onChange(code)}
          />
          <span aria-hidden="true">{code}</span>
        </label>
      ))}
    </div>
  )
}

/** The L0–L4 scale legend, with the target marker explained. */
export function LevelScale({ showTarget = true }) {
  return (
    <p className="th-hs-scale" aria-label="Skill levels">
      {LEVEL_LABEL.map((text, level) => (
        <span key={text}>
          <b>L{level}</b> {text}
        </span>
      ))}
      {showTarget && (
        <span>
          <i aria-hidden="true" />
          Position target
        </span>
      )}
    </p>
  )
}
