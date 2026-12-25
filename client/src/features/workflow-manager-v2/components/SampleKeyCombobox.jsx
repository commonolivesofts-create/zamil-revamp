import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import EmptyState from '@/components/feedback/EmptyState.jsx'

// One input for both jobs: type a key or pick a recent record from the same dropdown.
// Shared by the data-mapping preview and the workflow "Who would approve?" preview.
export default function SampleKeyCombobox({
  samples,
  loading,
  value,
  onChange,
  onPick,
  disabled,
  keyColumns,
}) {
  const [open, setOpen] = useState(false)
  const [rect, setRect] = useState(null)
  const [active, setActive] = useState(0)
  const root = useRef(null)
  const input = useRef(null)
  const panel = useRef(null)
  const term = value.trim().toLowerCase()
  const shown = term
    ? samples.filter((sample) =>
        `${sample.reference ?? ''} ${Object.values(sample.key).join(' ')}`
          .toLowerCase()
          .includes(term),
      )
    : samples

  const close = () => {
    setOpen(false)
    setActive(0)
  }
  const openPanel = () => {
    if (input.current) setRect(input.current.getBoundingClientRect())
    setOpen(true)
  }
  useEffect(() => {
    if (!open) return undefined
    const dismiss = (event) => {
      if (!root.current?.contains(event.target) && !panel.current?.contains(event.target)) close()
    }
    const onKey = (event) => {
      if (event.key === 'Escape') close()
    }
    const reposition = (event) => {
      if (event?.target && panel.current?.contains(event.target)) return
      if (!input.current) return
      const next = input.current.getBoundingClientRect()
      setRect((current) => (current && Math.abs(current.top - next.top) < 1 ? current : next))
    }
    document.addEventListener('pointerdown', dismiss)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
    }
  }, [open])

  return (
    <div className="zrv-wf2-keycombo" ref={root}>
      <div className="zrv-wf2-keycombo__input" onClick={() => input.current?.focus()}>
        <OrvexaIcon name="search" className="size-4" />
        <input
          ref={input}
          className="ux-input"
          value={value}
          disabled={disabled}
          placeholder={
            keyColumns.length > 1
              ? 'Type key values, separated by /'
              : 'Type a key or choose a recent record'
          }
          aria-label="Record key or recent record"
          onFocus={openPanel}
          onChange={(event) => {
            onChange(event.target.value)
            setActive(0)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setActive((n) => Math.min(n + 1, shown.length - 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setActive((n) => Math.max(n - 1, 0))
            } else if (event.key === 'Enter' && open && shown[active]) {
              event.preventDefault()
              onPick(shown[active])
              close()
            }
          }}
        />
        {loading && <span className="zrv-wf2-picker__spin" />}
        <OrvexaIcon name="chevron-down" className="size-4" />
      </div>
      {open &&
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
            <div className="zrv-wf2-epick__body">
              {loading && (
                <p className="zrv-wf2-epick__status">
                  <span className="zrv-wf2-picker__spin" /> Loading recent records…
                </p>
              )}
              {!loading && !shown.length && (
                term ? (
                  <p className="zrv-admin-hint">{`Use “${value}” as the key.`}</p>
                ) : (
                  <EmptyState variant="inline" title="No recent records found" />
                )
              )}
              {shown.map((sample, index) => (
                <button
                  key={index}
                  type="button"
                  className={`zrv-wf2-keycombo__option${index === active ? ' is-active' : ''}`}
                  onClick={() => {
                    onPick(sample)
                    close()
                  }}
                >
                  <span className="zrv-wf2-picker__avatar" aria-hidden="true">
                    {String(sample.reference ?? '?').slice(0, 1)}
                  </span>
                  <span className="zrv-wf2-picker__text">
                    <b>{sample.reference ?? Object.values(sample.key).join(' / ')}</b>
                    <small>{Object.values(sample.key).join(' / ')}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
