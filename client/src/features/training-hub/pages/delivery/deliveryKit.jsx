// HR-frame building blocks of the Training Hub trainer and setup workspaces (attendance, exams,
// setup): cards, KPI tiles, empty/error states, status pills, the step track and the session
// summary. They use the HR module's own classes (zrv-hr-*, zrv-ir-*) so these pages read as part
// of Human resources; the few th-ds-* rules live in styles/training-hub.css ("HR restyle").
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { DetailFacts } from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { DELIVERY_MODE_LABEL, fmtRange, plural } from '../../thFormat.js'

/**
 * A titled HR card (`zrv-hr-rp-card`): heading with an optional count and hint, actions on the
 * right, content below.
 * @param {{ title: string, count?: import('react').ReactNode, hint?: string, icon?: string,
 *   actions?: import('react').ReactNode, className?: string, id?: string,
 *   children?: import('react').ReactNode }} props
 */
export function ThCard({ title, count, hint, icon, actions, className = '', id, children }) {
  return (
    <section className={`zrv-hr-rp-card th-ds-card ${className}`.trim()} aria-labelledby={id}>
      <div className="th-ds-card__head">
        {icon && (
          <span className="zrv-hr-bubble th-ds-card__icon" aria-hidden="true">
            <OrvexaIcon name={icon} size={17} />
          </span>
        )}
        <div className="th-ds-card__title">
          <h3 id={id}>
            {title}
            {count !== undefined && count !== null && <small>{count}</small>}
          </h3>
          {hint && <p>{hint}</p>}
        </div>
        {actions && <div className="th-ds-card__actions">{actions}</div>}
      </div>
      {children}
    </section>
  )
}

/**
 * HR KPI tiles (`zrv-hr-rp-kpi`); the first tile is the dark headline tile.
 * @param {{ items: Array<[string, import('react').ReactNode, string?]>, label: string }} props
 */
export function StatTiles({ items, label }) {
  return (
    <section className="zrv-hr-rp-kpis th-ds-kpis" aria-label={label}>
      {items.map(([name, value, note], index) => (
        <div key={name} className="zrv-hr-rp-kpi" style={{ '--i': index }}>
          <small>{name}</small>
          <b>{value}</b>
          {note && <span>{note}</span>}
        </div>
      ))}
    </section>
  )
}

/**
 * An empty, waiting or error state in the HR style: icon, heading, text and an optional action.
 * @param {{ icon?: string, title: string, children?: import('react').ReactNode,
 *   tone?: 'empty' | 'error', action?: import('react').ReactNode }} props
 */
export function ThState({ icon = 'inbox', title, children, tone = 'empty', action }) {
  return (
    <div
      className={`th-ds-state th-ds-state--${tone}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <span className="th-ds-state__icon" aria-hidden="true">
        <OrvexaIcon name={tone === 'error' ? 'triangle-alert' : icon} size={22} />
      </span>
      <div className="th-ds-state__copy">
        <h3>{title}</h3>
        {children && <p>{children}</p>}
      </div>
      {action}
    </div>
  )
}

/**
 * The HR status pill. `ok`, `warn` and `bad` are the HR tones; `muted` is a neutral pill.
 * @param {{ tone?: 'ok' | 'warn' | 'bad' | 'muted', children: import('react').ReactNode }} props
 */
export function StatusPill({ tone = 'ok', children }) {
  return (
    <span className={`zrv-hr-pill ${tone === 'muted' ? 'th-ds-pill--muted' : `zrv-hr-is-${tone}`}`}>
      {children}
    </span>
  )
}

/** An HR note line (`zrv-hr-note`); `warn` for a blocker the user must act on. */
export function ThNote({ icon = 'info', tone, children }) {
  return (
    <p className={`zrv-hr-note th-ds-note${tone ? ` th-ds-note--${tone}` : ''}`} role="note">
      <OrvexaIcon name={icon} size={15} />
      <span>{children}</span>
    </p>
  )
}

/**
 * The HR step track (`zrv-hr-track`) as a set of stage buttons. A step with `locked` cannot be
 * opened yet and says why; `done` shows a tick.
 * @param {{ label: string, steps: Array<{ name: string, hint: string, done?: boolean,
 *   locked?: boolean }>, step: number, onStep: (index: number) => void }} props
 */
export function StepTrack({ label, steps, step, onStep }) {
  return (
    <nav
      className="zrv-hr-track th-ds-track"
      aria-label={label}
      style={{ '--step': step, '--n': steps.length }}
    >
      <span className="zrv-hr-track__fill" aria-hidden="true" />
      {steps.map((item, index) => {
        const done = item.done && index !== step
        return (
          <button
            key={item.name}
            type="button"
            className={`zrv-hr-track__step${done ? ' zrv-hr-is-done' : ''}`}
            aria-current={index === step ? 'step' : undefined}
            disabled={item.locked}
            onClick={() => onStep(index)}
          >
            <span className="zrv-hr-track__n">
              {item.locked ? (
                <OrvexaIcon name="lock" size={15} />
              ) : done ? (
                <OrvexaIcon name="check" size={15} />
              ) : (
                index + 1
              )}
            </span>
            <span className="zrv-hr-track__t">
              <b>{item.name}</b>
              <small>{item.hint}</small>
            </span>
          </button>
        )
      })}
    </nav>
  )
}

/**
 * The selected session as an HR fact strip: title, skill, then dates, time, trainer, delivery
 * and learners.
 * @param {{ session: object, learners?: number, aside?: import('react').ReactNode }} props
 */
export function SessionSummary({ session: s, learners, aside }) {
  const where = [DELIVERY_MODE_LABEL[s.deliveryMode] ?? s.deliveryMode, s.location]
    .filter(Boolean)
    .join(' · ')
  return (
    <section className="zrv-hr-rp-card th-ds-summary" aria-label="Selected session">
      <div className="th-ds-summary__head">
        <span className="zrv-hr-bubble" aria-hidden="true">
          <OrvexaIcon name="graduation-cap" size={18} />
        </span>
        <div className="th-ds-summary__title">
          <span className="zrv-hr-eyebrow">{s.skillName || 'Training session'}</span>
          <h2>{s.title}</h2>
        </div>
        {aside && <div className="th-ds-summary__aside">{aside}</div>}
      </div>
      <DetailFacts
        className="th-ds-facts"
        columns={5}
        facts={[
          ['Dates', fmtRange(s.startDate, s.endDate)],
          ['Time', s.startTime && s.endTime ? `${s.startTime} – ${s.endTime}` : ''],
          ['Trainer', s.trainerName || s.provider],
          ['Delivery', where],
          ['Learners', learners === undefined ? '' : plural(learners, 'learner')],
        ]}
      />
    </section>
  )
}
