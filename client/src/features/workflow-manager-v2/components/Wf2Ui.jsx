import { useEffect, useId, useRef } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { toast } from '@/components/feedback/toastStore.js'
import { inferSuccessTitle } from '@/components/feedback/actionFeedback.js'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import { showFailure } from '../useWf2Action.js'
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

export function Callout({ icon = 'info', title, tone, children }) {
  return (
    <div className={`zrv-wf2-callout${title ? ' zrv-wf2-callout--titled' : ''}`} data-tone={tone}>
      <span className="zrv-wf2-callout__icon" aria-hidden="true">
        <OrvexaIcon name={icon} />
      </span>
      <div className="zrv-wf2-callout__body">
        {title && <strong className="zrv-wf2-callout__title">{title}</strong>}
        {children}
      </div>
    </div>
  )
}

// Messages already shown as a toast (an object is announced once, whatever re-renders it).
const announced = new WeakSet()

/**
 * Page feedback. Every message appears as a global toast (top right): outcomes of useWf2Action
 * are toasted there already (`toasted`); anything else handed in here — for example a success
 * message carried across a reload — is toasted now. Inline only a Reload bar remains, when the
 * record changed elsewhere or the outcome is unknown. `focus` moves keyboard focus to that bar.
 */
export function Wf2Feedback({ feedback, onReload, focus = false }) {
  const ref = useRef(null)
  const reloadable = Boolean(feedback?.reload && onReload)
  useEffect(() => {
    if (!feedback || feedback.toasted || announced.has(feedback)) return
    announced.add(feedback)
    if (feedback.kind === 'success') {
      toast.success(feedback.message, { title: inferSuccessTitle(feedback.message, feedback.title) })
    } else showFailure(feedback)
  }, [feedback])
  useEffect(() => {
    if (focus && reloadable) ref.current?.focus()
  }, [focus, reloadable, feedback])
  if (!reloadable) return null
  return (
    <div ref={ref} tabIndex={-1} className="zrv-wf2-reloadbar" role="status">
      <OrvexaIcon name="refresh-cw" className="size-4" />
      <span>{feedback.stale ? 'This record was changed elsewhere.' : 'The result was not confirmed.'} Reload to see the latest version.</span>
      <button type="button" className="btn-secondary" onClick={onReload}>
        Reload
      </button>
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

/* ---------------------------------------------------------------------------------------------
 * List-page pieces (HR-style table card): a header bar with title, count and inline controls,
 * an inline search box, segmented filters, a name cell with an initials tile and empty states.
 * ------------------------------------------------------------------------------------------- */

/** Table card: title + live count on the left, compact controls on the right, then the table. */
export function ListCard({ title, count, tools, children }) {
  const id = useId()
  return (
    <section className="zrv-admin-panel zrv-wf2-list" aria-labelledby={id}>
      <div className="zrv-wf2-list__bar">
        <h2 id={id} className="zrv-wf2-list__title">
          {title}
          {Number.isFinite(count) && <span className="zrv-wf2-count">{count}</span>}
        </h2>
        {tools && <div className="zrv-wf2-list__tools">{tools}</div>}
      </div>
      {children}
    </section>
  )
}

/** Inline search with an icon; submits on Enter. `error` is announced under the box. */
export function SearchBox({ id, label, placeholder, value, onChange, onSubmit, error }) {
  return (
    <form
      className="zrv-wf2-search"
      role="search"
      aria-label={label}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <div className="zrv-wf2-search__box" data-invalid={error ? 'true' : undefined}>
        <OrvexaIcon name="search" className="size-4" />
        <label className="sr-only" htmlFor={id}>
          {label}
        </label>
        <input
          id={id}
          type="search"
          maxLength={100}
          placeholder={placeholder}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {error && (
        <small id={`${id}-error`} className="zrv-auth-field-error">
          {error}
        </small>
      )}
    </form>
  )
}

/** Segmented filter. `options`: [[value, label, count?]]. */
export function Segmented({ label, value, options, onChange }) {
  return (
    <div className="zrv-wf2-seg" role="group" aria-label={label}>
      {options.map(([optionValue, optionLabel, count]) => (
        <button key={optionValue || 'all'} type="button" aria-pressed={value === optionValue} onClick={() => onChange(optionValue)}>
          {optionLabel}
          {Number.isFinite(count) && count > 0 && <span className="zrv-wf2-seg__n">{count}</span>}
        </button>
      ))}
    </div>
  )
}

/** Compact select used inside a ListCard bar (visible label kept for screen readers only). */
export function FilterSelect({ id, label, value, onChange, children, disabled }) {
  return (
    <span className="zrv-wf2-filter">
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="ux-select" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </span>
  )
}

const initials = (text) =>
  String(text ?? '')
    .split(/[\s_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('') || '·'

/** First column of a list: initials tile, linked name and a small code/secondary line. */
export function NameCell({ to, title, sub, code = true, tone }) {
  return (
    <div className="zrv-wf2-name">
      <span className="zrv-wf2-name__tile" data-tone={tone} aria-hidden="true">
        {initials(title)}
      </span>
      <span className="zrv-wf2-name__text">
        {to ? (
          <Link className="zrv-wf2-name__link" to={to}>
            {title}
          </Link>
        ) : (
          <b>{title}</b>
        )}
        {sub && <small className={code ? 'zrv-wf2-code' : undefined}>{sub}</small>}
      </span>
    </div>
  )
}

/** Row action: a small "Open" chip with a chevron. */
export function RowOpen({ to, label }) {
  return (
    <Link className="zrv-wf2-open" to={to}>
      Open<span className="sr-only"> {label}</span>
      <OrvexaIcon name="chevron-right" className="size-4" />
    </Link>
  )
}

/**
 * Empty list content. Rendered inside ResourceState's status paragraph, so only phrasing
 * elements are used (spans, links, buttons).
 */
export function EmptyState({ icon = 'inbox', title, text, action }) {
  return (
    <span className="zrv-wf2-empty">
      <span className="zrv-wf2-empty__icon" aria-hidden="true">
        <OrvexaIcon name={icon} />
      </span>
      <b>{title}</b>
      {text && <span className="zrv-wf2-empty__text">{text}</span>}
      {action && <span className="zrv-wf2-empty__action">{action}</span>}
    </span>
  )
}
