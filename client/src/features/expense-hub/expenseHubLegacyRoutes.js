// Addresses Expense Hub no longer has: bookmarks and links in earlier emails still open the page
// that took over. `routeId` is the destination's, so the redirect exists only while that page does
// and follows its permission (AppRouteAccess).
import { EH_PATHS, EH_ROOT } from './expenseHubPaths.js'

const moved = (path, to, routeId) => Object.freeze({ path: `${EH_ROOT}/${path}`, to, routeId })

export const EH_MOVED = Object.freeze([
  moved('approvals', '/workflow-manager-v2/worklist', 'wf2-worklist'),
  moved('setup/approval-rules', EH_PATHS.options, 'eh-setup-options'),
  moved('setup/roles', EH_PATHS.options, 'eh-setup-options'),
])

/** Router entries (relative paths, as in app/router.jsx); `redirectTo(to)`: the redirect element. */
export const expenseHubLegacyRoutes = (redirectTo) =>
  EH_MOVED.map(({ path, to, routeId }) => ({
    path: path.slice(1),
    handle: { routeId },
    element: redirectTo(to),
  }))
