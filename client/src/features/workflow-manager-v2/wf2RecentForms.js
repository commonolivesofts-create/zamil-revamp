// A tiny, best-effort memory of the forms someone has worked on recently in this browser.
// It only ranks suggestions; nothing here is required for a workflow to work.

const KEY = 'zrv-wf2-recent-forms'
const LIMIT = 8

export function recentFormIds() {
  try {
    const ids = JSON.parse(window.localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function rememberForm(formId) {
  if (!formId) return
  try {
    const ids = [formId, ...recentFormIds().filter((id) => id !== formId)].slice(0, LIMIT)
    window.localStorage.setItem(KEY, JSON.stringify(ids))
  } catch {
    // Storage may be unavailable; suggestions simply fall back to form update time.
  }
}
