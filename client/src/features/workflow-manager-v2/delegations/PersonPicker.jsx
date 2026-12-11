import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { describeWf2Failure } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'

// Picks a person with an active application account (only they can act on tasks). The search
// panel opens at the top layer, so no results list pushes the form around. `search` may replace
// the default delegation people search, e.g. for task transfers.
export default function PersonPicker({
  id,
  label,
  admin,
  value,
  onChange,
  disabled,
  error,
  hint,
  search: searchPeople,
}) {
  const [open, setOpen] = useState(false)
  const [rect, setRect] = useState(null)
  const [text, setText] = useState('')
  const [state, setState] = useState({ status: 'idle', people: [], error: null })
  const trigger = useRef(null)
  const panel = useRef(null)
  const input = useRef(null)
  const sequence = useRef(0)

  const close = () => {
    setOpen(false)
    setText('')
    setState({ status: 'idle', people: [], error: null })
  }
  const openPanel = () => {
    if (trigger.current) setRect(trigger.current.getBoundingClientRect())
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return undefined
    input.current?.focus()
    const dismiss = (event) => {
      if (!trigger.current?.contains(event.target) && !panel.current?.contains(event.target))
        close()
    }
    const onKey = (event) => {
      if (event.key === 'Escape') close()
    }
    // Measured at most once per frame (scroll fires far more often), from passive listeners.
    let frame = 0
    const measure = () => {
      frame = 0
      if (!trigger.current) return
      const next = trigger.current.getBoundingClientRect()
      setRect((current) =>
        current && Math.abs(current.top - next.top) < 1 && Math.abs(current.left - next.left) < 1
          ? current
          : next,
      )
    }
    const reposition = (event) => {
      if (event?.target && panel.current?.contains(event.target)) return
      if (!frame) frame = requestAnimationFrame(measure)
    }
    const listen = { capture: true, passive: true }
    document.addEventListener('pointerdown', dismiss)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', reposition, listen)
    window.addEventListener('resize', reposition, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', reposition, listen)
      window.removeEventListener('resize', reposition, { passive: true })
    }
  }, [open])

  // Search as you type; a late response never replaces the newest query.
  useEffect(() => {
    if (!open) return undefined
    const term = text.trim()
    if (term.length < 2) {
      sequence.current += 1
      return undefined
    }
    const request = ++sequence.current
    // A newer query cancels the request of the one it replaces.
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setState({ status: 'pending', people: [], error: null })
      try {
        const people = await (searchPeople
          ? searchPeople(term, { signal: controller.signal })
          : wf2Service.searchDelegationPeople(admin, term, { signal: controller.signal }))
        if (request === sequence.current) setState({ status: 'ready', people, error: null })
      } catch (failure) {
        if (request === sequence.current)
          setState({ status: 'error', people: [], error: describeWf2Failure(failure).message })
      }
    }, 300)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [open, text, admin, searchPeople])

  return (
    <div className="field zrv-admin-field">
      <label htmlFor={id}>{label}</label>
      {value ? (
        <div className="zrv-wf2-person">
          <span className="zrv-wf2-person__avatar" aria-hidden="true">
            {(value.fullName ?? '?').slice(0, 1)}
          </span>
          <span className="zrv-wf2-person__text">
            <b>{value.fullName ?? `User ${value.userId}`}</b>
            <small>{[value.employeeNumber, value.jobTitle].filter(Boolean).join(' · ')}</small>
          </span>
          {!disabled && (
            <button
              id={id}
              type="button"
              className="zrv-wf2-person__change"
              aria-label={`Change ${label}`}
              title="Change person"
              onClick={() => {
                onChange(null)
                requestAnimationFrame(() => document.getElementById(id)?.focus())
              }}
            >
              <OrvexaIcon name="repeat" className="size-4" />
            </button>
          )}
        </div>
      ) : (
        <button
          ref={trigger}
          id={id}
          type="button"
          className="zrv-wf2-epick__trigger"
          disabled={disabled}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          onClick={() => (open ? close() : openPanel())}
        >
          <OrvexaIcon name="user-plus" className="size-4" /> Choose a person
        </button>
      )}
      {!value &&
        open &&
        rect &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panel}
            className="zrv-wf2-epick__panel"
            style={{
              position: 'fixed',
              top: rect.bottom + 6,
              left: Math.min(rect.left, window.innerWidth - 350),
              width: Math.max(rect.width, 340),
            }}
          >
            <div className="zrv-wf2-epick__head">
              <OrvexaIcon name="search" className="size-4" />
              <input
                ref={input}
                value={text}
                aria-label={`Search ${label}`}
                placeholder="Search by name or employee number…"
                maxLength={100}
                onChange={(event) => {
                  setText(event.target.value)
                  if (event.target.value.trim().length < 2)
                    setState({ status: 'idle', people: [], error: null })
                }}
              />
              <button
                type="button"
                className="zrv-wf2-epick__close"
                aria-label="Close person search"
                title="Close"
                onClick={close}
              >
                <OrvexaIcon name="x" className="size-4" />
              </button>
            </div>
            <div className="zrv-wf2-epick__body">
              {text.trim().length < 2 && (
                <p className="zrv-admin-hint">Type at least two characters to find a person.</p>
              )}
              {state.status === 'pending' && (
                <p className="zrv-wf2-epick__status">
                  <span className="zrv-wf2-picker__spin" /> Searching…
                </p>
              )}
              {state.status === 'error' && (
                <p className="zrv-auth-field-error" role="alert">
                  {state.error}
                </p>
              )}
              {state.status === 'ready' && !state.people.length && (
                <p className="zrv-admin-hint">
                  Nobody found with an active account. Only people who can sign in can act on tasks.
                </p>
              )}
              {state.status === 'ready' && state.people.length > 0 && (
                <ul className="zrv-wf2-epick__results" aria-label={`${label} results`}>
                  {state.people.map((person) => (
                    <li key={person.userId}>
                      <button
                        type="button"
                        onClick={() => {
                          onChange(person)
                          close()
                        }}
                      >
                        <span className="zrv-wf2-picker__avatar" aria-hidden="true">
                          {(person.fullName ?? '?').slice(0, 1)}
                        </span>
                        <span className="zrv-wf2-picker__text">
                          <b>{person.fullName ?? person.employeeNumber}</b>
                          <small>
                            {[person.employeeNumber, person.jobTitle, person.department]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                        </span>
                        <OrvexaIcon name="plus" className="zrv-wf2-picker__pick" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>,
          document.body,
        )}
      {hint && !error && (
        <small id={`${id}-hint`} className="zrv-admin-hint">
          {hint}
        </small>
      )}
      {error && (
        <small id={`${id}-error`} className="zrv-auth-field-error">
          {error}
        </small>
      )}
    </div>
  )
}
