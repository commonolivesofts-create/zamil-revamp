// Non-component helpers for the HR-styled session pages (catalog, calendar, sessions): the
// session phase, its pill tone and the fact list the drawers show.
import {
  DELIVERY_MODE_LABEL,
  REQUIREMENT_LABEL,
  SESSION_TYPE_LABEL,
  fmtDateY,
  fmtRange,
  fmtSar,
  levelName,
} from '../../thFormat.js'

export const PHASE = Object.freeze({
  upcoming: { label: 'Upcoming', tone: 'ok' },
  running: { label: 'In progress', tone: 'warn' },
  delivered: { label: 'Delivered', tone: 'muted' },
  cancelled: { label: 'Cancelled', tone: 'bad' },
})

/** upcoming | running | delivered | cancelled, against today's Riyadh date. */
export function sessionPhase(session, today) {
  if (session.status === 'CANCELLED') return 'cancelled'
  if (session.startDate > today) return 'upcoming'
  if (session.endDate >= today) return 'running'
  return 'delivered'
}

/** The status filter of the sessions list: `current` is upcoming or in progress. */
export function inPhase(session, phase, today) {
  if (!phase) return true
  const actual = sessionPhase(session, today)
  return phase === 'current' ? actual === 'upcoming' || actual === 'running' : actual === phase
}

export const typeLabel = (s) => SESSION_TYPE_LABEL[s.sessionType] ?? s.sessionType ?? '—'
export const deliveryLabel = (s) => DELIVERY_MODE_LABEL[s.deliveryMode] ?? s.deliveryMode ?? '—'
export const timeLabel = (s) => (s.startTime ? `${s.startTime}–${s.endTime}` : '—')
export const whoLabel = (s) => s.trainerName || s.provider || 'Not assigned'
export const bandLabel = (s) => `L${s.bandFrom ?? 0}–L${s.bandTo ?? 0}`
export const seatsLabel = (s) =>
  `${s.seatsTaken ?? 0} of ${s.capacity ?? 0} booked${s.waitlist ? ` · ${s.waitlist} waiting` : ''}`

/** The schedule as one line: "12 Jan – 14 Jan · 09:00–13:00". */
export const scheduleLabel = (s) => `${fmtRange(s.startDate, s.endDate)} · ${timeLabel(s)}`

/** Drawer facts of a session, [label, value] pairs. */
export const sessionFacts = (s) => [
  ['Dates', s.startDate === s.endDate ? fmtDateY(s.startDate) : fmtRange(s.startDate, s.endDate)],
  ['Time', timeLabel(s)],
  ['Duration', s.hours ? `${s.hours} h` : null],
  ['Type', typeLabel(s)],
  [s.sessionType === 'EXTERNAL' ? 'Provider' : 'Trainer', whoLabel(s)],
  ['Delivery', deliveryLabel(s)],
  ['Location', s.location],
  ['Level band', bandLabel(s)],
  ['Cost per seat', fmtSar(s.costSar)],
  ['Seats', seatsLabel(s)],
]

/** What a catalog session means for the signed-in person: eligible | waitlist | blocked | unknown. */
export function fitOf(session) {
  const e = session.eligibility
  if (!e) return 'unknown'
  if (!e.ok) return 'blocked'
  return e.willWaitlist ? 'waitlist' : 'eligible'
}

/** Whether the session closes one of the person's required/optional skill gaps. */
export const isGap = (session) =>
  Boolean(
    session.eligibility?.requirement &&
    session.eligibility.requirement !== 'U' &&
    session.eligibility.currentLevel < session.eligibility.targetLevel,
  )

/** "L1 Basic → L3 Advanced (Required)" for the eligibility section. */
export function levelLine(e) {
  if (!e?.requirement) return null
  const req = REQUIREMENT_LABEL[e.requirement] ?? e.requirement
  return e.targetLevel
    ? `${levelName(e.currentLevel ?? 0)} → ${levelName(e.targetLevel)} · ${req} for your position`
    : `${levelName(e.currentLevel ?? 0)} · ${req} for your position`
}

/** The six Monday-first weeks (42 ISO days) that show `month` (a YYYY-MM-01 date). */
export function monthGrid(monthIso) {
  const first = new Date(`${monthIso}T00:00:00Z`)
  const start = new Date(first)
  start.setUTCDate(1 - ((first.getUTCDay() + 6) % 7))
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start)
    d.setUTCDate(start.getUTCDate() + i)
    return d.toISOString().slice(0, 10)
  })
}

/** The first day of the month `n` months from `monthIso`. */
export function shiftMonth(monthIso, n) {
  const d = new Date(`${monthIso}T00:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + n, 1)
  return d.toISOString().slice(0, 10)
}
