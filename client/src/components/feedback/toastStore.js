// Global toast notifications (top-right of every page). A plain store so any code — React or
// not, including the API client — can raise one; <Toaster /> renders it. Pure JavaScript so the
// Node-native tests load it.
//
// toast.error('Message', { title, details, duration, key }) · toast.success(…) · toast.info(…)
// · toast.warning(…). Error toasts close active shared dialogs; warnings can opt in with
// `closeDialogs: true`. The same `key` (default: kind + title + message) shown again within
// DEDUPE_MS refreshes the visible toast instead of stacking a copy. At most MAX_VISIBLE stay;
// the oldest goes first. Errors stay longer than successes; `duration: 0` keeps one until closed.

export const MAX_VISIBLE = 4
export const DEDUPE_MS = 4000
const DEFAULT_DURATION = Object.freeze({ success: 4000, info: 5000, warning: 7000, error: 8000 })
const DEFAULT_TITLE = Object.freeze({
  success: 'Done',
  info: 'For your information',
  warning: 'Please check',
  error: 'Something went wrong',
})
export const TOAST_KINDS = Object.freeze(Object.keys(DEFAULT_DURATION))

const MAX_DETAILS = 5
const shortList = (details) => {
  const items = (Array.isArray(details) ? details : []).map(String).filter(Boolean)
  return items.length > MAX_DETAILS
    ? [...items.slice(0, MAX_DETAILS - 1), `and ${items.length - (MAX_DETAILS - 1)} more`]
    : items
}

export function createToastStore({ now = () => Date.now() } = {}) {
  let toasts = Object.freeze([])
  let sequence = 0
  const listeners = new Set()
  const dialogCloseListeners = new Set()
  const emit = () => listeners.forEach((listener) => listener())
  const emitDialogClose = () => dialogCloseListeners.forEach((listener) => listener())
  const set = (next) => {
    toasts = Object.freeze(next)
    emit()
  }

  function show({
    kind = 'info',
    title,
    message,
    details = [],
    duration,
    key,
    action,
    closeDialogs,
  } = {}) {
    const safeKind = TOAST_KINDS.includes(kind) ? kind : 'info'
    const shouldCloseDialogs = closeDialogs ?? safeKind === 'error'
    const text = String(message ?? '').trim()
    const heading = String(title ?? DEFAULT_TITLE[safeKind]).trim()
    if (!text && !heading) return null
    const dedupeKey = key ?? `${safeKind}|${heading}|${text}`
    const at = now()
    const existing = toasts.find((item) => item.key === dedupeKey && at - item.createdAt < DEDUPE_MS)
    if (existing) {
      const refreshed = { ...existing, createdAt: at, version: existing.version + 1 }
      set(toasts.map((item) => (item.id === existing.id ? Object.freeze(refreshed) : item)))
      if (shouldCloseDialogs) emitDialogClose()
      return existing.id
    }
    sequence += 1
    const toast = Object.freeze({
      id: `toast-${sequence}`,
      key: dedupeKey,
      kind: safeKind,
      title: heading,
      message: text,
      details: Object.freeze(shortList(details)),
      duration: Number.isFinite(duration) && duration >= 0 ? duration : DEFAULT_DURATION[safeKind],
      action: action && typeof action.onClick === 'function' && action.label ? Object.freeze({ ...action }) : null,
      createdAt: at,
      version: 0,
    })
    set([...toasts, toast].slice(-MAX_VISIBLE))
    if (shouldCloseDialogs) emitDialogClose()
    return toast.id
  }

  function dismiss(id) {
    if (toasts.some((item) => item.id === id)) set(toasts.filter((item) => item.id !== id))
  }

  return Object.freeze({
    show,
    dismiss,
    clear: () => set([]),
    success: (message, options = {}) => show({ ...options, kind: 'success', message }),
    info: (message, options = {}) => show({ ...options, kind: 'info', message }),
    warning: (message, options = {}) => show({ ...options, kind: 'warning', message }),
    error: (message, options = {}) => show({ ...options, kind: 'error', message }),
    getSnapshot: () => toasts,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    subscribeDialogClose: (listener) => {
      dialogCloseListeners.add(listener)
      return () => dialogCloseListeners.delete(listener)
    },
  })
}

/** The application's single toast store. */
export const toast = createToastStore()
