import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Badge, Feedback } from '@/features/security-administration/components/AdminUi.jsx'
import { LIFECYCLE_LABELS, LIFECYCLE_TONES, formJourney, readinessOf } from '../wf2Model.js'
import '@/styles/workflow-manager-v2.css'

// Small presentational pieces shared by the Workflow Manager V2 pages.

/**
 * Page frame of every V2 screen (same props as AdminPage, so pages switch over unchanged):
 * breadcrumb from the "A · B · C" eyebrow, compact title, one-line subtitle, actions toolbar.
 * The root keeps `zrv-admin` (shared table and panel rules) and adds `zrv-wf2-page`, the scope
 * of the V2 design layer in workflow-manager-v2.css.
 */
export function Wf2Page({ eyebrow = 'Workflow Manager V2', title, description, actions, children }) {
  const crumbs = String(eyebrow)
    .split(' · ')
    .map((part) => (part === 'Workflow Manager V2' ? 'Workflow Manager' : part))
  return (
    <div className="zrv-admin zrv-wf2-page">
      <header className="zrv-wf2-head">
        <div className="zrv-wf2-head__main">
          <ol className="zrv-wf2-crumb" aria-label="Location">
            {crumbs.map((part, i) => (
              <li key={i}>{part}</li>
            ))}
          </ol>
          <h1 className="zrv-wf2-title">{title}</h1>
          {description && <p className="zrv-wf2-sub">{description}</p>}
        </div>
        {actions && <div className="zrv-wf2-toolbar">{actions}</div>}
      </header>
      {children}
    </div>
  )
}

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

/**
 * Feedback with a Reload button when the record changed elsewhere (or the outcome is unknown).
 * `focus` moves keyboard focus to a newly shown message — used after a save reloads the editor.
 */
export function Wf2Feedback({ feedback, onDismiss, onReload, focus = false }) {
  const ref = useRef(null)
  useEffect(() => {
    if (focus && feedback) ref.current?.focus()
  }, [focus, feedback])
  if (!feedback) return null
  return (
    <div ref={ref} tabIndex={-1} className="zrv-wf2-feedback">
      <Feedback feedback={feedback} onDismiss={onDismiss} />
      {feedback.reload && onReload && (
        <button type="button" className="btn-secondary" onClick={onReload}>
          <OrvexaIcon name="refresh-cw" className="size-4" /> Reload
        </button>
      )}
    </div>
  )
}

/** Problem marker of a step: coloured dot for sight, text for screen readers. */
export function StepDot({ counts }) {
  const [tone, n, word] = counts.errors
    ? ['error', counts.errors, 'problem']
    : counts.warnings
      ? ['warn', counts.warnings, 'note']
      : [null, 0, '']
  if (!tone) return null
  return (
    <>
      <span className={`zrv-wf2-dot zrv-wf2-dot--${tone}`} aria-hidden="true" />
      <span className="sr-only"> ({n} {word}{n === 1 ? '' : 's'})</span>
    </>
  )
}

/**
 * Says which supporting lists (people, roles, forms…) failed to load — otherwise their choices
 * would just be missing — and offers to load them again. `items`: [{ resource, label }].
 */
export function LookupProblem({ items }) {
  const failed = items.filter((item) => item.resource.status === 'error')
  if (!failed.length) return null
  return (
    <p className="zrv-auth-field-error" role="alert">
      Could not load {failed.map((item) => item.label).join(', ')}; some choices are missing.{' '}
      <button type="button" className="zrv-admin-link" onClick={() => failed.forEach((item) => item.resource.reload())}>
        Try again
      </button>
    </p>
  )
}
