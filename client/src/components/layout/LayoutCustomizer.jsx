import { useCallback, useEffect, useRef, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'

const DEFAULT_DRAWER_WIDTH = 420
const MIN_DRAWER_WIDTH = 320
const MAX_DRAWER_WIDTH = 720

export default function LayoutCustomizer({
  open,
  onClose,
  sidebarMode,
  setSidebarMode,
  sidebarTone,
  setSidebarTone,
  density,
  setDensity,
  motion,
  setMotion,
  accentTheme,
  setAccentTheme,
}) {
  const closeButton = useRef(null)
  const panelRef = useRef(null)
  const widthRef = useRef(DEFAULT_DRAWER_WIDTH)
  const [drawerWidth, setDrawerWidth] = useState(DEFAULT_DRAWER_WIDTH)
  const [isResizing, setIsResizing] = useState(false)
  const [isCompactViewport, setIsCompactViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768,
  )

  const clampDrawerWidth = useCallback((value) => {
    if (typeof window === 'undefined') return value
    const viewportLimit = Math.min(MAX_DRAWER_WIDTH, window.innerWidth - 16)
    const minimum = Math.min(MIN_DRAWER_WIDTH, viewportLimit)
    return Math.min(Math.max(value, minimum), viewportLimit)
  }, [])

  useEffect(() => {
    widthRef.current = drawerWidth
  }, [drawerWidth])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    const media = window.matchMedia('(max-width: 767px)')
    const onChange = (event) => setIsCompactViewport(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (open) closeButton.current?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const trapFocus = (event) => {
      if (event.key !== 'Tab' || !panelRef.current) return
      const focusable = Array.from(panelRef.current.querySelectorAll('button:not([disabled])'))
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', trapFocus)
    return () => document.removeEventListener('keydown', trapFocus)
  }, [open])

  const beginResize = useCallback(
    (event) => {
      if (isCompactViewport) return
      event.preventDefault()
      setIsResizing(true)
      const startX = event.clientX
      const startWidth = widthRef.current
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId)
      } catch {
        // Pointer capture is optional; mouse move still works.
      }
      const handleMove = (moveEvent) => {
        const delta = startX - moveEvent.clientX
        setDrawerWidth(clampDrawerWidth(startWidth + delta))
      }
      const handleEnd = (endEvent) => {
        setIsResizing(false)
        try {
          event.currentTarget.releasePointerCapture?.(endEvent.pointerId)
        } catch {
          // Ignore capture release failures.
        }
        window.removeEventListener('pointermove', handleMove)
        window.removeEventListener('pointerup', handleEnd)
        window.removeEventListener('pointercancel', handleEnd)
        document.body.style.removeProperty('user-select')
      }
      document.body.style.userSelect = 'none'
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleEnd)
      window.addEventListener('pointercancel', handleEnd)
    },
    [clampDrawerWidth, isCompactViewport],
  )

  const resizeWithKeyboard = useCallback(
    (event) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        setDrawerWidth((current) => clampDrawerWidth(current + 16))
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        setDrawerWidth((current) => clampDrawerWidth(current - 16))
      }
    },
    [clampDrawerWidth],
  )

  return (
    <>
      <div
        id="layout-settings-backdrop"
        className={`layout-settings-backdrop ${open ? 'is-open' : ''}`}
        aria-hidden="true"
        onClick={onClose}
      />
      <aside
        id="layout-settings-panel"
        ref={panelRef}
        className={`layout-settings-panel ${open ? 'is-open' : ''}${isResizing ? ' is-resizing' : ''}`}
        role="dialog"
        aria-modal={open ? 'true' : undefined}
        aria-hidden={!open}
        aria-labelledby="layout-settings-title"
        inert={!open}
        style={isCompactViewport ? undefined : { width: `${drawerWidth}px` }}
      >
        {!isCompactViewport && (
          <button
            type="button"
            className="layout-settings-resize-handle"
            aria-label="Resize layout settings drawer"
            onPointerDown={beginResize}
            onKeyDown={resizeWithKeyboard}
          >
            <OrvexaIcon name="grip-vertical" />
          </button>
        )}
        <div className="layout-settings-head">
          <div className="layout-settings-heading">
            <span className="layout-settings-heading-icon">
              <OrvexaIcon name="layout-grid" />
            </span>
            <div>
              <h2 id="layout-settings-title">Layout Settings</h2>
              <p>Customize your workspace layout.</p>
            </div>
          </div>
          <button
            type="button"
            ref={closeButton}
            id="layout-settings-close"
            className="icon-button"
            aria-label="Close layout settings"
            onClick={onClose}
          >
            <OrvexaIcon name="x" />
          </button>
        </div>
        <div className="layout-settings-body">
          <section className="layout-settings-section">
            <div className="layout-settings-section-head">
              <h3>Sidebar layout</h3>
              <p>Use the compact icon rail or keep the full navigation visible.</p>
            </div>
            <div className="sidebar-layout-options">
              {[
                ['icon', 'Icon + hover', 'Compact by default; expands on hover.'],
                ['full', 'Full sidebar', 'Navigation stays open and content shifts right.'],
              ].map(([mode, label, description]) => (
                <button
                  key={mode}
                  type="button"
                  className="sidebar-layout-option"
                  data-sidebar-mode-option={mode}
                  aria-pressed={sidebarMode === mode}
                  onClick={() => setSidebarMode(mode)}
                >
                  <span className="sidebar-layout-preview">
                    <span className="rail" />
                    <span className="canvas">
                      <span />
                      <span />
                      <span />
                    </span>
                  </span>
                  <span className="sidebar-layout-copy">
                    <b>{label}</b>
                    <small>{description}</small>
                  </span>
                </button>
              ))}
            </div>
            <div className="layout-settings-note">
              <OrvexaIcon name="mouse-pointer-click" />
              <span>
                Menu groups open only when clicked. Hover expands the icon rail but does not open a
                submenu.
              </span>
            </div>
          </section>
          <section className="layout-settings-section">
            <div className="layout-settings-section-head">
              <h3>Accent theme</h3>
              <p>Choose the accent colour used for highlights and actions.</p>
            </div>
            <div className="zrv-accent-options" role="group" aria-label="Accent color theme">
              {[
                ['green', 'Green', 'Default accent'],
                ['yellow', 'Yellow', 'Alternative accent'],
              ].map(([value, label, description]) => (
                <button
                  key={value}
                  type="button"
                  className="zrv-accent-option"
                  data-accent-option={value}
                  aria-pressed={accentTheme === value}
                  onClick={() => setAccentTheme(value)}
                >
                  <span
                    className={`zrv-accent-swatch zrv-accent-swatch--${value}`}
                    aria-hidden="true"
                  />
                  <span className="zrv-accent-copy">
                    <b>{label}</b>
                    <small>{description}</small>
                  </span>
                  {accentTheme === value && (
                    <OrvexaIcon name="check" className="zrv-accent-check" />
                  )}
                </button>
              ))}
            </div>
            <div className="layout-settings-note">
              <OrvexaIcon name="palette" />
              <span>Green is the default. You can switch the accent here at any time.</span>
            </div>
          </section>
          <section className="layout-settings-section">
            <div className="layout-settings-section-head">
              <h3>Sidebar color</h3>
              <p>Switch the navigation surface without changing page content.</p>
            </div>
            <div className="sidebar-tone-options">
              {['pearl', 'warm', 'dark'].map((tone) => (
                <button
                  key={tone}
                  className="sidebar-tone-option"
                  data-sidebar-tone-option={tone}
                  type="button"
                  aria-pressed={sidebarTone === tone}
                  onClick={() => setSidebarTone(tone)}
                >
                  <span className={`sidebar-tone-swatch ${tone}`} />
                  <span>{tone.charAt(0).toUpperCase() + tone.slice(1)}</span>
                </button>
              ))}
            </div>
          </section>
          <section className="layout-settings-section">
            <div className="layout-settings-section-head">
              <h3>Display density</h3>
              <p>Use comfortable or compact spacing.</p>
            </div>
            <div className="sidebar-layout-options">
              {[
                ['comfortable', 'Comfortable', 'Default spacing and readable controls.'],
                ['compact', 'Compact', 'Denser navigation and content tables.'],
              ].map(([value, label, description]) => (
                <button
                  key={value}
                  type="button"
                  className="sidebar-layout-option"
                  data-density-option={value}
                  aria-pressed={density === value}
                  onClick={() => setDensity(value)}
                >
                  <span className="sidebar-layout-copy">
                    <b>{label}</b>
                    <small>{description}</small>
                  </span>
                </button>
              ))}
            </div>
          </section>
          <section className="layout-settings-section">
            <div className="layout-settings-section-head">
              <h3>Motion</h3>
              <p>Reduce decorative animations.</p>
            </div>
            <div className="sidebar-layout-options">
              {[
                ['standard', 'Standard', 'Use the standard animations.'],
                ['reduced', 'Reduced motion', 'Keep animations and movement minimal.'],
              ].map(([value, label, description]) => (
                <button
                  key={value}
                  type="button"
                  className="sidebar-layout-option"
                  data-motion-option={value}
                  aria-pressed={motion === value}
                  onClick={() => setMotion(value)}
                >
                  <span className="sidebar-layout-copy">
                    <b>{label}</b>
                    <small>{description}</small>
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
        <div className="layout-settings-footer">
          <button
            type="button"
            className="layout-reset-button"
            data-reset-layout-settings
            onClick={() => {
              setSidebarMode('icon')
              setSidebarTone('pearl')
              setDensity('comfortable')
              setMotion('standard')
            }}
          >
            <OrvexaIcon name="rotate-ccw" />
            <span>Reset layout settings</span>
          </button>
        </div>
      </aside>
    </>
  )
}
