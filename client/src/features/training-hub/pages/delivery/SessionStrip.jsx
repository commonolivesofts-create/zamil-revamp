import { useDeferredValue, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { fmtDate, plural } from '../../thFormat.js'
import { StatusPill } from './deliveryKit.jsx'
import EmptyState from '@/components/feedback/EmptyState.jsx'

/** More sessions than this and the picker offers a search. */
const SEARCH_FROM = 6

const dayOf = (iso) => (iso ? fmtDate(iso, { day: '2-digit' }) : '—')
const monthOf = (iso) => (iso ? fmtDate(iso, { month: 'short' }) : '')

/**
 * The trainer's sessions as HR session cards (attendance and exam builder): a date tile, the
 * title, time and learners, and a status pill. `status` returns a label, or `{ label, tone }`
 * with an HR pill tone (`ok`, `warn`, `bad`, `muted`).
 * @param {{ sessions: object[], selected: number | null, onSelect: (id: number) => void,
 *   status: (session: object) => string | { label: string, tone?: string } }} props
 */
export default function SessionStrip({ sessions, selected, onSelect, status }) {
  const [query, setQuery] = useState('')
  const needle = useDeferredValue(query.trim().toLowerCase())
  const shown = needle
    ? sessions.filter((s) =>
        `${s.title} ${s.skillName ?? ''} ${s.trainerName ?? ''}`.toLowerCase().includes(needle),
      )
    : sessions

  return (
    <section className="th-ds-sessions" aria-label="Training sessions">
      <div className="th-ds-sessions__bar">
        <h2 className="th-ds-sessions__title">
          Your sessions <small>{plural(sessions.length, 'session')}</small>
        </h2>
        {sessions.length > SEARCH_FROM && (
          <div className="zrv-hr-rp-search th-ds-sessions__search">
            <OrvexaIcon name="search" size={16} />
            <label className="zrv-hr-sr" htmlFor="th-session-search">
              Search sessions
            </label>
            <input
              id="th-session-search"
              type="search"
              maxLength={100}
              value={query}
              placeholder="Search by session, skill or trainer"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        )}
      </div>
      {shown.length ? (
        <div className="th-ds-sessions__list" role="group" aria-label="Choose a session">
          {shown.map((s) => {
            const raw = status(s)
            const pill = typeof raw === 'string' ? { label: raw, tone: 'muted' } : raw
            const on = selected === s.id
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                onClick={() => onSelect(s.id)}
                className={`th-ds-session${on ? ' is-selected' : ''}`}
              >
                <span className="th-ds-session__date" aria-hidden="true">
                  <b>{dayOf(s.startDate)}</b>
                  <small>{monthOf(s.startDate)}</small>
                </span>
                <span className="th-ds-session__body">
                  <b title={s.title}>{s.title}</b>
                  <small>
                    <span className="zrv-hr-sr">{fmtDate(s.startDate)}, </span>
                    {s.startTime ? `${s.startTime}–${s.endTime}` : 'Time not set'}
                    {typeof s.learners === 'number' && ` · ${plural(s.learners, 'learner')}`}
                  </small>
                  <StatusPill tone={pill.tone ?? 'muted'}>{pill.label}</StatusPill>
                </span>
              </button>
            )
          })}
        </div>
      ) : (
        <EmptyState
          kind="filtered"
          variant="compact"
          title={`No session matches “${query.trim()}”`}
          text="Check the spelling or try a different search."
        />
      )}
    </section>
  )
}
