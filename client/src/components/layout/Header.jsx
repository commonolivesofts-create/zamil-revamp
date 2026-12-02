import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import ExternalNavigationLink from '@/components/navigation/ExternalNavigationLink.jsx'
import ProfileAvatar from '@/components/profile/ProfileAvatar.jsx'
import { appConfig } from '@/config/appConfig.js'
import { authorizedNavigation } from '@/config/appNavigation.js'
import useAuth from '@/features/auth/useAuth.js'
import usePermissions from '@/features/access/usePermissions.js'
import {
  displayName as profileName,
  resolveProfile,
} from '@/features/dashboard/dashboardExperience.js'
import Wf2NotificationBell from '@/features/workflow-manager-v2/components/Wf2NotificationBell.jsx'
import { positionNotificationPanel } from '@/features/workflow-manager-v2/wf2NotificationLayout.js'
import './TopbarControls.css'

// There is no language selector: the interface is only available in English.
// The profile menu lists only the implemented account pages from the shared
// navigation configuration.

function Dropdown({
  id,
  menu,
  openMenu,
  toggleMenu,
  label,
  className = '',
  buttonClassName = 'icon-button',
  icon,
  children,
}) {
  const isOpen = openMenu === menu
  return (
    <div
      className={`dropdown relative ${className} ${isOpen ? 'is-open' : ''}`.trim()}
      data-orvexa-dropdown
    >
      <button
        id={id || `${menu}-trigger`}
        className={`dropdown-trigger ${buttonClassName}`}
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="true"
        aria-controls={`${menu}-panel`}
        aria-label={label}
        onClick={() => toggleMenu(isOpen ? null : menu)}
      >
        {icon}
      </button>
      {children}
    </div>
  )
}

function AnchoredPopover({ id, open, triggerRef, panelRef, className, children }) {
  const [position, setPosition] = useState(null)

  useLayoutEffect(() => {
    if (!open) return undefined

    const updatePosition = () => {
      const trigger = triggerRef.current
      const panel = panelRef.current
      if (!trigger || !panel) return
      const next = positionNotificationPanel(
        trigger.getBoundingClientRect(),
        panel.offsetWidth,
        panel.scrollHeight,
        document.documentElement.clientWidth,
        window.innerHeight,
      )
      setPosition((previous) =>
        previous?.left === next.left &&
        previous?.top === next.top &&
        previous?.maxHeight === next.maxHeight
          ? previous
          : next,
      )
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    window.visualViewport?.addEventListener('resize', updatePosition)
    window.visualViewport?.addEventListener('scroll', updatePosition)
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updatePosition)
    if (triggerRef.current) observer?.observe(triggerRef.current)
    if (panelRef.current) observer?.observe(panelRef.current)

    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
      window.visualViewport?.removeEventListener('resize', updatePosition)
      window.visualViewport?.removeEventListener('scroll', updatePosition)
      observer?.disconnect()
    }
  }, [open, triggerRef, panelRef])

  if (!open) return null
  return createPortal(
    <div data-orvexa-dropdown-portal="topbar">
      <section
        ref={panelRef}
        id={id}
        className={`zrv-topbar-popover ${className}`}
        role="dialog"
        aria-modal="false"
        style={{
          left: position?.left ?? 0,
          top: position?.top ?? 0,
          maxHeight: position?.maxHeight ?? 'min(70dvh, 38rem)',
          visibility: position ? 'visible' : 'hidden',
        }}
      >
        {children}
      </section>
    </div>,
    document.body,
  )
}

function LayoutPopover({
  open,
  triggerRef,
  panelRef,
  density,
  setDensity,
  onOpenSettings,
  onClose,
}) {
  return (
    <AnchoredPopover
      id="layout-settings-panel"
      open={open}
      triggerRef={triggerRef}
      panelRef={panelRef}
      className="zrv-topbar-popover--layout"
    >
      <div className="zrv-topbar-popover-head">
        <span className="zrv-topbar-popover-heading-icon">
          <OrvexaIcon name="layout-grid" />
        </span>
        <div>
          <h2>Layout Settings</h2>
          <p>Customize your workspace layout.</p>
        </div>
      </div>
      <div className="zrv-topbar-popover-options" role="group" aria-label="Display density">
        {[
          ['comfortable', 'Comfortable', 'Default'],
          ['compact', 'Compact', ''],
        ].map(([value, label, detail]) => (
          <button
            key={value}
            type="button"
            className={`zrv-topbar-option${density === value ? ' is-selected' : ''}`}
            aria-pressed={density === value}
            onClick={() => setDensity(value)}
          >
            <OrvexaIcon name={value === 'comfortable' ? 'panels-top-left' : 'rows-3'} />
            <span>{label}</span>
            {detail && <small>{detail}</small>}
            {density === value && <OrvexaIcon name="check" className="zrv-topbar-option-check" />}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="zrv-topbar-popover-footer"
        onClick={() => {
          onClose()
          onOpenSettings()
        }}
      >
        More layout settings
        <OrvexaIcon name="arrow-up-right" />
      </button>
    </AnchoredPopover>
  )
}

function ThemePopover({ open, triggerRef, panelRef, theme, setTheme, onClose }) {
  return (
    <AnchoredPopover
      id="theme-panel"
      open={open}
      triggerRef={triggerRef}
      panelRef={panelRef}
      className="zrv-topbar-popover--theme"
    >
      <div className="zrv-topbar-popover-title">
        <h2>Theme</h2>
        <p>Choose your preferred appearance.</p>
      </div>
      <div className="zrv-topbar-popover-options" role="group" aria-label="Appearance theme">
        {[
          ['light', 'Light', 'sun'],
          ['dark', 'Dark', 'moon'],
          ['system', 'System', 'monitor'],
        ].map(([value, label, icon]) => (
          <button
            key={value}
            type="button"
            className={`zrv-topbar-option${theme === value ? ' is-selected' : ''}`}
            aria-pressed={theme === value}
            onClick={() => {
              setTheme(value)
              onClose()
              triggerRef.current?.focus()
            }}
          >
            <OrvexaIcon name={icon} />
            <span>{label}</span>
            {theme === value && (
              <>
                <small>Current</small>
                <OrvexaIcon name="check" className="zrv-topbar-option-check" />
              </>
            )}
          </button>
        ))}
      </div>
    </AnchoredPopover>
  )
}

export default function Header({
  mobileOpen,
  onMobileOpen,
  sidebarMode,
  setSidebarMode,
  density,
  setDensity,
  theme,
  setTheme,
  notificationAlertsEnabled,
  notificationAlertsActive,
  notificationMuteUntil,
  setNotificationAlertsEnabled,
  setNotificationMuteUntil,
  onOpenSettings,
  onOpenCommand,
  onUnavailable,
}) {
  const { user, status, signOut } = useAuth()
  const location = useLocation()
  const access = usePermissions()
  const profile = resolveProfile(user, status)
  const displayName = profileName(profile)
  const displayEmail = profile.email || (status === 'preview' ? 'Design preview' : '')
  const accountRole =
    [profile.jobTitle, profile.department].filter(Boolean).join(' · ') || 'Signed-in employee'
  const employeeNumber = profile.employeeNumber || null
  const accountLinks =
    authorizedNavigation(access).find((section) => section.id === 'account')?.items || []
  const [signOutPending, setSignOutPending] = useState(false)
  const routeKey = `${location.pathname}${location.search}`
  const [menuState, setMenuState] = useState(() => ({ menu: null, routeKey }))
  const openMenu = menuState.routeKey === routeKey ? menuState.menu : null
  const setOpenMenu = useCallback((menu) => setMenuState({ menu, routeKey }), [routeKey])
  const dropdownRegion = useRef(null)
  const layoutTriggerRef = useRef(null)
  const layoutPanelRef = useRef(null)
  const themeTriggerRef = useRef(null)
  const themePanelRef = useRef(null)
  const layoutOpen = openMenu === 'layout'
  const themeOpen = openMenu === 'theme'

  useEffect(() => {
    const outsideClick = (event) => {
      const target = event.target
      const inPortaledDropdown =
        target instanceof Element && target.closest('[data-orvexa-dropdown-portal]')
      if (dropdownRegion.current && !dropdownRegion.current.contains(target) && !inPortaledDropdown)
        setOpenMenu(null)
    }
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return
      const openDropdown = dropdownRegion.current?.querySelector('.dropdown.is-open')
      if (openDropdown) {
        setOpenMenu(null)
        openDropdown.querySelector('.dropdown-trigger')?.focus()
      }
    }
    const closeOnHistoryNavigation = () => setOpenMenu(null)
    document.addEventListener('pointerdown', outsideClick)
    document.addEventListener('keydown', closeOnEscape)
    window.addEventListener('popstate', closeOnHistoryNavigation)
    return () => {
      document.removeEventListener('pointerdown', outsideClick)
      document.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('popstate', closeOnHistoryNavigation)
    }
  }, [setOpenMenu])

  const handleSignOut = async () => {
    if (signOutPending || status !== 'authenticated') return
    setSignOutPending(true)
    try {
      await signOut()
      setOpenMenu(null)
    } catch {
      onUnavailable('Sign out failed. Please retry')
    } finally {
      setSignOutPending(false)
    }
  }

  return (
    <header
      className="sticky top-0 z-30 border-b px-3 backdrop-blur-2xl sm:px-5 lg:px-6"
      style={{
        borderColor: 'var(--line)',
        background: 'color-mix(in srgb,var(--bg) 82%,transparent)',
      }}
    >
      <div className="flex h-[72px] items-center gap-2">
        <button
          type="button"
          id="mobile-menu"
          className="icon-button lg:hidden"
          aria-label="Open navigation"
          aria-controls="sidebar"
          aria-expanded={mobileOpen}
          onClick={onMobileOpen}
        >
          <OrvexaIcon name="menu" className="size-[18px]" />
        </button>
        <button
          type="button"
          id="sidebar-toggle"
          className="icon-button hidden lg:inline-flex"
          aria-label={sidebarMode === 'full' ? 'Use icon sidebar' : 'Use full sidebar'}
          title={sidebarMode === 'full' ? 'Use icon sidebar' : 'Use full sidebar'}
          onClick={() => setSidebarMode(sidebarMode === 'full' ? 'icon' : 'full')}
        >
          <OrvexaIcon
            name={sidebarMode === 'full' ? 'panel-left-close' : 'panel-left-open'}
            className="size-[18px]"
          />
        </button>
        <button
          type="button"
          id="command-trigger"
          aria-haspopup="dialog"
          onClick={onOpenCommand}
          className="ml-0 flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border px-3 text-left transition hover:-translate-y-0.5 md:max-w-lg"
          style={{
            borderColor: 'var(--line)',
            background: 'color-mix(in srgb,var(--surface-solid) 76%,transparent)',
            color: 'var(--muted)',
          }}
        >
          <OrvexaIcon name="search" className="size-4 shrink-0" />
          <span className="truncate text-[13px]">Search {appConfig.name} pages...</span>
          <span
            className="ml-auto hidden rounded-md border px-1.5 py-0.5 text-[12px] font-black sm:inline-flex"
            style={{ borderColor: 'var(--line)' }}
          >
            ⌘ K
          </span>
        </button>
        <div className="ml-auto flex items-center gap-1.5 topbar-tools" ref={dropdownRegion}>
          <Wf2NotificationBell
            openMenu={openMenu}
            toggleMenu={setOpenMenu}
            alertsEnabled={notificationAlertsEnabled}
            alertsActive={notificationAlertsActive}
            muteUntil={notificationMuteUntil}
            setAlertsEnabled={setNotificationAlertsEnabled}
            setMuteUntil={setNotificationMuteUntil}
          />
          <div
            className={`dropdown relative zrv-topbar-control${layoutOpen ? ' is-open' : ''}`}
            data-orvexa-dropdown
          >
            <button
              ref={layoutTriggerRef}
              id="layout-settings-trigger"
              type="button"
              className="dropdown-trigger zrv-topbar-layout-trigger"
              aria-controls="layout-settings-panel"
              aria-haspopup="dialog"
              aria-expanded={layoutOpen}
              aria-label="Layout settings"
              title="Layout settings"
              onClick={() => setOpenMenu(layoutOpen ? null : 'layout')}
            >
              <OrvexaIcon name="layout-grid" className="zrv-topbar-layout-icon" />
              <OrvexaIcon name="chevron-down" className="zrv-topbar-control-chevron" />
            </button>
            <LayoutPopover
              open={layoutOpen}
              triggerRef={layoutTriggerRef}
              panelRef={layoutPanelRef}
              density={density}
              setDensity={setDensity}
              onOpenSettings={onOpenSettings}
              onClose={() => setOpenMenu(null)}
            />
          </div>
          <div
            className={`dropdown relative zrv-topbar-control${themeOpen ? ' is-open' : ''}`}
            data-orvexa-dropdown
          >
            <button
              ref={themeTriggerRef}
              id="theme-toggle"
              type="button"
              className={`dropdown-trigger zrv-topbar-theme-trigger is-${theme}`}
              aria-label={`Theme selection, currently ${theme}`}
              aria-controls="theme-panel"
              aria-haspopup="dialog"
              aria-expanded={themeOpen}
              title="Choose theme"
              onClick={() => setOpenMenu(themeOpen ? null : 'theme')}
            >
              <span className="zrv-topbar-theme-indicator" aria-hidden="true" />
              <span className="zrv-topbar-theme-icon zrv-topbar-theme-icon--sun">
                <OrvexaIcon name="sun" />
              </span>
              <span className="zrv-topbar-theme-icon zrv-topbar-theme-icon--system">
                <OrvexaIcon name="monitor" />
              </span>
              <span className="zrv-topbar-theme-icon zrv-topbar-theme-icon--moon">
                <OrvexaIcon name="moon" />
              </span>
            </button>
            <ThemePopover
              open={themeOpen}
              triggerRef={themeTriggerRef}
              panelRef={themePanelRef}
              theme={theme}
              setTheme={setTheme}
              onClose={() => setOpenMenu(null)}
            />
          </div>
          <Dropdown
            menu="profile"
            openMenu={openMenu}
            toggleMenu={setOpenMenu}
            label="Profile menu"
            className="profile-dropdown"
            buttonClassName="header-profile-trigger"
            icon={
              <>
                <ProfileAvatar profile={profile} className="header-profile-avatar" />
                <span className="header-profile-copy">
                  <b>{displayName}</b>
                  <small>{accountRole}</small>
                </span>
              </>
            }
          >
            <div
              id="profile-panel"
              className="dropdown-panel profile-panel right-0 top-[calc(100%+10px)]"
              aria-label="Profile menu"
            >
              <div className="profile-panel-head">
                <ProfileAvatar profile={profile} className="profile-panel-avatar" />
                <span>
                  <b>{displayName}</b>
                  <small>{displayEmail}</small>
                </span>
              </div>
              {(employeeNumber || status === 'preview') && (
                <div className="profile-workspace">
                  <span>
                    <b>
                      {status === 'preview'
                        ? 'Development preview only'
                        : `Employee ${employeeNumber}`}
                    </b>
                    {user?.department && <small>{user.department}</small>}
                  </span>
                </div>
              )}
              {accountLinks.length > 0 && (
                <nav className="profile-menu-links" aria-label="Account">
                  {accountLinks.map((item) =>
                    item.type === 'external' ? (
                      <ExternalNavigationLink
                        key={item.id}
                        className="topbar-profile-link"
                        href={item.href}
                        onClick={() => setOpenMenu(null)}
                      >
                        <span>
                          <OrvexaIcon name={item.icon} />
                        </span>
                        <b>{item.label}</b>
                        <OrvexaIcon name="chevron-right" />
                      </ExternalNavigationLink>
                    ) : (
                      <Link
                        key={item.id}
                        className="topbar-profile-link"
                        to={item.path}
                        onClick={() => setOpenMenu(null)}
                      >
                        <span>
                          <OrvexaIcon name={item.icon} />
                        </span>
                        <b>{item.label}</b>
                        <OrvexaIcon name="chevron-right" />
                      </Link>
                    ),
                  )}
                </nav>
              )}
              <div className="profile-panel-footer">
                <button
                  type="button"
                  className="topbar-profile-link is-danger w-full"
                  onClick={handleSignOut}
                  disabled={status !== 'authenticated' || signOutPending}
                  title={
                    status === 'preview' ? 'Preview mode has no authenticated session' : undefined
                  }
                >
                  <span>
                    <OrvexaIcon name="log-out" />
                  </span>
                  <b>{signOutPending ? 'Signing out…' : 'Sign out'}</b>
                  <OrvexaIcon name="arrow-right" />
                </button>
              </div>
            </div>
          </Dropdown>
        </div>
      </div>
    </header>
  )
}
