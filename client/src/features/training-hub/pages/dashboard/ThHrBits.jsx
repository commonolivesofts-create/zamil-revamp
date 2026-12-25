import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Shimmer, Value } from '@/features/hr/talent-management/talent-dashboard/TalentWidgets.jsx'
import { REQUEST_STATUS_LABEL, REQUEST_STATUS_TONE } from '../../thFormat.js'
import '@/styles/HrDashboardSkeleton.css'

// Small Training Hub pieces in the Talent dashboard's visual language (td-* plus the th-hx-*
// section of training-hub.css): loading blocks, the action centre, status pills, date tiles.

const Block = ({ width, height, className = '' }) => (
  <span
    className={`zrv-hds-block ${className}`.trim()}
    style={{ width, height }}
    aria-hidden="true"
  />
)

/**
 * Placeholder bento cards while a page's data loads (the Talent dashboard's skeleton blocks).
 * @param {{ spans: string[], label: string }} props `spans`: td-span-* suffix per card.
 */
export function BentoSkeleton({ spans, label }) {
  return (
    <div className="td-bento zrv-hds" role="status" aria-busy="true" aria-label={label}>
      {spans.map((span, index) => (
        <section key={index} className={`td-card td-span-${span} th-hx-skel`}>
          <span className="th-hx-skel__head">
            <Block width="42px" height="42px" />
            <span className="zrv-hds-copy">
              <Block width="150px" height="15px" />
              <Block width="210px" height="11px" />
            </span>
          </span>
          <Block width="110px" height="38px" />
          <Block width="100%" height="10px" className="zrv-hds-pill" />
          <span className="th-hx-skel__rows">
            {[88, 72, 80].map((width) => (
              <Block key={width} width={`${width}%`} height="12px" />
            ))}
          </span>
        </section>
      ))}
    </div>
  )
}

// Request status → td-pill tone (good | watch | act); neutral statuses get the quiet pill.
const PILL = Object.freeze({ good: 'good', warn: 'watch', bad: 'act', neutral: 'idle' })

/** A request's status as a td pill. */
export function StatusPill({ status }) {
  const tone = PILL[REQUEST_STATUS_TONE[status]] ?? 'idle'
  return (
    <span className={`td-pill ${tone === 'idle' ? 'th-hx-pill--idle' : `td-pill--${tone}`}`}>
      {REQUEST_STATUS_LABEL[status] ?? status}
    </span>
  )
}

const DAY = new Intl.DateTimeFormat('en-GB', { day: '2-digit', timeZone: 'UTC' })
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })

/** A calendar tile for an ISO business date (day over month). */
export function DateTile({ iso }) {
  if (!iso) return <span className="th-hx-date" aria-hidden="true" />
  const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`)
  return (
    <span className="th-hx-date" aria-hidden="true">
      <b>{DAY.format(date)}</b>
      <small>{MONTH.format(date)}</small>
    </span>
  )
}

/**
 * The action centre (the Talent dashboard's `td-actions`) with Training Hub items: a count, or
 * an icon when the item is not a count, its label, a tag and an optional detail line.
 * `items` undefined: still loading.
 *
 * @param {{ items?: Array<{ key: string, area: string, to: string, label: string, tag: string,
 *   detail?: string, count?: number, icon?: string }>, clear: import('react').ReactNode }} props
 */
export function ActionCentre({ items, clear }) {
  if (!items)
    return (
      <ul className="td-actions" aria-busy="true">
        {[0, 1, 2].map((index) => (
          <li key={index} style={{ '--i': index }}>
            <span className="td-action">
              <span className="td-action__count">
                <Shimmer />
              </span>
              <span className="td-action__text">
                <Shimmer wide />
              </span>
            </span>
          </li>
        ))}
      </ul>
    )
  if (!items.length)
    return (
      <div className="td-allclear">
        <OrvexaIcon name="party-popper" size={20} />
        <span>{clear}</span>
      </div>
    )
  return (
    <ul className="td-actions">
      {items.map((item, index) => (
        <li key={item.key} style={{ '--a': `var(--td-${item.area})`, '--i': index }}>
          <Link to={item.to} className="td-action">
            <span className="td-action__count">
              {typeof item.count === 'number' ? (
                <Value value={item.count} />
              ) : (
                <OrvexaIcon name={item.icon ?? 'circle-alert'} size={18} />
              )}
              <i className="td-action__ping" aria-hidden="true" />
            </span>
            <span className="td-action__text">
              <span>{item.label}</span>
              {item.detail && <span className="th-hx-detail">{item.detail}</span>}
              <small>{item.tag}</small>
            </span>
            <OrvexaIcon name="chevron-right" size={16} />
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** An inline notice inside a card: a load failure with Retry. */
export function CardError({ what, onRetry }) {
  return (
    <div className="td-notice td-notice--error th-hx-card-notice" role="alert">
      <OrvexaIcon name="circle-alert" size={18} />
      <p>{what} could not be loaded.</p>
      <button type="button" onClick={onRetry}>
        Retry
      </button>
    </div>
  )
}

/** A card's empty state: a short message and an optional next step. */
export function CardEmpty({ icon = 'inbox', children, to, cta }) {
  return (
    <div className="th-hx-empty">
      <span className="th-hx-empty__icon" aria-hidden="true">
        <OrvexaIcon name={icon} size={18} />
      </span>
      <p>{children}</p>
      {to && (
        <Link className="td-card__open" to={to}>
          {cta}
          <OrvexaIcon name="arrow-right" size={14} />
        </Link>
      )}
    </div>
  )
}
