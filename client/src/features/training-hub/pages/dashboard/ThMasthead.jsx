import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Value } from '@/features/hr/talent-management/talent-dashboard/TalentWidgets.jsx'
import { TH_BREADCRUMB } from '../../thFormat.js'

const clock = (moment) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(moment)

/**
 * The Talent dashboard's masthead (`td-masthead`) for a Training Hub page: breadcrumb, refresh
 * and actions, a two-tone title, subtitle, headline pulse figures, the "updated" stamp and an
 * optional aside (a gauge or ring) on the right.
 *
 * @param {{
 *   breadcrumb?: string[],
 *   titleLead: string,
 *   titleAccent: string,
 *   subtitle?: import('react').ReactNode,
 *   pulse?: Array<{ key: string, icon: string, label: string, value?: number|string|null,
 *     percent?: boolean, decimals?: number }>,
 *   pulseLabel?: string,
 *   updatedAt?: Date,
 *   busy?: boolean,
 *   onRefresh?: () => void,
 *   actions?: import('react').ReactNode,
 *   aside?: import('react').ReactNode,
 * }} props
 */
export default function ThMasthead({
  breadcrumb = TH_BREADCRUMB,
  titleLead,
  titleAccent,
  subtitle,
  pulse = [],
  pulseLabel = 'Headline figures',
  updatedAt,
  busy = false,
  onRefresh,
  actions,
  aside,
}) {
  return (
    <header className="td-masthead">
      <div className="td-masthead__glow" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div className="td-masthead__bar">
        <nav aria-label="Breadcrumb">
          <ol className="td-crumbs">
            {breadcrumb.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ol>
        </nav>
        <div className="td-masthead__tools">
          {onRefresh && (
            <button
              type="button"
              className="td-iconbtn"
              onClick={onRefresh}
              disabled={busy}
              title="Refresh"
              aria-label="Refresh"
            >
              <OrvexaIcon name="refresh-cw" size={16} className={busy ? 'td-spin' : undefined} />
            </button>
          )}
          {actions}
        </div>
      </div>
      <div className={`td-masthead__hero${aside ? '' : ' th-hx-hero--solo'}`}>
        <div className="td-masthead__intro">
          <h1>
            {titleLead} <em>{titleAccent}</em>
          </h1>
          {subtitle && <p>{subtitle}</p>}
          {pulse.length > 0 && (
            <ul className="td-pulse" aria-label={pulseLabel}>
              {pulse.map((item) => (
                <li key={item.key}>
                  <span className="td-pulse__icon" aria-hidden="true">
                    <OrvexaIcon name={item.icon} size={16} />
                  </span>
                  <span className="td-pulse__label">{item.label}</span>
                  <span className="td-pulse__row">
                    <b className="td-pulse__value">
                      <Value value={item.value} percent={item.percent} decimals={item.decimals} />
                    </b>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {updatedAt && (
            <p className="td-masthead__stamp" role="status">
              <i aria-hidden="true" />
              {busy ? 'Updating…' : `Updated ${clock(updatedAt)}`}
            </p>
          )}
        </div>
        {aside}
      </div>
    </header>
  )
}
