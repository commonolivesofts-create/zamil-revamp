import { useCallback, useEffect, useLayoutEffect, useState } from 'react'

const KEYS = {
  theme: 'orvexa-theme-v16',
  mode: 'orvexa-sidebar-mode',
  tone: 'orvexa-sidebar-tone',
  density: 'orvexa-density-v16',
  motion: 'orvexa-motion-v1',
  accent: 'zamil-orvexa-accent-v1',
  notificationAlerts: 'orvexa-notification-alerts-v1',
  notificationMute: 'orvexa-notification-mute-v1',
}

// The interface exists only in English. The template's language selector only
// changed the document language and direction (Arabic switched the layout to
// right-to-left) without translating anything, so it was removed; any stored
// choice from it is discarded.
const RETIRED_KEYS = ['orvexa-language-v14', 'orvexa-direction-v16']

function readPreference(key, fallback, allowed) {
  try {
    const candidate = localStorage.getItem(KEYS[key])
    return allowed.includes(candidate) ? candidate : fallback
  } catch {
    return fallback
  }
}

function persist(key, value) {
  try {
    localStorage.setItem(KEYS[key], value)
  } catch {
    // Storage can be unavailable (e.g. private browsing); state still works.
  }
}

function readNotificationMute() {
  try {
    const stored = localStorage.getItem(KEYS.notificationMute)
    if (stored === 'manual') return stored
    const mutedUntil = Number(stored)
    if (Number.isFinite(mutedUntil) && mutedUntil > Date.now()) return mutedUntil
    localStorage.removeItem(KEYS.notificationMute)
  } catch {
    return null
  }
  return null
}

function readSidebarMode() {
  let mode = readPreference('mode', 'icon', ['icon', 'full'])

  // Earlier dashboard reveal behavior saved "full" while opening a route in
  // the sidebar. Migrate that accidental expanded state back to hover mode
  // once so the sidebar can collapse automatically again.
  try {
    const migrationKey = 'orvexa-sidebar-hover-mode-migrated-v1'
    if (!localStorage.getItem(migrationKey)) {
      if (mode === 'full') {
        mode = 'icon'
        localStorage.setItem(KEYS.mode, mode)
      }
      localStorage.setItem(migrationKey, 'true')
    }
  } catch {
    // The preference still works for this session without storage.
  }

  return mode
}

export default function useOrvexaLayout() {
  const [theme, setThemeState] = useState(() =>
    readPreference('theme', 'light', ['light', 'dark', 'system']),
  )
  const [sidebarMode, setSidebarModeState] = useState(readSidebarMode)
  const [sidebarTone, setSidebarToneState] = useState(() =>
    readPreference('tone', 'pearl', ['pearl', 'warm', 'dark']),
  )
  const [density, setDensityState] = useState(() =>
    readPreference('density', 'comfortable', ['comfortable', 'compact']),
  )
  const [motion, setMotionState] = useState(() =>
    readPreference('motion', 'standard', ['standard', 'reduced']),
  )
  const [accentTheme, setAccentThemeState] = useState(() =>
    readPreference('accent', 'green', ['green', 'yellow']),
  )
  const [notificationAlertsEnabled, setNotificationAlertsEnabledState] = useState(() => {
    try {
      return localStorage.getItem(KEYS.notificationAlerts) !== 'false'
    } catch {
      return true
    }
  })
  const [notificationMuteUntil, setNotificationMuteUntilState] = useState(readNotificationMute)
  const notificationAlertsActive =
    notificationAlertsEnabled &&
    notificationMuteUntil !== 'manual' &&
    typeof notificationMuteUntil !== 'number'

  useLayoutEffect(() => {
    const root = document.documentElement
    const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)')
    const applyTheme = () => {
      root.classList.toggle(
        'dark',
        theme === 'dark' || (theme === 'system' && Boolean(mediaQuery?.matches)),
      )
    }
    applyTheme()
    root.dataset.themePreference = theme
    root.dataset.sidebarMode = sidebarMode
    root.dataset.sidebarTone = sidebarTone
    root.dataset.density = density
    root.dataset.motion = motion
    root.dataset.accentTheme = accentTheme
    persist('theme', theme)
    persist('mode', sidebarMode)
    persist('tone', sidebarTone)
    persist('density', density)
    persist('motion', motion)
    persist('accent', accentTheme)
    if (theme !== 'system' || !mediaQuery) return undefined
    mediaQuery.addEventListener?.('change', applyTheme)
    return () => mediaQuery.removeEventListener?.('change', applyTheme)
  }, [theme, sidebarMode, sidebarTone, density, motion, accentTheme])

  useEffect(() => {
    try {
      localStorage.setItem(KEYS.notificationAlerts, String(notificationAlertsEnabled))
      if (notificationMuteUntil === null) {
        localStorage.removeItem(KEYS.notificationMute)
      } else {
        localStorage.setItem(KEYS.notificationMute, String(notificationMuteUntil))
      }
    } catch {
      // Preferences remain available in memory when storage is unavailable.
    }
  }, [notificationAlertsEnabled, notificationMuteUntil])

  useEffect(() => {
    if (typeof notificationMuteUntil !== 'number') return undefined
    const timeout = window.setTimeout(
      () => setNotificationMuteUntilState(null),
      Math.max(0, notificationMuteUntil - Date.now()),
    )
    return () => window.clearTimeout(timeout)
  }, [notificationMuteUntil])

  useEffect(() => {
    document.documentElement.lang = 'en'
    document.documentElement.dir = 'ltr'
    try {
      for (const key of RETIRED_KEYS) localStorage.removeItem(key)
    } catch {
      // Storage can be unavailable; nothing was stored then.
    }
  }, [])

  const setTheme = useCallback(
    (value) => setThemeState(['dark', 'system'].includes(value) ? value : 'light'),
    [],
  )
  const setSidebarMode = useCallback(
    (value) => setSidebarModeState(value === 'full' ? 'full' : 'icon'),
    [],
  )
  const setSidebarTone = useCallback(
    (value) => setSidebarToneState(['pearl', 'warm', 'dark'].includes(value) ? value : 'pearl'),
    [],
  )

  const setDensity = useCallback(
    (value) => setDensityState(value === 'compact' ? 'compact' : 'comfortable'),
    [],
  )
  const setMotion = useCallback(
    (value) => setMotionState(value === 'reduced' ? 'reduced' : 'standard'),
    [],
  )

  const setAccentTheme = useCallback(
    (value) => setAccentThemeState(value === 'yellow' ? 'yellow' : 'green'),
    [],
  )

  const setNotificationAlertsEnabled = useCallback((value) => {
    setNotificationAlertsEnabledState(Boolean(value))
    setNotificationMuteUntilState(null)
  }, [])

  const setNotificationMuteUntil = useCallback((value) => {
    if (value === 'manual' || (typeof value === 'number' && value > Date.now())) {
      setNotificationMuteUntilState(value)
    } else {
      setNotificationMuteUntilState(null)
    }
  }, [])

  return {
    theme,
    setTheme,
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
    notificationAlertsEnabled,
    notificationAlertsActive,
    notificationMuteUntil,
    setNotificationAlertsEnabled,
    setNotificationMuteUntil,
  }
}
