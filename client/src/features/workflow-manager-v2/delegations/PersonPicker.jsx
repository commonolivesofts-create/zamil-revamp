import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { describeWf2Failure } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'

// Picks a person with an active application account (only they can act on tasks). Searches on
// demand (button or Enter) by name or exact employee number.
// `search(text)` may replace the default (delegation) people search, e.g. for task transfers.
export default function PersonPicker({ id, label, admin, value, onChange, disabled, error, hint, search: searchPeople }) {
  const [search, setSearch] = useState('')
  const [state, setState] = useState({ pending: false, people: null, error: null })

  // The search box and the chosen person swap places; keep keyboard focus on whichever is shown.
  const refocus = () => requestAnimationFrame(() => document.getElementById(id)?.focus())
  const run = async () => {
    if (search.trim().length < 2) return
    setState({ pending: true, people: null, error: null })
    try {
      setState({ pending: false, people: await (searchPeople ? searchPeople(search.trim()) : wf2Service.searchDelegationPeople(admin, search.trim())), error: null })
    } catch (failure) {
      setState({ pending: false, people: null, error: describeWf2Failure(failure).message })
    }
  }

  return (
    <div className="field zrv-admin-field">
      <label htmlFor={id}>{label}</label>
      {value ? (
        <div className="zrv-wf2-person">
          <OrvexaIcon name="user" className="size-4" />
          <span id={`${id}-chosen`}>
            <b>{value.fullName ?? `User ${value.userId}`}</b>
            {value.employeeNumber && <small className="zrv-admin-sub"> {value.employeeNumber}{value.jobTitle ? ` · ${value.jobTitle}` : ''}</small>}
          </span>
          {!disabled && (
            <button id={id} type="button" className="btn-secondary" aria-describedby={`${id}-chosen`} onClick={() => { onChange(null); refocus() }}>
              Change<span className="sr-only"> {label}</span>
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="zrv-wf2-rule__add">
            <input
              id={id}
              className="ux-input"
              maxLength={100}
              placeholder="Name or employee number"
              value={search}
              disabled={disabled}
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  run()
                }
              }}
            />
            <button type="button" className="btn-secondary" disabled={disabled || state.pending || search.trim().length < 2} onClick={run}>
              <OrvexaIcon name="search" className="size-4" /> {state.pending ? 'Searching…' : 'Search'}
            </button>
          </div>
          {state.error && <small className="zrv-auth-field-error" role="alert">{state.error}</small>}
          {state.people && (
            state.people.length ? (
              <ul className="zrv-wf2-people" aria-label={`${label} results`}>
                {state.people.map((p) => (
                  <li key={p.userId}>
                    <button type="button" onClick={() => { onChange(p); setState({ pending: false, people: null, error: null }); setSearch(''); refocus() }}>
                      <b>{p.fullName ?? p.employeeNumber}</b>
                      <small className="zrv-admin-sub">{[p.employeeNumber, p.jobTitle, p.department].filter(Boolean).join(' · ')}</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <small className="zrv-admin-hint">Nobody found with an active account. Only people who can sign in can act on tasks.</small>
            )
          )}
        </>
      )}
      {hint && !error && <small id={`${id}-hint`} className="zrv-admin-hint">{hint}</small>}
      {error && <small id={`${id}-error`} className="zrv-auth-field-error">{error}</small>}
    </div>
  )
}
