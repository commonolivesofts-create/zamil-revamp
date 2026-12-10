import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Badge, Feedback } from '@/features/security-administration/components/AdminUi.jsx'
import { COMMON_TEXT } from '../text/commonText.js'
import { FLOW_TEXT } from '../text/flowText.js'
import { titleWords } from '../hrFormat.js'
import { RECRUITMENT_FLOW as FLOW } from '../recruitmentFlow.js'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-recruitment-responsive.css'
import { RecruitmentToast } from './RecruitmentToast.jsx'
import { RecruitmentPending } from './RecruitmentPending.jsx'
import { RecordApproval } from '@/features/workflow-manager-v2/recordWorkflow/RecordApproval.jsx'

// Navigation between the recruitment forms (as many columns as forms); the
// current one shows the number and status of the record being edited.
export function FlowNav({ current, status }) {
  const index = FLOW.findIndex((item) => item.id === current)
  return (
    <nav
      className="zrv-hr-flow"
      aria-label={FLOW_TEXT.label}
      style={{ '--f': index, '--n': FLOW.length }}
    >
      <span className="zrv-hr-flow__line" aria-hidden="true">
        <i />
      </span>
      {FLOW.map((item, position) => {
        const on = item.id === current
        const text = FLOW_TEXT[item.id]
        return (
          <Link
            key={item.id}
            to={item.path}
            className={`zrv-hr-flow__step${on ? ' zrv-hr-is-on' : ''}`}
            aria-current={on ? 'page' : undefined}
          >
            <span className="zrv-hr-flow__n">{position + 1}</span>
            <span className="zrv-hr-flow__t">
              <b>{text.name}</b>
              <small>{on && status ? status : text.hint}</small>
            </span>
          </Link>
        )
      })}
    </nav>
  )
}

// Page header: breadcrumb, title, optional subtitle and, for screens that opt in while
// they run on demo data (`demo`), the demo-data indicator.
export function RecruitmentHeader({
  title,
  subtitle,
  breadcrumb = COMMON_TEXT.breadcrumb,
  demo = false,
  rightContent = null,
}) {
  return (
    <header className="zrv-hr-head">
      <nav aria-label="Breadcrumb">
        <ol className="zrv-hr-crumb">
          {breadcrumb.map((item) => (
            <li key={item}>{item}</li>
          ))}
          <li aria-current="page">{title}</li>
        </ol>
      </nav>
      <div className="zrv-hr-head__row">
        <h1 className="zrv-hr-title" aria-label={title}>
          {titleWords(title).map((word, index, words) => (
            <span key={index} className="zrv-hr-word" aria-hidden="true">
              {[...word.text].map((character, offset) => (
                <span key={offset} style={{ '--i': word.start + offset }}>
                  {character}
                </span>
              ))}
              {index < words.length - 1 ? ' ' : ''}
            </span>
          ))}
        </h1>
        {rightContent}
        {demo && (
          <span title={COMMON_TEXT.demoNote}>
            <Badge tone="warn">{COMMON_TEXT.demoBadge}</Badge>
          </span>
        )}
      </div>
      {subtitle && <p className="zrv-hr-sub">{subtitle}</p>}
      {demo && <p className="zrv-hr-sr">{COMMON_TEXT.demoNote}</p>}
    </header>
  )
}

// Frame shared by the HR forms: header, flow, toolbar, ticket strip, step
// track (one column per step), the stage that slides between steps and the
// live side column. `focusError` changes after a failed validation: the first
// invalid field of the (newly opened) step receives focus. Options: `flow`
// (false for screens outside the recruitment flow), `compact` (denser layout),
// `banner` (content between the ticket strip and the step track) and
// `breadcrumb`.
export function RecruitmentShell({
  current,
  title,
  subtitle,
  flowStatus,
  tools,
  primary,
  secondaryAction,
  feedback,
  onDismissFeedback,
  lookupNotice,
  lookupBlocking = false,
  ticket,
  steps,
  step,
  onStep,
  doneSteps,
  finalLabel,
  finalAction = true,
  onFinal,
  side,
  locked,
  pending,
  pendingMessage,
  focusError,
  demo,
  flow = true,
  compact = false,
  banner = null,
  breadcrumb,
  lockedSteps = [],
  onContinue,
  feedbackMode = 'toast',
  dir,
  singlePage = false,
  // Workflow Manager V2 approval block; shows only when a live workflow serves this page's record.
  approval = true,
  approvalReady = false,
  children,
}) {
  const [direction, setDirection] = useState({ step, value: 'fwd' })
  const stageRef = useRef(null)
  const trackRef = useRef(null)
  const moved = useRef(false)
  const focusInvalid = () => {
    const invalid = stageRef.current?.querySelector('[aria-invalid="true"]')
    const target = invalid?.matches('input,select,textarea,button')
      ? invalid
      : invalid?.querySelector('input,select,textarea,button')
    if (!target) return false
    target.scrollIntoView({ block: 'center', behavior: 'smooth' })
    target.focus({ preventScroll: true })
    return true
  }
  const act = (action) => {
    if (!locked && !pending && !focusInvalid()) action?.()
  }
  if (direction.step !== step) setDirection({ step, value: step < direction.step ? 'back' : 'fwd' })

  const go = (target, validate = false) => {
    if (pending) return
    const next = Math.max(0, Math.min(steps.length - 1, target))
    if (next > step && !locked) {
      if (focusInvalid()) return
      if (onContinue?.() === false) return
    }
    // Badges may depend on a later step. Continue uses the current validator;
    // track locks only prevent jumping ahead by clicking a future tab.
    if (lockedSteps[next] && !(validate && onContinue)) return
    if (next === step && !singlePage) return
    moved.current = true
    onStep(next)
    if (!singlePage)
      requestAnimationFrame(() =>
        trackRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
      )
  }

  // Keyboard users land on the heading of the step they moved to.
  useEffect(() => {
    if (!moved.current || singlePage) return
    moved.current = false
    stageRef.current?.querySelector('.zrv-hr-panel h2')?.focus({ preventScroll: true })
  }, [step, singlePage])

  useEffect(() => {
    if (!focusError) return
    const frame = requestAnimationFrame(() => {
      const invalid = stageRef.current?.querySelector('[aria-invalid="true"]')
      const target = invalid?.matches('input,select,textarea,button')
        ? invalid
        : invalid?.querySelector('input,select,textarea,button')
      if (target) {
        target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
        target.focus({ preventScroll: true })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [focusError])

  return (
    <div
      className={`zrv-hr zrv-hr--${current} zrv-hr--responsive${compact ? ' zrv-hr--compact' : ''}`}
      dir={dir}
      aria-busy={pending || undefined}
      inert={pending ? true : undefined}
    >
      {pending && <RecruitmentPending message={pendingMessage || 'Processing your request'} />}
      <div className="zrv-hr-form-header">
        <RecruitmentHeader title={title} subtitle={subtitle} demo={demo} breadcrumb={breadcrumb} />
        {flow && <FlowNav current={current} status={flowStatus} />}

        <div className="zrv-hr-toolbar" role="toolbar" aria-label={COMMON_TEXT.toolbarLabel}>
          <div className="zrv-hr-tools">
            {tools.filter((tool) => tool.visible === undefined || tool.visible).map((tool) => (
              <button
                key={tool.label}
                type="button"
                onClick={tool.onClick}
                disabled={pending || tool.disabled}
                title={tool.label}
              >
                <OrvexaIcon name={tool.icon} size={17} />
                <span>{tool.label}</span>
              </button>
            ))}
          </div>
          <div className="zrv-hr-toolbar__actions">
            {primary && (
              <button
                type="button"
                className="btn-primary zrv-hr-btn"
                onClick={() => act(primary.onClick)}
                disabled={locked || pending || primary.disabled}
              >
                <OrvexaIcon name={primary.icon || 'check'} size={16} />{' '}
                <span className="zrv-hr-btn__label">{primary.label}</span>
              </button>
            )}
            {secondaryAction && (
              <button
                type="button"
                className="btn-secondary zrv-hr-btn"
                onClick={() =>
                  // `independent` actions (e.g. Send offer) act on the saved record, so unsaved
                  // field errors on the page must not swallow the click.
                  secondaryAction.independent && !locked && !pending
                    ? secondaryAction.onClick?.()
                    : act(secondaryAction.onClick)
                }
                disabled={locked || pending || secondaryAction.disabled}
              >
                <OrvexaIcon name={secondaryAction.icon || 'send'} size={16} />
                <span>{secondaryAction.label}</span>
              </button>
            )}
            {approval && !demo && approvalReady && !pending && <RecordApproval />}
          </div>
        </div>

        {!lookupBlocking &&
          (feedbackMode === 'toast' ? (
            <RecruitmentToast feedback={feedback} onDismiss={onDismissFeedback} />
          ) : (
            <Feedback feedback={feedback} onDismiss={onDismissFeedback} />
          ))}
        <div hidden={lookupBlocking}>{ticket}{banner}</div>

        <nav
          className="zrv-hr-track"
          aria-label={COMMON_TEXT.stepsLabel}
          style={{ '--step': step, '--n': steps.length }}
          ref={trackRef}
        >
          <span className="zrv-hr-track__fill" aria-hidden="true" />
          {steps.map(([name, hint], index) => {
            const done = doneSteps[index] && index !== step
            const stepLocked = Boolean(lockedSteps[index])
            return (
              <button
                key={name}
                type="button"
                className={`zrv-hr-track__step${done ? ' zrv-hr-is-done' : ''}`}
                aria-current={index === step ? 'step' : undefined}
                disabled={pending || stepLocked}
                aria-label={
                  stepLocked ? `${name}: locked. Complete the previous steps first.` : undefined
                }
                onClick={() => go(index)}
              >
                <span className="zrv-hr-track__n">
                  {stepLocked ? (
                    <OrvexaIcon name="lock" size={15} />
                  ) : done ? (
                    <OrvexaIcon name="check" size={15} />
                  ) : (
                    index + 1
                  )}
                </span>
                <span className="zrv-hr-track__t">
                  <b>{name}</b>
                  <small>{stepLocked ? 'Complete previous step' : hint}</small>
                </span>
              </button>
            )
          })}
        </nav>
      </div>

      {lookupBlocking ? (
        <div className="zrv-admin-panel zrv-hr-error-panel">{lookupNotice}</div>
      ) : (
        <div className="zrv-hr-body">
        <form
          className="zrv-hr-stage"
          noValidate
          onSubmit={(event) => event.preventDefault()}
          ref={stageRef}
        >
          {lookupNotice}
          {locked && (
            <p className="zrv-hr-locked">
              <OrvexaIcon name="lock" size={15} /> {COMMON_TEXT.readOnly}
            </p>
          )}
          <fieldset disabled={locked || pending} className="zrv-hr-stage__fs">
            <section
              key={singlePage ? 'all' : step}
              className={`zrv-hr-panel${singlePage ? '' : ` zrv-hr-is-entering zrv-hr-is-${direction.value}`}`}
            >
              {children}
            </section>
          </fieldset>
          {!singlePage && (
            <div className="zrv-hr-stage__nav">
              <button
                type="button"
                className="btn-secondary zrv-hr-btn"
                onClick={() => go(step - 1)}
                disabled={pending || step === 0}
              >
                <OrvexaIcon name="arrow-left" size={16} /> {COMMON_TEXT.back}
              </button>
              <span className="zrv-hr-dots" aria-hidden="true">
                {steps.map(([name], index) => (
                  <i key={name} className={index === step ? 'zrv-hr-is-on' : ''} />
                ))}
              </span>
              {step < steps.length - 1 ? (
                <button
                  type="button"
                  className="btn-primary zrv-hr-btn"
                  onClick={() => go(step + 1, true)}
                  disabled={pending}
                >
                  <span className="zrv-hr-btn__label">{COMMON_TEXT.continue}</span>{' '}
                  <OrvexaIcon name="arrow-right" size={16} />
                </button>
              ) : finalAction ? (
                <button
                  type="button"
                  className="btn-primary zrv-hr-btn"
                  onClick={() => act(onFinal)}
                  disabled={locked || pending}
                >
                  <OrvexaIcon name="check" size={16} />{' '}
                  <span className="zrv-hr-btn__label">{finalLabel}</span>
                </button>
              ) : null}
            </div>
          )}
        </form>
        {side && <aside className="zrv-hr-side">{side}</aside>}
        </div>
      )}
    </div>
  )
}

export function PanelHead({ n, eyebrow, title, desc }) {
  return (
    <div className="zrv-hr-panel__head">
      <div>
        <span className="zrv-hr-eyebrow">{eyebrow}</span>
        <h2 tabIndex={-1}>{title}</h2>
        {desc && <p>{desc}</p>}
      </div>
      <span className="zrv-hr-panel__n" aria-hidden="true">
        {String(n).padStart(2, '0')}
      </span>
    </div>
  )
}

// Slim alternative to PanelHead: the heading is for screen readers and focus
// only (the active step already shows the name); `desc` is a visible hint.
export function StepHead({ title, desc }) {
  return (
    <div className="zrv-hr-step-head">
      <h2 tabIndex={-1} className="zrv-hr-sr">
        {title}
      </h2>
      {desc && <p>{desc}</p>}
    </div>
  )
}

export function Ticket({ avatar, items, code }) {
  return (
    <section className="zrv-hr-ticket" aria-label={COMMON_TEXT.ticketLabel}>
      <span className="zrv-hr-avatar" aria-hidden="true">
        {avatar}
      </span>
      <dl className="zrv-hr-ticket__meta">
        {items.map((item) => (
          <div key={item.k}>
            <dt>{item.k}</dt>
            <dd className={item.big ? 'zrv-hr-is-big' : undefined}>{item.v}</dd>
          </div>
        ))}
      </dl>
      <span className="zrv-hr-ticket__perf" aria-hidden="true" />
      <div className="zrv-hr-ticket__no">
        <span>{COMMON_TEXT.formCode}</span>
        {code}
      </div>
    </section>
  )
}

export function Pill({ tone = 'ok', children }) {
  return <span className={`zrv-hr-pill zrv-hr-is-${tone}`}>{children}</span>
}

// Completion ring.
export function Orbit({ done, total, hint }) {
  const circumference = 238.76
  const ratio = total ? done / total : 0
  const percent = Math.round(ratio * 100)
  return (
    <div className="zrv-hr-orbit zrv-hr-card">
      <svg
        width="92"
        height="92"
        viewBox="0 0 92 92"
        role="img"
        aria-label={COMMON_TEXT.percent(percent)}
      >
        <circle
          cx="46"
          cy="46"
          r="38"
          fill="none"
          className="zrv-hr-orbit__track"
          strokeWidth="8"
        />
        <circle
          className="zrv-hr-orbit__ring"
          cx="46"
          cy="46"
          r="38"
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={(circumference * (1 - ratio)).toFixed(2)}
          transform="rotate(-90 46 46)"
        />
        <text x="46" y="52" textAnchor="middle" className="zrv-hr-orbit__text">
          {percent}%
        </text>
      </svg>
      <div>
        <b>{COMMON_TEXT.progress(done, total)}</b>
        <small>{hint}</small>
      </div>
    </div>
  )
}

export function RouteCard({ title, note, steps }) {
  return (
    <section className="zrv-hr-route zrv-hr-card" aria-label={title}>
      <h3>{title}</h3>
      {note && <p>{note}</p>}
      <ol>
        {steps.map((item, index) => (
          <li key={item.code} className={item.added ? 'zrv-hr-is-added' : undefined}>
            <span className="zrv-hr-route__n">{index + 1}</span>
            <span>
              <b>{item.label}</b>
              <small>{item.note}</small>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

// The media queries the tilt checks on every pointer move, created once (their `matches` stays
// current as the device or the user's motion preference changes).
const lazyMedia = (query) => {
  let list = null
  return () => (list ??= window.matchMedia(query))
}
const tiltMedia = {
  hover: lazyMedia('(hover:hover)'),
  reducedMotion: lazyMedia('(prefers-reduced-motion: reduce)'),
}

// Dark preview card that tilts towards the pointer (not with reduced motion).
export function Tilt({ className = '', children, ...rest }) {
  const ref = useRef(null)
  // Pointer moves arrive faster than frames; the latest position is applied once per animation
  // frame (one layout read and four style writes per frame instead of per event).
  const pointer = useRef(null)
  const frame = useRef(0)
  useEffect(() => () => window.cancelAnimationFrame(frame.current), [])
  const onMove = (event) => {
    if (!tiltMedia.hover().matches || tiltMedia.reducedMotion().matches) return
    pointer.current = { x: event.clientX, y: event.clientY }
    if (frame.current) return
    frame.current = window.requestAnimationFrame(() => {
      frame.current = 0
      const node = ref.current
      const position = pointer.current
      if (!node || !position) return
      const box = node.getBoundingClientRect()
      const x = (position.x - box.left) / box.width
      const y = (position.y - box.top) / box.height
      node.style.setProperty('--ry', `${((x - 0.5) * 12).toFixed(2)}deg`)
      node.style.setProperty('--rx', `${((0.5 - y) * 10).toFixed(2)}deg`)
      node.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
      node.style.setProperty('--my', `${(y * 100).toFixed(1)}%`)
    })
  }
  const onLeave = () => {
    window.cancelAnimationFrame(frame.current)
    frame.current = 0
    pointer.current = null
    ref.current?.style.setProperty('--rx', '0deg')
    ref.current?.style.setProperty('--ry', '0deg')
  }
  return (
    <div className="zrv-hr-tilt-wrap">
      <article
        ref={ref}
        className={`zrv-hr-tilt zrv-hr-dark ${className}`.trim()}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        {...rest}
      >
        {children}
      </article>
    </div>
  )
}
