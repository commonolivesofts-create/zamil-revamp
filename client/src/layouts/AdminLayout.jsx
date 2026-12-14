import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'

import { Link, Outlet, useLocation } from 'react-router'

import Sidebar from '@/components/layout/Sidebar.jsx'
import Header from '@/components/layout/Header.jsx'
// The command palette (Ctrl+K) and the layout customizer are not needed for the first paint:
// their chunks load once the browser is idle, or at once when the user opens one first.
const loadCommandPalette = () => import('@/components/layout/CommandPalette.jsx')
const loadLayoutCustomizer = () => import('@/components/layout/LayoutCustomizer.jsx')
const CommandPalette = lazy(loadCommandPalette)
const LayoutCustomizer = lazy(loadLayoutCustomizer)
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'

import useOrvexaLayout from '@/hooks/useOrvexaLayout.js'
import useAuth from '@/features/auth/useAuth.js'
import { NotificationPreferencesContext } from '@/features/workflow-manager-v2/notificationPreferences.js'
import RouteLoading from '@/components/feedback/RouteLoading.jsx'
import AppErrorBoundary from '@/app/AppErrorBoundary.jsx'
import GlobalErrorScreen from '@/components/feedback/GlobalErrorScreen.jsx'
import {
  clearApiUnavailable,
  getApiUnavailableError,
  notifyApiRetryCompleted,
  subscribeApiUnavailable,
} from '@/services/api/apiEvents.js'

import { NavigationRevealProvider } from '@/components/navigation/NavigationRevealContext.jsx'
import { findAppRoute } from '@/config/appNavigation.js'

import '@/styles/workspace.css'

// Pages that keep their filters, sort, paging or view in the URL and read them on every
// render. A search-only change (setSearchParams) must not remount them: the remount re-ran
// every request on the page and dropped typed text, focus and scroll. Every other route
// still remounts on each navigation (location.key), e.g. HR forms that read ?id= once.
const SEARCH_STATE_ROUTES = new Set([
  'dashboard',
  'user-accounts',
  'user-roles',
  'permission-overrides',
  'hr-recruitment-dashboard',
  'hr-talent-dashboard',
  'hr-orientation-report',
  'workflow-forms',
  'workflow-data-sources',
  'workflow-source-versions',
  'wf2-forms',
  'wf2-workflows',
  'wf2-templates',
  'wf2-my-delegations',
  'wf2-delegations',
  'wf2-problems',
  'wf2-emails',
  'wf2-monitor',
  'wf2-worklist',
])

export default function AdminLayout() {
  const location = useLocation()

  const isDashboardPage =
    location.pathname === '/dashboard' ||
    location.pathname === '/dashboard/'

  const { status, password } = useAuth()

  const preferences = useOrvexaLayout()
  const notificationPreferences = useMemo(
    () => ({
      alertsActive: preferences.notificationAlertsActive,
      setAlertsEnabled: preferences.setNotificationAlertsEnabled,
      muteUntil: preferences.notificationMuteUntil,
      setMuteUntil: preferences.setNotificationMuteUntil,
    }),
    [
      preferences.notificationAlertsActive,
      preferences.notificationMuteUntil,
      preferences.setNotificationAlertsEnabled,
      preferences.setNotificationMuteUntil,
    ],
  )

  const [mobileOpen, setMobileOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
  // Mounted (closed) from the first idle moment on, so the customizer's open transition runs
  // the first time too; opening either one earlier mounts it at once.
  const [shellExtrasIdle, setShellExtrasIdle] = useState(false)
  const shellExtrasReady = shellExtrasIdle || settingsOpen || commandOpen
  const [notice, setNotice] = useState(null)
  const [contentReloadKey, setContentReloadKey] = useState(0)
  const [retryingContent, setRetryingContent] = useState(false)
  const apiUnavailable = useSyncExternalStore(
    subscribeApiUnavailable,
    getApiUnavailableError,
    () => null,
  )

  const noticeTimer = useRef(null)
  const mobileWasOpen = useRef(false)

  const retryContent = async () => {
    if (retryingContent) return
    if (apiUnavailable?.retry) {
      setRetryingContent(true)
      try {
        await apiUnavailable.retry()
      } catch {
        setRetryingContent(false)
        return
      }
      clearApiUnavailable()
      notifyApiRetryCompleted()
      setRetryingContent(false)
      return
    }
    setContentReloadKey((key) => key + 1)
  }

  // -------------------------------------------------------
  // Dashboard HR Shortcut -> Sidebar Reveal
  // -------------------------------------------------------
  //
  // The dashboard sends a registered navigation route ID.
  // This callback expands the existing navigation interface.
  //
  // The Sidebar component is responsible for:
  // - resolving the authorized navigation item
  // - expanding its parent section
  // - opening its subgroup flyout
  // - highlighting the requested form
  //
  // No routing, RBAC, or business logic is changed here.
  const handleNavigationReveal = useCallback(() => {
    if (typeof window === 'undefined') {
      return
    }

    const mobile = window.matchMedia('(max-width: 1023px)').matches

    if (mobile) {
      // Reuse the existing mobile sidebar drawer.
      setMobileOpen(true)
    }
  }, [])

  // -------------------------------------------------------
  // Existing unavailable-action notification
  // -------------------------------------------------------
  // Stable (refs and state setters only), so the memoized Header does not re-render for it.
  const unavailable = useCallback((label) => {
    if (noticeTimer.current) {
      window.clearTimeout(noticeTimer.current)
    }

    setNotice(label.startsWith('Sign out failed') ? label : `${label} is not available.`)

    noticeTimer.current = window.setTimeout(() => setNotice(null), 4000)

    setMobileOpen(false)
  }, [])

  // Stable shell callbacks for the memoized Sidebar and Header: opening the command palette,
  // the customizer or a notice no longer re-renders the whole navigation and top bar.
  const closeMobile = useCallback(() => setMobileOpen(false), [])
  const openMobile = useCallback(() => setMobileOpen(true), [])
  const closeSettings = useCallback(() => {
    setSettingsOpen(false)

    document.getElementById('layout-settings-trigger')?.focus()
  }, [])
  const openSettings = useCallback(() => {
    setSettingsOpen(true)
    setCommandOpen(false)
  }, [])
  const openCommand = useCallback(() => {
    setCommandOpen(true)
    setSettingsOpen(false)
  }, [])

  // -------------------------------------------------------
  // Existing application shell lifecycle
  // -------------------------------------------------------
  useEffect(() => {
    document.body.dataset.appShell = 'true'

    return () => {
      delete document.body.dataset.appShell

      if (noticeTimer.current) {
        window.clearTimeout(noticeTimer.current)
      }
    }
  }, [])

  // -------------------------------------------------------
  // Existing page metadata
  // -------------------------------------------------------
  useEffect(() => {
    document.body.dataset.activePage = location.pathname.split('/').pop()
    clearApiUnavailable()

    return () => {
      delete document.body.dataset.activePage
    }
  }, [location.pathname, location.search])

  // Returning from a browser print/PDF preview (or any background tab) must not
  // leave a stale global connection-error state mounted.
  useEffect(() => {
    const clearOnReturn = () => {
      if (document.visibilityState === 'visible') clearApiUnavailable()
    }
    const clearOnFocus = () => clearApiUnavailable()
    document.addEventListener('visibilitychange', clearOnReturn)
    window.addEventListener('focus', clearOnFocus)
    window.addEventListener('pageshow', clearOnFocus)
    return () => {
      document.removeEventListener('visibilitychange', clearOnReturn)
      window.removeEventListener('focus', clearOnFocus)
      window.removeEventListener('pageshow', clearOnFocus)
    }
  }, [])

  // -------------------------------------------------------
  // Existing mobile sidebar focus management
  // -------------------------------------------------------
  useEffect(() => {
    if (mobileOpen) {
      mobileWasOpen.current = true

      document.getElementById('mobile-close')?.focus()
    } else if (mobileWasOpen.current) {
      mobileWasOpen.current = false

      if (document.activeElement?.closest('#sidebar') || document.activeElement === document.body) {
        document.getElementById('mobile-menu')?.focus()
      }
    }
  }, [mobileOpen])

  // -------------------------------------------------------
  // Existing body scroll locking
  // -------------------------------------------------------
  useEffect(() => {
    const ready = () => {
      void loadCommandPalette()
      void loadLayoutCustomizer()
      setShellExtrasIdle(true)
    }
    if (typeof window.requestIdleCallback === 'function') {
      const handle = window.requestIdleCallback(ready, { timeout: 3000 })
      return () => window.cancelIdleCallback(handle)
    }
    const timer = window.setTimeout(ready, 1500)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('mobile-sidebar-open', mobileOpen)

    document.body.classList.toggle('overflow-hidden', mobileOpen || settingsOpen || commandOpen)

    return () => {
      document.documentElement.classList.remove('mobile-sidebar-open')

      document.body.classList.remove('overflow-hidden')
    }
  }, [mobileOpen, settingsOpen, commandOpen])

  // -------------------------------------------------------
  // Existing keyboard and responsive behavior
  // -------------------------------------------------------
  // The global listeners read the current overlay state from a ref, so they are registered once
  // instead of being removed and added again whenever an overlay opens or closes.
  const overlayState = useRef({ commandOpen, settingsOpen, mobileOpen })
  useEffect(() => {
    overlayState.current = { commandOpen, settingsOpen, mobileOpen }
  }, [commandOpen, settingsOpen, mobileOpen])

  useEffect(() => {
    function onKeyDown(event) {
      const { commandOpen, settingsOpen, mobileOpen } = overlayState.current
      const key = event.key.toLowerCase()

      // Ctrl/Cmd + K opens the authorized command palette.
      if ((event.ctrlKey || event.metaKey) && key === 'k') {
        event.preventDefault()

        setCommandOpen((current) => !current)
        setSettingsOpen(false)

        return
      }

      // Preserve focus trapping in the mobile sidebar.
      if (event.key === 'Tab' && mobileOpen && window.innerWidth < 1024) {
        const sidebar = document.getElementById('sidebar')

        const focusable = Array.from(
          sidebar?.querySelectorAll('a[href],button:not([disabled])') || [],
        ).filter((node) => node.getClientRects().length > 0)

        if (focusable.length) {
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
      }

      // Preserve existing Escape key behavior.
      if (event.key === 'Escape') {
        if (commandOpen) {
          setCommandOpen(false)

          document.getElementById('command-trigger')?.focus()
        } else if (settingsOpen) {
          setSettingsOpen(false)

          document.getElementById('layout-settings-trigger')?.focus()
        } else if (mobileOpen) {
          setMobileOpen(false)

          document.getElementById('mobile-menu')?.focus()
        }
      }
    }

    function onResize() {
      if (window.innerWidth >= 1024) {
        setMobileOpen(false)
      }
    }

    document.addEventListener('keydown', onKeyDown)

    window.addEventListener('resize', onResize)

    return () => {
      document.removeEventListener('keydown', onKeyDown)

      window.removeEventListener('resize', onResize)
    }
  }, [])

  // -------------------------------------------------------
  // Application layout
  // -------------------------------------------------------
  return (
    <NavigationRevealProvider onReveal={handleNavigationReveal}>
      <>
        {/* Accessibility: skip to main content */}
        <a
          href="#main-content"
          className="fixed left-4 top-4 z-[100] -translate-y-24 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-black transition focus:translate-y-0"
        >
          Skip to content
        </a>

        {/* Existing Sidebar */}
        <Sidebar mobileOpen={mobileOpen} onMobileClose={closeMobile} />

        {/* Existing main application area */}
        <div
          id="app-main"
          className="min-h-screen transition-[padding] duration-300 lg:pl-72"
        >
          <Header
            onMobileOpen={openMobile}
            mobileOpen={mobileOpen}
            sidebarMode={preferences.sidebarMode}
            setSidebarMode={preferences.setSidebarMode}
            theme={preferences.theme}
            setTheme={preferences.setTheme}
            notificationAlertsActive={preferences.notificationAlertsActive}
            setNotificationAlertsEnabled={preferences.setNotificationAlertsEnabled}
            layoutSettingsOpen={settingsOpen}
            settingsOpen={settingsOpen}
            onCloseSettings={closeSettings}
            onOpenSettings={openSettings}
            onOpenCommand={openCommand}
            onUnavailable={unavailable}
          />

          {/* Password expiry notification */}
          {status === 'authenticated' &&
            password?.expired &&
            location.pathname !== '/account/password' && (
              <div
                role="status"
                className="border-b px-4 py-2 text-center text-xs"
                style={{
                  borderColor: 'var(--line)',
                  background: 'var(--surface-2)',
                  color: 'var(--amber-text)',
                }}
              >
                Your password has expired.{' '}
                <Link
                  to="/account/password"
                  style={{
                    color: 'var(--primary-text)',
                    fontWeight: 700,
                  }}
                >
                  Change it now
                </Link>{' '}
                to keep signing in.
              </div>
            )}

          {/* Existing development preview notice */}
          {status === 'preview' && (
            <div
              role="status"
              className="border-b px-4 py-2 text-center text-xs"
              style={{
                borderColor: 'var(--line)',
                background: 'var(--surface-2)',
                color: 'var(--amber-text)',
              }}
            >
              Development preview — not authenticated. This mode is unavailable in production
              builds.
            </div>
          )}

          {/* Existing route content */}
          {/* Page-level spacing is owned centrally by workspace.css; routes run
              edge-to-edge inside the TopNav/sidebar area (same as the dashboard). */}
          <main
  id="main-content"
  className={`py-5${isDashboardPage ? ' zrv-dashboard-full-width' : ''}`}
  tabIndex={-1}
>
            <AppErrorBoundary
              key={contentReloadKey}
              inline
              onRetry={() => setContentReloadKey((key) => key + 1)}
            >
              <NotificationPreferencesContext.Provider
                value={notificationPreferences}
              >
                <div className="zrv-main-route-content">
                  <Suspense
                    key={
                      SEARCH_STATE_ROUTES.has(findAppRoute(location.pathname)?.id)
                        ? location.pathname
                        : `${location.pathname}:${location.key}`
                    }
                    fallback={<RouteLoading />}
                  >
                    <Outlet />
                  </Suspense>
                </div>
              </NotificationPreferencesContext.Provider>
            </AppErrorBoundary>
            {apiUnavailable && apiUnavailable.placement !== 'resource' && (
              <div className="zrv-global-error-region">
                <GlobalErrorScreen inline onRetry={retryContent} isRetrying={retryingContent} />
              </div>
            )}
          </main>
        </div>

        {/* Existing command palette */}
        {commandOpen && (
          <Suspense fallback={null}>
            <CommandPalette
              open
              onClose={() => {
                setCommandOpen(false)

                document.getElementById('command-trigger')?.focus()
              }}
            />
          </Suspense>
        )}

        {/* Existing layout customizer */}
        {shellExtrasReady && (
          <Suspense fallback={null}>
            <LayoutCustomizer
              open={settingsOpen}
              onClose={() => {
                setSettingsOpen(false)

                document.getElementById('layout-settings-trigger')?.focus()
              }}
              sidebarMode={preferences.sidebarMode}
              setSidebarMode={preferences.setSidebarMode}
              sidebarTone={preferences.sidebarTone}
              setSidebarTone={preferences.setSidebarTone}
              accentTheme={preferences.accentTheme}
              setAccentTheme={preferences.setAccentTheme}
              density={preferences.density}
              setDensity={preferences.setDensity}
              motion={preferences.motion}
              setMotion={preferences.setMotion}
            />
          </Suspense>
        )}

        {/* Existing notification area */}
        <div
          id="toast-region"
          className="pointer-events-none fixed bottom-4 right-4 z-[110] flex w-[min(340px,calc(100vw-24px))] flex-col gap-2"
          role="status"
          aria-live="polite"
        >
          {notice && (
            <div className="pointer-events-auto glass-panel flex items-center gap-3 rounded-2xl px-4 py-3">
              <span
                className="flex size-8 shrink-0 items-center justify-center rounded-xl"
                style={{
                  background: 'color-mix(in srgb,var(--primary) 14%,transparent)',
                  color: 'var(--primary-text)',
                }}
              >
                <OrvexaIcon name="info" className="size-4" />
              </span>

              <span className="min-w-0 flex-1 text-xs font-bold">{notice}</span>

              <button
                type="button"
                className="icon-button !size-7"
                aria-label="Dismiss notification"
                onClick={() => setNotice(null)}
              >
                <OrvexaIcon name="x" className="size-3.5" />
              </button>
            </div>
          )}
        </div>
      </>
    </NavigationRevealProvider>
  )
}
