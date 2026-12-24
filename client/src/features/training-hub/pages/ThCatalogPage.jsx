// Training catalog: the upcoming sessions the signed-in person can request, in the HR frame —
// overview cards, a filter bar and a card grid; a session opens the HR summary drawer with its
// facts, seats, the caller's eligibility and Request / Nominate. `?session=<id>` opens that
// session's drawer (links from the calendar, notifications and the dashboard).
import { useDeferredValue, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import {
  Card,
  Distribution,
  Foot,
  Hero,
  Hint,
  Ring,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { ReportPager } from '@/features/hr/recruitment/shared/components/ReportPager.jsx'
import ThPage from '../components/ThPage.jsx'
import { useTrainingHub } from '../TrainingHubContext.js'
import { byId } from '../trainingHubLookups.js'
import { TH_PATHS } from '../trainingHubPaths.js'
import { trainingHubService } from '../trainingHubService.js'
import { DELIVERY_MODE_LABEL, fmtRange, plural, todayIso } from '../thFormat.js'
import { useLookups } from './requester/requesterShared.js'
import CatalogDrawer from './catalog/CatalogDrawer.jsx'
import { SeatMeter, Tone } from './catalog/SessionBits.jsx'
import {
  deliveryLabel,
  fitOf,
  isGap,
  timeLabel,
  typeLabel,
  whoLabel,
} from './catalog/sessionModel.js'

const PAGE_SIZE = 12
const TONES = Object.freeze(['ok', 'progress', 'amber', 'primary', 'mint', 'draft', 'bad'])
const SHOW = Object.freeze([
  ['all', 'All sessions'],
  ['gaps', 'My skill gaps'],
  ['eligible', 'Eligible for me'],
])
const FIT = Object.freeze({
  eligible: { label: 'Eligible', tone: 'ok' },
  waitlist: { label: 'Waitlist', tone: 'warn' },
  blocked: { label: 'Not eligible', tone: 'bad' },
  unknown: { label: 'Not checked', tone: 'muted' },
})
const EMPTY_FILTERS = Object.freeze({ category: '', delivery: '', show: 'all' })

export default function ThCatalogPage() {
  return (
    <ThPage
      title="Training catalog"
      subtitle="Upcoming sessions you can request, checked against your position profile."
      actions={<CatalogActions />}
    >
      <Catalog />
    </ThPage>
  )
}

function CatalogActions() {
  return (
    <>
      <Link className="zrv-ir-btn" to={TH_PATHS.calendar}>
        <OrvexaIcon name="calendar-days" size={16} />
        Calendar
      </Link>
      <Link className="zrv-ir-btn zrv-ir-btn--primary" to={TH_PATHS.newRequest}>
        <OrvexaIcon name="plus" size={16} />
        New request
      </Link>
    </>
  )
}

function Catalog() {
  const { me } = useTrainingHub()
  const [params, setParams] = useSearchParams()
  const focusId = Number(params.get('session')) || null
  const today = todayIso()
  const lookups = useLookups()
  const list = useResource(`training-hub:catalog:${today}`, (signal) =>
    trainingHubService.catalog({ from: today }, signal),
  )
  const mine = useResource('training-hub:requests:mine', (signal) =>
    trainingHubService.requests('mine', signal),
  )
  const [q, setQ] = useState('')
  const query = useDeferredValue(q.trim().toLowerCase())
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState(null)

  const skills = useMemo(() => byId(lookups.data?.skills), [lookups.data])
  const categories = useMemo(() => byId(lookups.data?.categories), [lookups.data])
  const sessions = useMemo(
    () =>
      [...(list.data ?? [])]
        .map((s) => ({ ...s, categoryId: skills.get(s.skillId)?.categoryId ?? null }))
        .sort(
          (a, b) =>
            a.startDate.localeCompare(b.startDate) ||
            String(a.startTime).localeCompare(String(b.startTime)),
        ),
    [list.data, skills],
  )
  // My open (or finished) request per session, newest first wins.
  const myRequests = useMemo(() => {
    const map = new Map()
    for (const r of mine.data ?? [])
      if (!['WITHDRAWN', 'REJECTED'].includes(r.status) && !map.has(r.sessionId))
        map.set(r.sessionId, r)
    return map
  }, [mine.data])

  const rows = useMemo(
    () =>
      sessions.filter((s) => {
        if (
          query &&
          !`${s.title} ${s.skillName} ${s.provider ?? ''} ${s.trainerName ?? ''} ${s.location ?? ''}`
            .toLowerCase()
            .includes(query)
        )
          return false
        if (filters.category && String(s.categoryId) !== filters.category) return false
        if (filters.delivery && s.deliveryMode !== filters.delivery) return false
        if (filters.show === 'eligible' && !s.eligibility?.ok) return false
        if (filters.show === 'gaps' && !isGap(s)) return false
        return true
      }),
    [sessions, query, filters],
  )
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pages)
  const shown = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
  const filtered = Boolean(query || filters.category || filters.delivery || filters.show !== 'all')
  const setFilter = (patch) => {
    setFilters((f) => ({ ...f, ...patch }))
    setPage(1)
  }
  const clear = () => {
    setQ('')
    setFilters(EMPTY_FILTERS)
    setPage(1)
  }

  // The linked session (?session=) opens once the list is there; a past or cancelled one is
  // not in the catalog and is loaded on its own.
  const linked = focusId ? sessions.find((s) => s.id === focusId) : null
  const outside = useResource(
    focusId && list.status === 'ready' && !linked ? `training-hub:session:${focusId}` : null,
    (signal) => trainingHubService.session(focusId, signal),
  )
  const open =
    (selectedId && sessions.find((s) => s.id === selectedId)) ||
    (focusId ? linked || outside.data : null)
  const closeDrawer = () => {
    setSelectedId(null)
    if (focusId)
      setParams(
        (p) => {
          const next = new URLSearchParams(p)
          next.delete('session')
          return next
        },
        { replace: true },
      )
  }

  return (
    <div className="zrv-ir th-hrc">
      <Overview
        sessions={sessions}
        categories={categories}
        ready={list.status === 'ready'}
        filters={filters}
        onPick={setFilter}
      />

      <section className="zrv-ir-card th-hrc-panel" aria-labelledby="th-catalog-heading">
        <header className="zrv-ir-card__head">
          <h2 id="th-catalog-heading">Available sessions</h2>
          {list.status === 'ready' && (
            <span className="th-hrc-count" role="status">
              {filtered
                ? `${plural(rows.length, 'session')} of ${sessions.length}`
                : plural(sessions.length, 'session')}
            </span>
          )}
          {list.refreshing && (
            <span className="zrv-ir-updating" role="status">
              <OrvexaIcon name="refresh-cw" size={13} />
              Updating
            </span>
          )}
          <button
            type="button"
            className="zrv-ir-btn zrv-ir-btn--utility th-hrc-head-end"
            onClick={() => {
              list.reload()
              mine.reload()
            }}
            disabled={list.refreshing}
            aria-label="Refresh"
            title="Refresh"
          >
            <OrvexaIcon name="refresh-cw" size={16} />
          </button>
        </header>

        <div className="th-hrc-toolbar" role="search">
          <label className="zrv-ir-field zrv-ir-field--search" htmlFor="th-catalog-search">
            <span>Search</span>
            <span className="zrv-ir-search">
              <OrvexaIcon name="search" size={16} />
              <input
                id="th-catalog-search"
                type="search"
                maxLength={100}
                placeholder="Title, skill, trainer, provider or location"
                value={q}
                onChange={(event) => {
                  setQ(event.target.value)
                  setPage(1)
                }}
              />
            </span>
          </label>
          <label className="zrv-ir-field" htmlFor="th-catalog-category">
            <span>Category</span>
            <select
              id="th-catalog-category"
              value={filters.category}
              onChange={(event) => setFilter({ category: event.target.value })}
            >
              <option value="">All categories</option>
              {(lookups.data?.categories ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="zrv-ir-field" htmlFor="th-catalog-delivery">
            <span>Delivery</span>
            <select
              id="th-catalog-delivery"
              value={filters.delivery}
              onChange={(event) => setFilter({ delivery: event.target.value })}
            >
              <option value="">All delivery modes</option>
              {Object.entries(DELIVERY_MODE_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div className="th-hrc-toggles" role="group" aria-label="Show">
            {SHOW.map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`zrv-hr-rp-toggle${filters.show === value ? ' zrv-hr-is-on' : ''}`}
                aria-pressed={filters.show === value}
                onClick={() => setFilter({ show: value })}
              >
                {label}
              </button>
            ))}
          </div>
          {filtered && (
            <button type="button" className="zrv-ir-btn th-hrc-clear" onClick={clear}>
              <OrvexaIcon name="rotate-ccw" size={15} />
              Clear
            </button>
          )}
        </div>

        <ResourceState
          resource={list}
          label="training catalog"
          loadingVariant="list"
          skeletonRows={4}
          isEmpty={() => false}
        >
          {() =>
            shown.length ? (
              <>
                <ul className="th-hrc-grid" aria-busy={list.refreshing || undefined}>
                  {shown.map((s, index) => (
                    <SessionCard
                      key={s.id}
                      session={s}
                      index={index}
                      category={categories.get(s.categoryId)?.name}
                      request={myRequests.get(s.id)}
                      onOpen={() => setSelectedId(s.id)}
                    />
                  ))}
                </ul>
                <ReportPager
                  page={current}
                  pages={pages}
                  total={rows.length}
                  label="Catalog pages"
                  onPage={setPage}
                />
              </>
            ) : (
              <Empty filtered={filtered} onClear={clear} />
            )
          }
        </ResourceState>
      </section>

      {open && (
        <CatalogDrawer
          key={open.id}
          session={open}
          today={today}
          me={me}
          request={myRequests.get(open.id) ?? null}
          onClose={closeDrawer}
        />
      )}
      {focusId && !open && outside.status === 'error' && (
        <p className="zrv-ir-error" role="alert">
          The linked session could not be found. It may have been removed.{' '}
          <button type="button" onClick={closeDrawer}>
            Dismiss
          </button>
        </p>
      )}
    </div>
  )
}

function Overview({ sessions, categories, ready, filters, onPick }) {
  const data = useMemo(() => {
    if (!ready) return null
    const byCategory = new Map()
    let seatsLeft = 0
    let full = 0
    let eligible = 0
    let waitlist = 0
    let checked = 0
    let gaps = 0
    for (const s of sessions) {
      byCategory.set(s.categoryId, (byCategory.get(s.categoryId) ?? 0) + 1)
      seatsLeft += s.seatsLeft ?? 0
      if (!s.seatsLeft) full += 1
      if (s.eligibility) checked += 1
      if (s.eligibility?.ok) eligible += 1
      if (s.eligibility?.ok && s.eligibility.willWaitlist) waitlist += 1
      if (isGap(s)) gaps += 1
    }
    return { byCategory, seatsLeft, full, eligible, waitlist, checked, gaps }
  }, [sessions, ready])
  const next = ready ? sessions[0] : undefined

  return (
    <section className="zrv-ir-overview" aria-label="Overview" aria-busy={!ready || undefined}>
      <div className="zrv-ir-overview__slot">
        <Card
          index={0}
          icon="graduation-cap"
          label="Upcoming sessions"
          theme="mint"
          aside={<Hint>{next && `Next ${fmtRange(next.startDate, next.endDate)}`}</Hint>}
        >
          <Hero value={data ? sessions.length : undefined} unit="open for requests" />
          {data && sessions.length > 0 ? (
            <Distribution
              total={sessions.length}
              all={() => onPick({ category: '' })}
              items={[...data.byCategory].map(([categoryId, count], index) => ({
                key: String(categoryId),
                label: categories.get(categoryId)?.name ?? 'Other',
                tone: TONES[index % TONES.length],
                count,
                active: filters.category === String(categoryId),
                onPick: () =>
                  onPick({
                    category: filters.category === String(categoryId) ? '' : String(categoryId),
                  }),
              }))}
            />
          ) : (
            <Foot>{data && 'New sessions appear here as soon as HR publishes them.'}</Foot>
          )}
        </Card>
      </div>
      <div className="zrv-ir-overview__slot">
        <Card index={1} icon="armchair" label="Open seats" theme="primary">
          <Hero value={data?.seatsLeft} unit="seats" />
          <Foot>
            {data &&
              (sessions.length
                ? `Across ${plural(sessions.length, 'session')}${data.full ? ` · ${data.full} full` : ''}`
                : 'No seats on offer right now')}
          </Foot>
        </Card>
      </div>
      <div className="zrv-ir-overview__slot">
        <Card index={2} icon="shield-check" label="Eligible for you" theme="amber">
          <Ring value={data?.eligible} of={data?.checked} restTone="draft" />
          <Foot>
            {data &&
              (data.checked
                ? `${data.eligible} of ${data.checked} sessions${data.waitlist ? ` · ${data.waitlist} on waitlist` : ''}`
                : 'Eligibility shows once sessions are listed')}
          </Foot>
        </Card>
      </div>
      <div className="zrv-ir-overview__slot">
        <Card index={3} icon="target" label="Close a skill gap" theme="primary">
          <Hero value={data?.gaps} unit={data?.gaps === 1 ? 'session' : 'sessions'} />
          {data && data.gaps > 0 ? (
            <button
              type="button"
              className="zrv-ir-btn th-hrc-card-link"
              aria-pressed={filters.show === 'gaps'}
              onClick={() => onPick({ show: filters.show === 'gaps' ? 'all' : 'gaps' })}
            >
              {filters.show === 'gaps' ? 'Show all sessions' : 'Show my gap sessions'}
            </button>
          ) : (
            <Foot>{data && 'No listed session closes a gap in your profile.'}</Foot>
          )}
        </Card>
      </div>
    </section>
  )
}

function SessionCard({ session: s, index, category, request, onOpen }) {
  const fit = FIT[fitOf(s)]
  return (
    <li className="th-hrc-tile" style={{ '--i': index }}>
      <button type="button" className="th-hrc-tile__hit" onClick={onOpen}>
        <span className="th-hrc-tile__top">
          <small>{[category, s.skillName].filter(Boolean).join(' · ')}</small>
          {request ? <Tone tone="ok">Requested</Tone> : <Tone tone={fit.tone}>{fit.label}</Tone>}
        </span>
        <b className="th-hrc-tile__title">{s.title}</b>
        <span className="th-hrc-tile__facts">
          <span>
            <OrvexaIcon name="calendar-days" size={14} />
            {fmtRange(s.startDate, s.endDate)} · {timeLabel(s)}
          </span>
          <span>
            <OrvexaIcon name="user" size={14} />
            {whoLabel(s)}
          </span>
          <span>
            <OrvexaIcon name="map-pin" size={14} />
            {deliveryLabel(s)}
            {s.location ? ` · ${s.location}` : ''}
          </span>
        </span>
        <span className="th-hrc-tile__foot">
          <SeatMeter session={s} />
          <span className="th-hrc-tile__type">{typeLabel(s)}</span>
        </span>
      </button>
    </li>
  )
}

function Empty({ filtered, onClear }) {
  return (
    <div className="th-hrc-empty" role="status">
      <span className="th-hrc-empty__icon" aria-hidden="true">
        <OrvexaIcon name={filtered ? 'search-x' : 'calendar-clock'} size={22} />
      </span>
      <b>{filtered ? 'No sessions match these filters' : 'No upcoming sessions yet'}</b>
      <p>
        {filtered
          ? 'Try another search or category, or clear the filters to see every session.'
          : 'HR has not published any upcoming training yet. You are notified when a session that matches your skill gaps opens.'}
      </p>
      <div className="th-hrc-empty__actions">
        {filtered ? (
          <button type="button" className="zrv-ir-btn" onClick={onClear}>
            <OrvexaIcon name="rotate-ccw" size={15} />
            Clear filters
          </button>
        ) : (
          <>
            <Link className="zrv-ir-btn" to={TH_PATHS.calendar}>
              <OrvexaIcon name="calendar-days" size={15} />
              Open the calendar
            </Link>
            <Link className="zrv-ir-btn" to={TH_PATHS.requests}>
              <OrvexaIcon name="list-checks" size={15} />
              My requests
            </Link>
          </>
        )}
      </div>
    </div>
  )
}
