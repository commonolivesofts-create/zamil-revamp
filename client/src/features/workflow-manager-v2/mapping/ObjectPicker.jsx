import { useId, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { wf2Service } from '../wf2Service.js'

const SEARCH = /^[A-Z0-9_$#]*$/

// Search the approved Oracle tables/views (XXZP, never application tables) and pick one.
export default function ObjectPicker({ label, value, onChange, disabled = false }) {
  const id = useId()
  const [open, setOpen] = useState(!value)
  const [text, setText] = useState('')
  const [term, setTerm] = useState(null)
  const results = useResource(open && term !== null ? `wf2-objects:${term}` : null, (signal) =>
    wf2Service.listSourceObjects(term, { signal }),
  )
  const cleaned = text.trim().toUpperCase().replace(/\s+/g, '_')
  const invalid = !SEARCH.test(cleaned)

  if (!open) {
    return (
      <div className="zrv-wf2-picked">
        <span className="zrv-wf2-picked__label">{label}</span>
        <span className="zrv-wf2-code">{value}</span>
        {!disabled && (
          <button type="button" className="zrv-admin-link" onClick={() => setOpen(true)}>
            Change<span className="sr-only"> {label}</span>
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="zrv-wf2-picker">
      <label htmlFor={id}>{label}</label>
      <div className="zrv-wf2-picker__search">
        <input
          id={id}
          className="ux-input"
          value={text}
          placeholder="Table or view name, e.g. REQUISITION"
          maxLength={128}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              if (!invalid) setTerm(cleaned)
            }
          }}
        />
        <button type="button" className="btn-secondary" disabled={disabled || invalid} onClick={() => setTerm(cleaned)}>
          <OrvexaIcon name="search" className="size-4" /> Find
        </button>
        {value && (
          <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
            Keep {value}
          </button>
        )}
      </div>
      {invalid && <small className="zrv-auth-field-error">Use letters, digits and underscores only.</small>}
      {results.status === 'loading' && <p className="zrv-admin-hint">Searching…</p>}
      {results.status === 'error' && (
        <p className="zrv-auth-field-error" role="alert">The search failed. Try again.</p>
      )}
      {results.status === 'ready' &&
        (results.data.length ? (
          <ul className="zrv-wf2-picker__results" aria-label={`${label} results`}>
            {results.data.map((object) => (
              <li key={object.objectName}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(object.objectName)
                    setOpen(false)
                  }}
                >
                  <span className="zrv-wf2-code">{object.objectName}</span>
                  <small>{object.objectType === 'VIEW' ? 'View' : 'Table'}{object.comments ? ` · ${object.comments}` : ''}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="zrv-admin-hint" role="status">No approved table or view matches.</p>
        ))}
    </div>
  )
}
