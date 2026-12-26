import { useEffect, useId, useMemo, useRef, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { TYPE_LABELS, filterColumns } from '../wf2MappingModel.js'
import EmptyState from '@/components/feedback/EmptyState.jsx'

// Column building blocks of the mapping editor: a type badge, a searchable column picker that
// shows business name, Oracle name, type and key, and selectable column cards for the record key.

const TYPE_ICONS = { STRING: 'type', NUMBER: 'hash', DATE: 'calendar' }

export function TypeBadge({ type, dataType }) {
  return (
    <span className="zrv-wf2-type" data-type={type ?? 'OTHER'} title={dataType}>
      <OrvexaIcon name={TYPE_ICONS[type] ?? 'circle-help'} />
      {TYPE_LABELS[type] ?? 'Other'}
    </span>
  )
}

/**
 * Searchable column picker (same props as the former <select>): the button shows the chosen
 * column; the panel lists columns with name, type and key marker and filters as you type.
 */
// Module-level defaults keep the same identity on every render, so `allowed` stays memoized.
const ANY_COLUMN = () => true
const NO_KEY_COLUMNS = []

export function ColumnSelect({ id, label, columns, value, onChange, disabled, filter = ANY_COLUMN, placeholder = 'Choose a column', keyColumns = NO_KEY_COLUMNS }) {
  const autoId = useId()
  const buttonId = id ?? autoId
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const root = useRef(null)
  const search = useRef(null)
  const allowed = useMemo(() => columns.filter(filter), [columns, filter])
  const shown = useMemo(() => filterColumns(allowed, text), [allowed, text])
  const chosen = columns.find((c) => c.name === value)
  const keys = new Set(keyColumns)

  useEffect(() => {
    if (!open) return undefined
    search.current?.focus()
    const close = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const pick = (name) => {
    onChange(name)
    setOpen(false)
    setText('')
    document.getElementById(buttonId)?.focus()
  }

  return (
    <div className={`zrv-wf2-colsel${open ? ' is-open' : ''}`} ref={root}>
      <button
        id={buttonId}
        type="button"
        className="zrv-wf2-colsel__button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label ? `${label}: ${chosen ? chosen.label : value || placeholder}` : undefined}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
      >
        {chosen ? (
          <>
            <span className="zrv-wf2-colsel__value">
              <b>{chosen.label}</b>
              <small className="zrv-wf2-code">{chosen.name}</small>
            </span>
            <TypeBadge type={chosen.type} dataType={chosen.dataType} />
          </>
        ) : value ? (
          <span className="zrv-wf2-colsel__value is-missing">
            <b>{value}</b>
            <small>Not found in this table or view</small>
          </span>
        ) : (
          <span className="zrv-wf2-colsel__placeholder">{placeholder}</span>
        )}
        <OrvexaIcon name="chevrons-up-down" className="size-4 zrv-wf2-colsel__chev" />
      </button>
      {open && (
        <div className="zrv-wf2-colsel__panel">
          <div className="zrv-wf2-search__box">
            <OrvexaIcon name="search" className="size-4" />
            <input
              ref={search}
              aria-label="Search columns"
              placeholder={`Search ${allowed.length} columns`}
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                setActive(0)
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setActive((n) => Math.min(n + 1, shown.length - 1))
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setActive((n) => Math.max(n - 1, 0))
                } else if (e.key === 'Enter' && shown[active]) {
                  e.preventDefault()
                  pick(shown[active].name)
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  setOpen(false)
                  document.getElementById(buttonId)?.focus()
                }
              }}
            />
          </div>
          <ul role="listbox" aria-label={label ?? 'Columns'} className="zrv-wf2-colsel__list">
            {value && (
              <li role="option" aria-selected={false} className="zrv-wf2-colsel__clear" onClick={() => pick('')}>
                <OrvexaIcon name="x" className="size-4" /> Clear choice
              </li>
            )}
            {shown.map((column, index) => (
              <li
                key={column.name}
                role="option"
                aria-selected={column.name === value}
                className={`zrv-wf2-colsel__opt${index === active ? ' is-active' : ''}`}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(column.name)}
              >
                <span className="zrv-wf2-colsel__value">
                  <b>
                    {column.label}
                    {keys.has(column.name) && (
                      <span className="zrv-wf2-keymark" title="Record key">
                        <OrvexaIcon name="key-round" />
                      </span>
                    )}
                  </b>
                  <small className="zrv-wf2-code">{column.name}</small>
                </span>
                <TypeBadge type={column.type} dataType={column.dataType} />
                {column.name === value && <OrvexaIcon name="check" className="size-4 zrv-wf2-colsel__tick" />}
              </li>
            ))}
            {!shown.length && <li role="presentation"><EmptyState kind="filtered" variant="inline" title={`No column matches “${text}”`} role={null} /></li>}
          </ul>
        </div>
      )}
    </div>
  )
}

/** Record key: selectable column cards (up to `max`), with a search box for long tables. */
export function KeyColumns({ columns, value, onChange, disabled, max = 5, enforced = [] }) {
  const [text, setText] = useState('')
  const selected = new Set(value)
  const enforcedColumns = new Set(enforced.flatMap((k) => k.columns))
  const shown = filterColumns(columns, text)
  return (
    <div className="zrv-wf2-keys">
      {columns.length > 12 && (
        <div className="zrv-wf2-search__box zrv-wf2-keys__search">
          <OrvexaIcon name="search" className="size-4" />
          <input aria-label="Search key columns" placeholder={`Search ${columns.length} columns`} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
      )}
      <div className="zrv-wf2-keys__grid" role="group" aria-label="Key columns">
        {shown.map((column) => {
          const on = selected.has(column.name)
          return (
            <label key={column.name} className={`zrv-wf2-keycard${on ? ' is-on' : ''}`}>
              <input
                type="checkbox"
                checked={on}
                disabled={disabled || (!on && selected.size >= max)}
                onChange={() => onChange(on ? value.filter((k) => k !== column.name) : [...value, column.name])}
              />
              <span className="zrv-wf2-keycard__pick" aria-hidden="true">
                {on ? value.indexOf(column.name) + 1 : ''}
              </span>
              <span className="zrv-wf2-keycard__text">
                <b>{column.label}</b>
                <small className="zrv-wf2-code">{column.name}</small>
              </span>
              <span className="zrv-wf2-keycard__meta">
                {enforcedColumns.has(column.name) && <span className="zrv-wf2-keycard__db">DB key</span>}
                <TypeBadge type={column.type} dataType={column.dataType} />
              </span>
            </label>
          )
        })}
        {!shown.length && <EmptyState kind="filtered" variant="compact" title={`No column matches “${text}”`} />}
      </div>
    </div>
  )
}
