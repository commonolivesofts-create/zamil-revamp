import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { toast as defaultStore } from './toastStore.js'
import './Toaster.css'

const ICONS = { success: 'circle-check', info: 'info', warning: 'triangle-alert', error: 'circle-alert' }

// Renders the global toasts in the top-right corner (top-centre on phones). Mounted once at the
// application root. Errors are announced as alerts, the others politely; hovering or focusing a
// toast pauses its timer.
export default function Toaster({ store = defaultStore }) {
  const toasts = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  if (typeof document === 'undefined') return null
  return createPortal(<ToastStack toasts={toasts} onDismiss={store.dismiss} />, document.body)
}

/** The visible stack (also used on its own by visual checks). */
export function ToastStack({ toasts, onDismiss }) {
  return (
    <section className="zrv-toaster" aria-label="Notifications">
      <ol className="zrv-toaster__list">
        {toasts.map((item) => (
          <ToastItem key={item.id} toast={item} onDismiss={() => onDismiss(item.id)} />
        ))}
      </ol>
    </section>
  )
}

function ToastItem({ toast, onDismiss }) {
  const [paused, setPaused] = useState(false)
  const remaining = useRef(toast.duration)
  const startedAt = useRef(0)
  const dismissRef = useRef(onDismiss)
  useEffect(() => {
    dismissRef.current = onDismiss
  }, [onDismiss])

  // A refreshed duplicate (new version) restarts the full duration.
  useEffect(() => {
    remaining.current = toast.duration
  }, [toast.version, toast.duration])

  useEffect(() => {
    if (!toast.duration || paused) return undefined
    startedAt.current = Date.now()
    const timer = window.setTimeout(() => dismissRef.current(), remaining.current)
    return () => {
      window.clearTimeout(timer)
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current))
    }
  }, [paused, toast.duration, toast.version])

  const urgent = toast.kind === 'error' || toast.kind === 'warning'
  return (
    <li
      className={`zrv-toast zrv-toast--${toast.kind}`}
      role={urgent ? 'alert' : 'status'}
      aria-live={urgent ? 'assertive' : 'polite'}
      aria-atomic="true"
      data-paused={paused || undefined}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false)
      }}
    >
      <span className="zrv-toast__icon" aria-hidden="true">
        <OrvexaIcon name={ICONS[toast.kind]} />
      </span>
      <div className="zrv-toast__body">
        <strong className="zrv-toast__title">{toast.title}</strong>
        {toast.message && <p className="zrv-toast__message">{toast.message}</p>}
        {toast.details.length > 0 && (
          <ul className="zrv-toast__details">
            {toast.details.map((detail, index) => (
              <li key={index}>{detail}</li>
            ))}
          </ul>
        )}
        {toast.action && (
          <button
            type="button"
            className="zrv-toast__action"
            onClick={() => {
              toast.action.onClick()
              onDismiss()
            }}
          >
            {toast.action.label}
          </button>
        )}
      </div>
      <button type="button" className="zrv-toast__close" onClick={onDismiss} aria-label={`Dismiss: ${toast.title}`}>
        <OrvexaIcon name="x" />
      </button>
      {toast.duration > 0 && (
        <span key={toast.version} className="zrv-toast__timer" style={{ animationDuration: `${toast.duration}ms` }} aria-hidden="true" />
      )}
    </li>
  )
}
