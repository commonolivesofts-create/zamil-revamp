// Training Hub messages beside the Workflow Manager V2 ones in the header bell: loading them
// without disturbing the bell, and one list and one unread number out of the two. Pure.
import { hubLink } from './trainingHubPaths.js'

/** Newest rows of each source in the bell's "All" list. */
export const ROWS_PER_SOURCE = 5

const time = (value) => {
  const at = typeof value === 'number' ? value : Date.parse(value)
  return Number.isFinite(at) ? at : 0
}

/**
 * Loads the messages. Never throws for a failed answer, so one source cannot raise the app-wide
 * "service unavailable" notice or empty the other's list:
 *   ready   { items }
 *   failed  { items: the last known ones, retry offered }
 *   off     no hub profile, no access or the module is off on the server: say nothing, stop asking
 * A cancelled request is passed on; useResource expects it.
 */
export async function loadHubNotifications(api, signal, last = []) {
  try {
    const rows = await api.notifications(signal)
    if (!Array.isArray(rows)) return { status: 'failed', items: last }
    return { status: 'ready', items: rows }
  } catch (error) {
    if (signal?.aborted || error?.code === 'ABORTED') throw error
    if (error?.status === 403 || error?.status === 404) return { status: 'off', items: [] }
    return { status: 'failed', items: last }
  }
}

export const hubUnread = (items) => items.filter((item) => !item.read).length

/** The badge: what is known of both. null only when neither source has answered. */
export function combinedUnread(workflowUnread, hub) {
  if (!hub || hub.status === 'off') return workflowUnread
  const training = hubUnread(hub.items)
  if (workflowUnread === null) return hub.status === 'ready' ? training : null
  return workflowUnread + training
}

/** Both sources in one list, newest first: { key, source, createdAt, unread, item }. */
export function mergeNotifications(workflow, hub, view = 'ALL') {
  const workflowRows = workflow.map((item) => ({
    key: `wf2-${item.notificationId}`,
    source: 'WORKFLOW',
    createdAt: item.createdAt,
    unread: !item.readAt,
    item,
  }))
  const hubRows = hub.map((item) => ({
    key: `th-${item.id}`,
    source: 'TRAINING',
    createdAt: item.createdAt,
    unread: !item.read,
    path: hubLink(item.link),
    item,
  }))
  if (view === 'WORKFLOW') return workflowRows
  if (view === 'TRAINING') return hubRows
  return [...workflowRows.slice(0, ROWS_PER_SOURCE), ...hubRows.slice(0, ROWS_PER_SOURCE)].sort(
    (a, b) => time(b.createdAt) - time(a.createdAt),
  )
}

/** The items with one (or, without an id, every) message marked as read. */
export const withRead = (items, id) =>
  items.map((item) =>
    !item.read && (id === undefined || item.id === id) ? { ...item, read: true } : item,
  )
