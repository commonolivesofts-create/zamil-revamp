// HR-styled session pieces shared by the catalog, calendar and sessions pages: the phase pill,
// seat meter, eligibility section, the session drawer body and a standalone HR drawer (the
// InsightReport summary drawer's look, for pages that are not an InsightReport).
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Dialog } from '@/features/security-administration/components/AdminUi.jsx'
import {
  DetailFacts,
  DetailSection,
} from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { LevelMeter } from '../../components/ThBits.jsx'
import { PHASE, levelLine, sessionFacts, sessionPhase } from './sessionModel.js'
import '@/styles/hr-insight-report.css'
import '@/styles/report-drawer.css'

const EXIT_MS = 420
const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** HR pill for a session's phase (upcoming, in progress, delivered, cancelled). */
export function SessionPill({ session, today }) {
  const phase = PHASE[sessionPhase(session, today)]
  return <Tone tone={phase.tone}>{phase.label}</Tone>
}

/** The HR pill (ok | warn | bad) plus a neutral `muted` tone. */
export function Tone({ tone = 'ok', children }) {
  return (
    <span className={`zrv-hr-pill ${tone === 'muted' ? 'th-hrc-pill-muted' : `zrv-hr-is-${tone}`}`}>
      {children}
    </span>
  )
}

/** Seats booked as a thin meter with "8/12" and the waitlist. */
export function SeatMeter({ session: s, compact = false }) {
  const capacity = s.capacity ?? 0
  const taken = s.seatsTaken ?? 0
  const pct = capacity ? Math.min(100, Math.round((taken / capacity) * 100)) : 0
  const tone = s.seatsLeft === 0 ? 'full' : pct >= 75 ? 'busy' : 'open'
  const text = compact
    ? `${taken}/${capacity}`
    : s.seatsLeft
      ? `${s.seatsLeft} of ${capacity} seats left`
      : 'Full'
  return (
    <span className="th-hrc-seats" title={`${taken} of ${capacity} seats booked`}>
      <span className="th-hrc-seats__track" aria-hidden="true">
        <i className={`th-hrc-seats__fill th-hrc-is-${tone}`} style={{ width: `${pct}%` }} />
      </span>
      <small>
        {text}
        {s.waitlist ? ` · ${s.waitlist} waiting` : ''}
      </small>
    </span>
  )
}

/** The caller's eligibility for a session as an HR drawer section. */
export function EligibilitySection({ eligibility, loading = false, failed = false }) {
  const issues = [...(eligibility?.errors ?? []), ...(eligibility?.warnings ?? [])]
  const line = levelLine(eligibility)
  return (
    <DetailSection
      label="Your eligibility"
      icon="shield-check"
      title="Your eligibility"
      description={line ?? 'Checked against your position profile and skill levels.'}
    >
      {loading ? (
        <p className="zrv-admin-state" role="status">
          Checking eligibility…
        </p>
      ) : failed ? (
        <p className="th-hrc-issue th-hrc-is-block" role="alert">
          <OrvexaIcon name="circle-alert" size={16} />
          Eligibility could not be checked. Try again later.
        </p>
      ) : !eligibility ? (
        <p className="th-hrc-issue th-hrc-is-info">
          <OrvexaIcon name="info" size={16} />
          No position profile yet, so eligibility cannot be checked.
        </p>
      ) : (
        <>
          {eligibility.requirement && eligibility.targetLevel > 0 && (
            <span className="th-hrc-level">
              <LevelMeter
                current={eligibility.currentLevel ?? 0}
                target={eligibility.targetLevel ?? 0}
              />
            </span>
          )}
          <ul className="th-hrc-issues">
            {issues.length ? (
              issues.map((issue) => {
                const block = issue.severity === 'BLOCK'
                return (
                  <li
                    key={`${issue.code}-${issue.message}`}
                    className={`th-hrc-issue th-hrc-is-${block ? 'block' : 'warn'}`}
                  >
                    <OrvexaIcon name={block ? 'circle-x' : 'triangle-alert'} size={16} />
                    {issue.message}
                  </li>
                )
              })
            ) : (
              <li className="th-hrc-issue th-hrc-is-ok">
                <OrvexaIcon name="circle-check" size={16} />
                {eligibility.willWaitlist
                  ? 'Eligible. The session is full, so an approved request joins the waitlist.'
                  : 'You are eligible for this session.'}
              </li>
            )}
          </ul>
        </>
      )}
    </DetailSection>
  )
}

/**
 * Drawer body of a session: facts, seats, description, then `children` (eligibility, actions).
 * `withFacts={false}` when the drawer's summary already lists the facts (InsightReport).
 */
export function SessionDetail({ session, withFacts = true, children }) {
  return (
    <>
      {withFacts && (
        <DetailSection
          label="Schedule and delivery"
          icon="calendar-days"
          title="Schedule and delivery"
          bare
        >
          <DetailFacts facts={sessionFacts(session)} />
        </DetailSection>
      )}
      <DetailSection
        label="Seats"
        icon="armchair"
        title="Seats"
        description={
          session.externalSeats
            ? `${session.externalSeats} of the ${session.capacity} seats are held outside the hub.`
            : undefined
        }
      >
        <SeatMeter session={session} />
      </DetailSection>
      {session.description && (
        <DetailSection label="About this session" icon="book-open" title="About this session">
          <p className="th-hrc-text">{session.description}</p>
        </DetailSection>
      )}
      {children}
    </>
  )
}

/**
 * Renders children in a body-level layer inside the HR frame classes, so dialogs opened from a
 * drawer stack above it and keep the HR theme variables.
 */
export function HrLayer({ children }) {
  return createPortal(<div className="zrv-hr zrv-ir th-hrc-layer">{children}</div>, document.body)
}

/**
 * The InsightReport summary drawer for one session, for pages without an InsightReport
 * (calendar, catalog). It glides in from the right and plays its exit before `onClose`.
 */
export function SessionDrawer({ session, today, eyebrow, actions, onClose, children }) {
  const [closing, setClosing] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const close = () => {
    if (closing) return
    setClosing(true)
    timer.current = window.setTimeout(onClose, reducedMotion() ? 0 : EXIT_MS)
  }
  return (
    <HrLayer>
      <div className={`zrv-hr-rp-drawer zrv-ir-drawer${closing ? ' zrv-ir-is-closing' : ''}`}>
        <Dialog title={`Session #${session.id}`} onClose={close}>
          <button type="button" className="zrv-hr-rp-drawer__x" onClick={close} aria-label="Close">
            <OrvexaIcon name="x" size={18} />
          </button>
          <div key={session.id} className="zrv-ir-drawer__body">
            <div className="zrv-ir-drawer__hero">
              <span className="zrv-ir-drawer__identity">
                <small>{eyebrow ?? session.skillName}</small>
                <b>{session.title}</b>
              </span>
              <SessionPill session={session} today={today} />
            </div>
            <SessionDetail session={session}>{children}</SessionDetail>
            {actions && <div className="zrv-ir-drawer__actions">{actions}</div>}
          </div>
        </Dialog>
      </div>
    </HrLayer>
  )
}
