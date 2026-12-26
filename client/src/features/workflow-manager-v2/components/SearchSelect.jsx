import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import EmptyState from '@/components/feedback/EmptyState.jsx'

/**
 * Searchable, keyboard-friendly dropdown used by the designer wherever a long list of choices
 * is picked (form values, roles, templates, condition fields and operators). The open panel is
 * portalled to the document body so it always sits above cards, toolbars and the sticky sidebar.
 */
export default function SearchSelect({ value, onChange, options, placeholder = 'Choose…', disabled, ariaLabel, path, id, className = '', searchable = true }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [rect, setRect] = useState(null)
  const root = useRef(null)
  const button = useRef(null)
  const panel = useRef(null)
  const search = useRef(null)
  const listId = useId()
  const items = useMemo(
    () => options.map((option) => (Array.isArray(option) ? { value: option[0], label: option[1] } : option)),
    [options],
  )
  const selected = items.find((option) => String(option.value) === String(value))
  const shown = query ? items.filter((option) => option.label.toLowerCase().includes(query.toLowerCase())) : items

  const close = () => {
    setOpen(false)
    setQuery('')
    setActive(0)
  }
  const openMenu = () => {
    if (button.current) setRect(button.current.getBoundingClientRect())
    setOpen(true)
  }
  const commit = (option) => {
    onChange(option.value)
    close()
  }

  useEffect(() => {
    if (!open) return undefined
    search.current?.focus()
    const dismiss = (event) => {
      if (!root.current?.contains(event.target) && !panel.current?.contains(event.target)) close()
    }
    // Keep the panel open while it or the page scrolls; follow the anchor instead of closing.
    const reposition = (event) => {
      if (event?.target && panel.current?.contains(event.target)) return
      if (!button.current) return
      const next = button.current.getBoundingClientRect()
      setRect((current) =>
        current && Math.abs(current.top - next.top) < 1 && Math.abs(current.left - next.left) < 1 ? current : next,
      )
    }
    document.addEventListener('pointerdown', dismiss)
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
    }
  }, [open])

  const onSearchKey = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((index) => Math.min(index + 1, shown.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter' && shown[active]) {
      event.preventDefault()
      commit(shown[active])
    } else if (event.key === 'Escape') {
      close()
    }
  }

  return (
    <div ref={root} className={`zrv-wf2-select${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`} data-wf2-path={path}>
      <button
        ref={button}
        type="button"
        id={id}
        className="zrv-wf2-select__button"
        title={selected?.label ?? placeholder}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            openMenu()
          }
        }}
      >
        <span className={selected ? '' : 'is-empty'}>{selected?.label ?? placeholder}</span>
        <OrvexaIcon name="chevron-down" className="size-4" />
      </button>
      {open && rect && typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panel}
            className="zrv-wf2-select__panel"
            style={{ position: 'fixed', top: rect.bottom + 4, left: Math.min(rect.left, window.innerWidth - Math.max(rect.width, 200) - 12), right: 'auto', width: Math.max(rect.width, 200) }}
          >
            {searchable && items.length > 5 && (
              <div className="zrv-wf2-select__search">
                <OrvexaIcon name="search" className="size-4" />
                <input ref={search} value={query} placeholder="Search…" aria-label={`Search ${ariaLabel ?? 'choices'}`} onChange={(event) => { setQuery(event.target.value); setActive(0) }} onKeyDown={onSearchKey} />
              </div>
            )}
            <ul id={listId} role="listbox" aria-label={ariaLabel}>
              {shown.map((option, index) => (
                <li key={String(option.value)}>
                  <button type="button" role="option" aria-selected={String(option.value) === String(value)} className={index === active ? 'is-active' : ''} disabled={option.disabled} onMouseEnter={() => setActive(index)} onClick={() => commit(option)}>
                    {option.label}
                    {String(option.value) === String(value) && <OrvexaIcon name="check" className="size-4" />}
                  </button>
                </li>
              ))}
              {!shown.length && <li role="presentation"><EmptyState kind="filtered" variant="inline" title="No matches" role={null} /></li>}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  )
}
