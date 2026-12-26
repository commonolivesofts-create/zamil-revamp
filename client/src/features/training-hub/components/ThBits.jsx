// Small Training Hub display pieces shared by the pages (status, levels, eligibility, sessions).
// Built on the Security Administration Badge; styles in styles/training-hub.css.
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import {
  DELIVERY_MODE_LABEL,
  REQUEST_STATUS_LABEL,
  REQUEST_STATUS_TONE,
  SESSION_TYPE_LABEL,
  fmtRange,
  fmtSar,
  levelName,
} from '../thFormat.js'

export function RequestStatus({ status }) {
  return (
    <Badge tone={REQUEST_STATUS_TONE[status] ?? 'neutral'}>
      {REQUEST_STATUS_LABEL[status] ?? status}
    </Badge>
  )
}

/** L0–L4 as dots; the target level (if any) is outlined. Text for screen readers. */
export function LevelMeter({ current = 0, target = 0 }) {
  const label = target ? `${levelName(current)} of target ${levelName(target)}` : levelName(current)
  return (
    <span className="th-level" role="img" aria-label={label} title={label}>
      {[1, 2, 3, 4].map((n) => (
        <span
          key={n}
          className={[
            'th-level__dot',
            n <= current ? 'th-level__dot--on' : '',
            n === target ? 'th-level__dot--target' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        />
      ))}
    </span>
  )
}

/** Eligibility result: blocks, warnings, or an OK line. */
export function EligibilityIssues({ eligibility }) {
  if (!eligibility) return null
  const issues = [...(eligibility.errors ?? []), ...(eligibility.warnings ?? [])]
  if (!issues.length) {
    return (
      <ul className="th-issues">
        <li className="th-issue th-issue--ok">Eligible</li>
      </ul>
    )
  }
  return (
    <ul className="th-issues" aria-label="Eligibility">
      {issues.map((issue) => (
        <li
          key={`${issue.code}-${issue.message}`}
          className={`th-issue th-issue--${issue.severity === 'BLOCK' ? 'block' : 'warn'}`}
        >
          {issue.message}
        </li>
      ))}
    </ul>
  )
}

/** One line of session facts: dates, time, type, delivery, cost, seats. */
export function SessionMeta({ session }) {
  return (
    <p className="th-card__meta">
      <span>{fmtRange(session.startDate, session.endDate)}</span>
      <span>
        {session.startTime}–{session.endTime}
      </span>
      <span>{SESSION_TYPE_LABEL[session.sessionType] ?? session.sessionType}</span>
      <span>{DELIVERY_MODE_LABEL[session.deliveryMode] ?? session.deliveryMode}</span>
      <span>{fmtSar(session.costSar)}</span>
      <span>
        {session.seatsLeft} of {session.capacity} seats left
        {session.waitlist ? `, ${session.waitlist} waiting` : ''}
      </span>
    </p>
  )
}
