// Small display pieces shared by the Training Hub skills pages (My skills, Team, Job Skills
// Matrix, Reports). Built on the Security Administration UI; styles in styles/training-hub.css
// (section "Skills pages", prefix th-sk-).
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { REQUIREMENT_LABEL } from '../../thFormat.js'

/** Category colour dot (colorIndex 1–8, mapped to theme colours). */
export function CatDot({ colorIndex = 1 }) {
  const n = ((Number(colorIndex) || 1) - 1) % 8
  return <i className={`th-sk-cat-dot th-sk-cat--${n + 1}`} aria-hidden="true" />
}

/** R / O / U requirement chip, optionally with the target level and a critical star. */
export function ReqChip({ requirement, level, critical = false }) {
  if (!requirement) return <span className="th-sk-req th-sk-req--none">—</span>
  const label = `${REQUIREMENT_LABEL[requirement] ?? requirement}${level ? `, level ${level}` : ''}${critical ? ', critical' : ''}`
  return (
    <span className={`th-sk-req th-sk-req--${requirement.toLowerCase()}`} title={label}>
      <span aria-hidden="true">
        {requirement}
        {level && requirement !== 'U' ? level : ''}
        {critical ? '★' : ''}
      </span>
      <span className="sr-only">{label}</span>
    </span>
  )
}

/** 0–100 horizontal meter. */
export function Meter({ value = 0, label }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0))
  return (
    <span
      className={`th-sk-meter ${v < 60 ? 'th-sk-meter--low' : ''}`.trim()}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={v}
      aria-label={label}
    >
      <i style={{ width: `${v}%` }} />
    </span>
  )
}

/** Search box with an icon (controlled). */
export function SearchInput({ value, onChange, placeholder, label, id }) {
  return (
    <span className="th-sk-search">
      <OrvexaIcon name="search" className="size-4" />
      <input
        id={id}
        type="search"
        className="ux-input"
        value={value}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </span>
  )
}

/** Plain stat tile in the hub's KPI grid. */
export function Kpi({ label, value, sub, tone }) {
  return (
    <div className={`th-kpi ${tone ? `th-sk-kpi--${tone}` : ''}`.trim()}>
      <span className="th-kpi__label">{label}</span>
      <span className="th-kpi__value">{value}</span>
      {sub && <small className="th-sk-kpi__sub">{sub}</small>}
    </div>
  )
}

/** Empty state line inside a panel. */
export function Empty({ title, children }) {
  return (
    <div className="zrv-admin-state th-sk-empty" role="status">
      <b>{title}</b>
      {children && <p>{children}</p>}
    </div>
  )
}
