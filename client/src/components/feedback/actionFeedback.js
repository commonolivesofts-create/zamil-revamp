import { toast } from './toastStore.js'

// Tracks feedback objects that have already been shown as a toast, across all feedback bridges
// (`AdminUi.Feedback`, `RecruitmentToast`, `Wf2Feedback`), preventing duplicate popups.
export const announcedFeedback = new WeakSet()

export function showsInlineFeedback() {
  return typeof window === 'undefined' || /\/workflow-manager(\/|$)/.test(window.location.pathname)
}

export function inferSuccessTitle(message, explicitTitle) {
  if (typeof explicitTitle === 'string' && explicitTitle.trim()) return explicitTitle.trim()
  const text = String(message ?? '')
  if (/\bdeleted\b|\bتم حذف\b/i.test(text)) return 'Deleted'
  if (/\bremoved\b/i.test(text)) return 'Removed'
  if (/\b(resubmitted|submitted)\b/i.test(text)) return 'Submitted'
  if (/\bcancelled\b/i.test(text)) return 'Cancelled'
  if (/\bexported\b/i.test(text)) return 'Exported'
  if (
    /\b(updated|activated|deactivated|recorded|restored|recalculated|signed out|approved|rejected|reassigned|forwarded|resolved|dismissed|linked|unlinked)\b/i.test(
      text,
    )
  ) {
    return 'Updated'
  }
  if (/\b(saved|created|تم حفظ)\b/i.test(text)) return 'Saved'
  return 'Done'
}

export function inferErrorTitle(feedback, defaultTitle = 'Unable to complete action') {
  if (typeof feedback?.title === 'string' && feedback.title.trim()) return feedback.title.trim()
  if (feedback?.kind === 'unknown') return 'Confirmation needed'
  if (feedback?.permissionChanged) return 'Permission denied'
  if (feedback?.sessionEnded) return 'Session expired'
  if (feedback?.stale) return 'Update conflict'
  if (Array.isArray(feedback?.details) && feedback.details.length > 0) {
    return 'Check the highlighted fields'
  }
  return defaultTitle
}

export function normalizeSuccessFeedback(success, value, defaultTitle) {
  const raw = typeof success === 'function' ? success(value) : success
  if (!raw) return null
  if (typeof raw === 'string') {
    const message = raw.trim()
    if (!message) return null
    return { kind: 'success', title: inferSuccessTitle(message, defaultTitle), message, details: [] }
  }
  if (typeof raw === 'object') {
    const message = String(raw.message ?? '').trim()
    if (!message) return null
    const kind = ['success', 'info', 'warning', 'error'].includes(raw.kind) ? raw.kind : 'success'
    const title =
      kind === 'success'
        ? inferSuccessTitle(message, raw.title ?? defaultTitle)
        : raw.title || defaultTitle
    const details = Array.isArray(raw.details) ? raw.details : []
    return { kind, ...(title ? { title } : {}), message, details }
  }
  return null
}

/** Standard feedback payload for saving or updating a record. */
export function recordFeedback(
  entity,
  reference,
  { updated = false, draft = false, suffix = '' } = {},
) {
  const label = reference ? `${entity} ${reference}` : entity
  const tail = suffix ? ` ${suffix}` : ''
  if (updated) {
    return { title: 'Updated', message: `${label} updated.${tail}` }
  }
  return {
    title: 'Saved',
    message: `${label} saved${draft ? ' as a draft' : ''}.${tail}`,
  }
}

/** Standard feedback payload for deleting a record. */
export function deleteFeedback(entity, reference) {
  const label = reference ? `${entity} ${reference}` : entity
  return { title: 'Deleted', message: `${label} deleted.` }
}

/**
 * Raises a global toast once for a feedback object. Skips transport / 5xx write failures
 * (`unknown` or `globalWriteFailure`) because `apiClient` already surfaces those globally.
 */
export function announceFeedback(
  feedback,
  { defaultSuccessTitle, defaultErrorTitle = 'Unable to complete action' } = {},
) {
  if (!feedback || feedback.toasted || announcedFeedback.has(feedback)) return false
  announcedFeedback.add(feedback)
  if (feedback.globalWriteFailure || feedback.kind === 'unknown') return false

  const { kind, message, details = [] } = feedback
  if (kind === 'success') {
    toast.success(message, {
      title: inferSuccessTitle(message, feedback.title ?? defaultSuccessTitle),
      details,
    })
    return true
  }
  if (kind === 'info') {
    toast.info(message, { title: feedback.title || 'For your information', details })
    return true
  }
  if (kind === 'warning') {
    toast.warning(message, { title: feedback.title || 'Please check', details })
    return true
  }
  toast.error(message, { title: inferErrorTitle(feedback, defaultErrorTitle), details })
  return true
}
