import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import { LIFECYCLE_LABELS, LIFECYCLE_TONES, formJourney, readinessOf } from '../wf2Model.js'
import '@/styles/workflow-manager-v2.css'

// Small presentational pieces shared by the Workflow Manager V2 pages.

export function StatTile({ icon, label, value, meta, to }) {
  const body = (
    <>
      <span className="zrv-wf2-stat__label">
        <OrvexaIcon name={icon} /> {label}
      </span>
      <span className="zrv-wf2-stat__value">{value}</span>
      {meta && <span className="zrv-wf2-stat__meta">{meta}</span>}
    </>
  )
  return to ? (
    <Link className="zrv-wf2-stat" to={to}>
      {body}
    </Link>
  ) : (
    <div className="zrv-wf2-stat">{body}</div>
  )
}

export function LifecycleBadge({ state }) {
  if (!state) return <Badge tone="neutral">None</Badge>
  return <Badge tone={LIFECYCLE_TONES[state]}>{LIFECYCLE_LABELS[state] ?? state}</Badge>
}

export function ReadinessBadge({ form }) {
  const readiness = readinessOf(form)
  return <Badge tone={readiness.tone}>{readiness.label}</Badge>
}

const JOURNEY_ICONS = { done: 'circle-check', current: 'circle-dot', pending: 'circle' }

export function FormJourney({ form }) {
  return (
    <ol className="zrv-wf2-journey" aria-label="Setup progress">
      {formJourney(form).map((step) => (
        <li key={step.key} data-state={step.state}>
          <OrvexaIcon name={JOURNEY_ICONS[step.state]} />
          {step.label}
          <span className="sr-only">
            {step.state === 'done' ? ' (done)' : step.state === 'current' ? ' (next step)' : ' (not started)'}
          </span>
        </li>
      ))}
    </ol>
  )
}

export function Callout({ icon = 'info', children }) {
  return (
    <div className="zrv-wf2-callout">
      <OrvexaIcon name={icon} />
      <div>{children}</div>
    </div>
  )
}
