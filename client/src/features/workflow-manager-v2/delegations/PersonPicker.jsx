import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { wf2Service } from '../wf2Service.js'

// Picks a person with an active application account (only they can act on tasks). Searches on
// demand (button or Enter) by name or exact employee number.
export default function PersonPicker({ id, label, admin, value, onChange, disabled, error, hint }) {
  const [search, setSearch] = useState('')
  const [state, setState] = useState({ pending: false, people: null, error: null })

  const run = async () => {
    if (search.trim().length < 2) return
    setState({ pending: true, people: null, error: null })
    try {
      setState({ pending: false, people: await wf2Service.searchDelegationPeople(admin, search.trim()), error: null })
    } catch (failure) {
      setState({ pending: false, people: null, error: failure.message })
    }
  }

  return (
    <div className="field zrv-admin-field">
      <label htmlFor={id}>{label}</label>
      {value ? (
        <div className="zrv-wf2-person">
          <OrvexaIcon name="user" className="size-4" />
          <span>
            <b>{value.fullName ?? `User ${value.userId}`}</b>
            {value.employeeNumber && <small className="zrv-admin-sub"> {value.employeeNumber}{value.jobTitle ? ` · ${value.jobTitle}` : ''}</small>}
          </span>
          {!disabled && (
            <button type="button" className="btn-secondary" onClick={() => onChange(null)}>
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
              aria-describedby={error ? `${id}-error` : undefined}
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
                    <button type="button" onClick={() => { onChange(p); setState({ pending: false, people: null, error: null }); setSearch('') }}>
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
      {hint && !error && <small className="zrv-admin-hint">{hint}</small>}
      {error && <small id={`${id}-error`} className="zrv-auth-field-error">{error}</small>}
    </div>
  )
}
