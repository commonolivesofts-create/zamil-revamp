// Training calendar in the HR frame: a Monday-first month grid of scheduled sessions with the
// caller's own requests highlighted, an agenda list on small screens, and the HR session drawer
// (facts, eligibility, Request / Nominate) when a session is opened.
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import ThPage from '../components/ThPage.jsx'
import { useTrainingHub } from '../TrainingHubContext.js'
import { TH_PATHS } from '../trainingHubPaths.js'
import { trainingHubService } from '../trainingHubService.js'
import { plural, todayIso } from '../thFormat.js'
import CatalogDrawer from './catalog/CatalogDrawer.jsx'
import { monthGrid, shiftMonth, timeLabel, whoLabel } from './catalog/sessionModel.js'

const WEEKDAYS = Object.freeze(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
const MINE = new Set(['APPROVED', 'PENDING', 'WAITLISTED', 'ATTENDED', 'COMPLETED'])
const PER_DAY = 3
const MONTH_TITLE = new Intl.DateTimeFormat('en-GB', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
const AGENDA_DAY = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})
const utc = (iso) => new Date(`${iso}T00:00:00Z`)

export default function ThCalendarPage() {
  return (
    <ThPage
      title="Training calendar"
      subtitle="Scheduled sessions by month. Your own requests are highlighted."
      actions={
        <Link className="zrv-ir-btn" to={TH_PATHS.catalog}>
          <OrvexaIcon name="book-open" size={16} />
          Catalog
        </Link>
      }
    >
      <Calendar />
    </ThPage>
  )
}

function Calendar() {
  const { me } = useTrainingHub()
  const today = todayIso()
  const thisMonth = `${today.slice(0, 7)}-01`
  const [month, setMonth] = useState(thisMonth)
  const [expanded, setExpanded] = useState(null)
  const [openId, setOpenId] = useState(null)
  const days = useMemo(() => monthGrid(month), [month])
  const first = days[0]
  const last = days[days.length - 1]
  const ym = month.slice(0, 7)

  const sessions = useResource(
    `training-hub:sessions:${first}:${last}`,
    (signal) => trainingHubService.sessions({ from: first, to: last }, signal),
    { keepPreviousData: true },
  )
  const mine = useResource('training-hub:requests:mine', (signal) =>
    trainingHubService.requests('mine', signal),
  )
  const myRequests = useMemo(() => {
    const map = new Map()
    for (const r of mine.data ?? [])
      if (MINE.has(r.status) && !map.has(r.sessionId)) map.set(r.sessionId, r)
    return map
  }, [mine.data])

  // Scheduled sessions per grid day (a multi-day session shows on each of its days).
  const { byDay, monthCount, mineCount } = useMemo(() => {
    const scheduled = (sessions.stale ? [] : (sessions.data ?? []))
      .filter((s) => s.status === 'SCHEDULED')
      .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)))
    const map = new Map(days.map((d) => [d, []]))
    for (const s of scheduled)
      for (const d of days) if (s.startDate <= d && s.endDate >= d) map.get(d).push(s)
    const monthStart = `${ym}-01`
    const monthEnd = days.filter((d) => d.startsWith(ym)).at(-1)
    const inMonth = scheduled.filter((s) => s.startDate <= monthEnd && s.endDate >= monthStart)
    return {
      byDay: map,
      monthCount: inMonth.length,
      mineCount: inMonth.filter((s) => myRequests.has(s.id)).length,
    }
  }, [sessions.data, sessions.stale, days, ym, myRequests])
  const agendaDays = days.filter((d) => d.startsWith(ym) && byDay.get(d).length)
  const open = openId ? (sessions.data ?? []).find((s) => s.id === openId) : null
  const loading = sessions.status === 'loading' || sessions.stale
  const title = MONTH_TITLE.format(utc(month))

  const go = (next) => {
    setMonth(next)
    setExpanded(null)
  }
  const eventClass = (s) =>
    `th-hrc-cal__event${myRequests.has(s.id) ? ' th-hrc-is-mine' : ''}${s.endDate < today ? ' th-hrc-is-past' : ''}`

  return (
    <div className="zrv-ir th-hrc">
      <section className="zrv-ir-card th-hrc-panel th-hrc-cal" aria-labelledby="th-cal-title">
        <header className="zrv-ir-card__head th-hrc-cal__head">
          <div className="th-hrc-cal__title">
            <h2 id="th-cal-title" aria-live="polite">
              {title}
            </h2>
            <span className="th-hrc-count" role="status">
              {loading
                ? 'Loading sessions…'
                : `${plural(monthCount, 'session')}${mineCount ? ` · ${mineCount} yours` : ''}`}
            </span>
          </div>
          <div className="th-hrc-cal__nav" role="group" aria-label="Change month">
            <button
              type="button"
              className="zrv-ir-btn"
              onClick={() => go(shiftMonth(month, -1))}
              aria-label="Previous month"
              title="Previous month"
            >
              <OrvexaIcon name="chevron-left" size={16} />
            </button>
            <button
              type="button"
              className={`zrv-ir-btn${month === thisMonth ? ' th-hrc-is-current' : ''}`}
              onClick={() => go(thisMonth)}
              aria-pressed={month === thisMonth}
            >
              Today
            </button>
            <button
              type="button"
              className="zrv-ir-btn"
              onClick={() => go(shiftMonth(month, 1))}
              aria-label="Next month"
              title="Next month"
            >
              <OrvexaIcon name="chevron-right" size={16} />
            </button>
          </div>
          <p className="th-hrc-cal__legend">
            <span>
              <i aria-hidden="true" /> Scheduled session
            </span>
            <span>
              <i className="th-hrc-is-mine" aria-hidden="true" /> Your request
            </span>
          </p>
        </header>

        {sessions.status === 'error' ? (
          <div className="th-hrc-pad">
            <ResourceState resource={sessions} label="sessions">
              {() => null}
            </ResourceState>
          </div>
        ) : (
          <>
            <div
              className="th-hrc-cal__grid"
              role="grid"
              aria-label={title}
              aria-busy={loading || undefined}
            >
              <div className="th-hrc-cal__row" role="row">
                {WEEKDAYS.map((d) => (
                  <span key={d} className="th-hrc-cal__weekday" role="columnheader">
                    {d}
                  </span>
                ))}
              </div>
              {Array.from({ length: 6 }, (_, week) => (
                <div key={week} className="th-hrc-cal__row" role="row">
                  {days.slice(week * 7, week * 7 + 7).map((day) => {
                    const items = byDay.get(day)
                    const all = expanded === day
                    const visible = all ? items : items.slice(0, PER_DAY)
                    return (
                      <div
                        key={day}
                        role="gridcell"
                        className={[
                          'th-hrc-cal__day',
                          !day.startsWith(ym) && 'th-hrc-is-outside',
                          day === today && 'th-hrc-is-today',
                          day < today && 'th-hrc-is-before',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        aria-current={day === today ? 'date' : undefined}
                        aria-label={`${AGENDA_DAY.format(utc(day))}${items.length ? `, ${plural(items.length, 'session')}` : ''}`}
                      >
                        <span className="th-hrc-cal__date" aria-hidden="true">
                          {Number(day.slice(8))}
                        </span>
                        {loading ? (
                          day.startsWith(ym) &&
                          Number(day.slice(8)) % 5 === 2 && (
                            <i className="zrv-ir-skel th-hrc-cal__skel" aria-hidden="true" />
                          )
                        ) : (
                          <>
                            {visible.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                className={eventClass(s)}
                                title={`${s.title} · ${timeLabel(s)}`}
                                onClick={() => setOpenId(s.id)}
                              >
                                <span className="th-hrc-cal__time">{s.startTime}</span>
                                {s.title}
                              </button>
                            ))}
                            {items.length > PER_DAY && (
                              <button
                                type="button"
                                className="th-hrc-cal__more"
                                aria-expanded={all}
                                onClick={() => setExpanded(all ? null : day)}
                              >
                                {all ? 'Show less' : `+${items.length - PER_DAY} more`}
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>

            <div className="th-hrc-cal__agenda">
              {loading ? (
                <p className="zrv-admin-state" role="status">
                  Loading sessions…
                </p>
              ) : agendaDays.length ? (
                agendaDays.map((day) => (
                  <section key={day} className="th-hrc-cal__agenda-day">
                    <h3>
                      {AGENDA_DAY.format(utc(day))}
                      {day === today && <small>Today</small>}
                    </h3>
                    {byDay.get(day).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className={eventClass(s)}
                        onClick={() => setOpenId(s.id)}
                      >
                        <b>{s.title}</b>
                        <small>
                          {timeLabel(s)} · {s.location || '—'} · {whoLabel(s)}
                        </small>
                      </button>
                    ))}
                  </section>
                ))
              ) : null}
            </div>

            {!loading && !monthCount && (
              <div className="th-hrc-empty th-hrc-empty--inline" role="status">
                <span className="th-hrc-empty__icon" aria-hidden="true">
                  <OrvexaIcon name="calendar-clock" size={22} />
                </span>
                <b>No sessions in {title}</b>
                <p>Move to another month, or browse the catalog for upcoming training.</p>
                <div className="th-hrc-empty__actions">
                  {month !== thisMonth && (
                    <button type="button" className="zrv-ir-btn" onClick={() => go(thisMonth)}>
                      Back to this month
                    </button>
                  )}
                  <Link className="zrv-ir-btn" to={TH_PATHS.catalog}>
                    <OrvexaIcon name="book-open" size={15} />
                    Open the catalog
                  </Link>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {open && (
        <CatalogDrawer
          key={open.id}
          session={open}
          today={today}
          me={me}
          request={myRequests.get(open.id) ?? null}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  )
}
