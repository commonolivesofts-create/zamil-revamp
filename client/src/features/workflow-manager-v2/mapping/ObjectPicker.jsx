import { useEffect, useId, useMemo, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { formKeywords, rankObjects } from '../wf2MappingModel.js'
import { wf2Service } from '../wf2Service.js'

const SEARCH = /^[A-Z0-9_$#]*$/
const clean = (text) => text.trim().toUpperCase().replace(/\s+/g, '_')

/** The object name with every matched keyword (or the typed text) highlighted. */
function Highlighted({ name, words }) {
  const parts = []
  let rest = name
  const pattern = words.filter(Boolean).sort((a, b) => b.length - a.length)
  while (rest) {
    const hits = pattern.map((word) => [word, rest.indexOf(word)]).filter(([, at]) => at >= 0)
    if (!hits.length) {
      parts.push(rest)
      break
    }
    const [word, at] = hits.sort((a, b) => a[1] - b[1] || b[0].length - a[0].length)[0]
    if (at > 0) parts.push(rest.slice(0, at))
    parts.push(<mark key={parts.length}>{word}</mark>)
    rest = rest.slice(at + word.length)
  }
  return <>{parts}</>
}

/**
 * Pick an approved Oracle table or view (XXZP; never application tables). It searches as you
 * type; with nothing typed it suggests the objects whose name or description matches the form
 * (`form` code and name), best match first. The chosen object shows as a summary card with its
 * type, column count and key (`detail`, when loaded).
 */
export default function ObjectPicker({ label, value, onChange, disabled = false, form, detail }) {
  const id = useId()
  const keywords = useMemo(() => formKeywords(form), [form])
  const suggestion = keywords[0] ?? ''
  const [open, setOpen] = useState(!value)
  const [text, setText] = useState('')
  const [term, setTerm] = useState(suggestion)
  const [active, setActive] = useState(0)
  const typed = clean(text)
  const invalid = !SEARCH.test(typed)

  // Search shortly after typing stops; an empty box goes back to the suggestions.
  useEffect(() => {
    if (invalid) return undefined
    const timer = window.setTimeout(() => setTerm(typed || suggestion), typed ? 250 : 0)
    return () => window.clearTimeout(timer)
  }, [typed, invalid, suggestion])

  const results = useResource(open ? `wf2-objects:${term}` : null, (signal) => wf2Service.listSourceObjects(term, { signal }))
  const ranked = useMemo(() => rankObjects(results.data ?? [], keywords), [results.data, keywords])
  const best = ranked[0]?.match.score ?? 0
  const highlight = typed ? [typed, ...keywords] : keywords
  const choose = (object) => {
    onChange(object.objectName)
    setOpen(false)
    setText('')
  }

  if (!open) {
    return (
      <div className="zrv-wf2-objcard">
        <span className="zrv-wf2-objcard__icon" aria-hidden="true">
          <OrvexaIcon name={detail?.objectType === 'VIEW' ? 'eye' : 'table-2'} />
        </span>
        <div className="zrv-wf2-objcard__text">
          <span className="zrv-wf2-objcard__label">{label}</span>
          <b className="zrv-wf2-code">{value}</b>
          {detail && (
            <small>
              {detail.objectType === 'VIEW' ? 'View' : 'Table'} · {detail.columns.length} columns
              {detail.uniqueKeys?.[0] ? ` · key ${detail.uniqueKeys[0].columns.join(' + ')}` : ''}
            </small>
          )}
        </div>
        {!disabled && (
          <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
            <OrvexaIcon name="replace" className="size-4" /> Change<span className="sr-only"> {label}</span>
          </button>
        )}
      </div>
    )
  }

  const listId = `${id}-list`
  return (
    <div className="zrv-wf2-objpick">
      <div className="zrv-wf2-objpick__head">
        <label htmlFor={id} className="zrv-wf2-lf__label">
          {label}
          <span className="zrv-wf2-lf__req" aria-hidden="true">
            *
          </span>
        </label>
        {value && (
          <button type="button" className="zrv-admin-link" onClick={() => setOpen(false)}>
            Keep {value}
          </button>
        )}
      </div>
      <div className="zrv-wf2-search__box zrv-wf2-objpick__box" data-invalid={invalid ? 'true' : undefined}>
        <OrvexaIcon name="search" className="size-4" />
        <input
          id={id}
          role="combobox"
          aria-expanded={ranked.length > 0}
          aria-controls={listId}
          aria-activedescendant={ranked.length ? `${id}-o${active}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          value={text}
          placeholder={suggestion ? `Search tables and views — showing matches for “${suggestion}”` : 'Search tables and views by name'}
          maxLength={128}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          onChange={(event) => {
            setText(event.target.value)
            setActive(0)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && ranked.length) {
              event.preventDefault()
              setActive((n) => (n + 1) % ranked.length)
            } else if (event.key === 'ArrowUp' && ranked.length) {
              event.preventDefault()
              setActive((n) => (n - 1 + ranked.length) % ranked.length)
            } else if (event.key === 'Enter') {
              event.preventDefault()
              if (ranked[active]) choose(ranked[active])
            }
          }}
        />
        {results.status === 'loading' && <span className="zrv-wf2-spinner" aria-hidden="true" />}
      </div>
      {invalid && <small className="zrv-wf2-lf__error">Use letters, digits and underscores only.</small>}
      <p className="zrv-wf2-objpick__status" role="status">
        {results.status === 'error'
          ? 'The search failed. Change the text to try again.'
          : results.status === 'ready'
            ? ranked.length
              ? `${ranked.length}${ranked.length === 50 ? '+' : ''} ${typed ? `matching “${typed}”` : suggestion ? `suggested for ${form?.formName ?? 'this form'}` : 'tables and views'}`
              : typed
                ? `No approved table or view contains “${typed}”.`
                : 'No suggestion for this form — type part of the table or view name.'
            : 'Searching…'}
      </p>
      {ranked.length > 0 && (
        <ul id={listId} role="listbox" aria-label={`${label} results`} className="zrv-wf2-objpick__list">
          {ranked.map((object, index) => (
            <li
              key={object.objectName}
              id={`${id}-o${index}`}
              role="option"
              aria-selected={index === active}
              className={`zrv-wf2-objpick__opt${object.objectName === value ? ' is-current' : ''}`}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(object)}
            >
              <span className="zrv-wf2-objpick__type" data-type={object.objectType}>
                <OrvexaIcon name={object.objectType === 'VIEW' ? 'eye' : 'table-2'} />
                {object.objectType === 'VIEW' ? 'View' : 'Table'}
              </span>
              <span className="zrv-wf2-objpick__name">
                <b className="zrv-wf2-code">
                  <Highlighted name={object.objectName} words={highlight} />
                </b>
                {object.comments && <small>{object.comments}</small>}
              </span>
              {object.match.score > 0 && (
                <span className={`zrv-wf2-objpick__match${object.match.score === best ? ' is-best' : ''}`}>
                  {object.match.score === best ? 'Best match' : `Matches ${object.match.matched[0]}`}
                </span>
              )}
              {object.objectName === value && <span className="zrv-wf2-objpick__match">Current</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
