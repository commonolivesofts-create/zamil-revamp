// The route and navigation configuration of the signed-in application, derived
// from the developer-controlled module registry (config/registry/). The
// sidebar, the command palette, the protected-route guard and
// permission-controlled actions all decide access through routeAccess() here,
// so no surface can show or open a page that another one would refuse.
//
// Access is decided only from the backend's already-resolved effective
// permissions (GET /access-control/me/permissions), never from role names or
// identities. The backend still authorizes every API request.
import { orvexaDemoRoutes } from './orvexaRoutes.js'
import { templateDemosAvailable } from './authRouting.js'
import { NAVIGATION_GROUPS, registry } from './registry/index.js'
import { resolveExternalHref } from './externalDestinations.js'

// Each navigation entry (registry `entries`, in display order):
// `permission`: required effective permission `MODULE.RESOURCE:ACTION` (none =
// any signed-in user). `alsoRequires`: further permissions the page needs to
// work at all (the account and role pickers read lists guarded by another
// permission). `anyOf`: at least one of these is needed as well. `listedWhen`: who sees the entry
// listed; it never decides access (isListed below). `requiresMfa`: the backend also requires an MFA-verified session
// (every SECURITY_ADMINISTRATION permission). `nav: false`: a detail page
// reached from another page (path parameters); guarded like any page but never
// listed in the sidebar or command palette. `implemented: false`: an approved
// destination that is not available (or switched off by `enabledBy`); never
// routed, listed or searchable, so no placeholder screen appears.
// Security audit stays unimplemented: the backend
// has no audit retrieval API.
// Internal entries (`path`) are React routes. External entries
// (`type: 'external'`) carry a resolved https `href`, are never routed or
// matched as a route, and are hidden when their destination does not resolve.
// Internal entries with `enabledBy: { env: 'VITE_FEATURE_<NAME>' }` are switched
// by that public build-time variable: 'true' shows them, 'false' hides them,
// and when it is unset they show only in development builds. A switched-off
// entry is not implemented: never routed, listed or searchable.
// External entries with `replacedBy: { env: 'VITE_FEATURE_<NAME>' }` are hidden
// (not implemented) while that in-app module is switched on.
// `import.meta.env` is absent under plain Node, which the native tests use.
const buildEnv = import.meta.env ?? {}

export function isFeatureEnabled(enabledBy, env = buildEnv) {
  if (!enabledBy) return true
  const value = env?.[enabledBy.env]
  if (value === 'true') return true
  if (value === 'false') return false
  return env?.DEV === true
}

// The registry entries as this build sees them (`env` is replaceable for tests only).
export function resolveNavigationEntries(entries, env = buildEnv) {
  return Object.freeze(
    entries.map((entry) => {
      if (entry.type !== 'external') {
        if (!entry.enabledBy || isFeatureEnabled(entry.enabledBy, env)) return entry
        const switchedOff = { ...entry, implemented: false }
        if (entry.order !== undefined)
          Object.defineProperty(switchedOff, 'order', { value: entry.order })
        return Object.freeze(switchedOff)
      }
      const href = resolveExternalHref(entry.href, env)
      const replaced = Boolean(entry.replacedBy) && isFeatureEnabled(entry.replacedBy, env)
      const resolved = {
        ...entry,
        href,
        implemented: entry.implemented && href !== null && !replaced,
      }
      if (entry.order !== undefined)
        Object.defineProperty(resolved, 'order', { value: entry.order })
      return Object.freeze(resolved)
    }),
  )
}

export const navigationEntries = resolveNavigationEntries(registry.entries)

export const navigationSections = NAVIGATION_GROUPS

// Internal application routes only.
export const appRoutes = Object.freeze(
  navigationEntries.filter((entry) => entry.type !== 'external'),
)

// Permission identities used by the Security Administration navigation,
// named RESOURCE_ACTION (for example USER_ACCOUNTS_VIEW).
export const PERMISSIONS = Object.freeze(
  Object.fromEntries(
    navigationEntries
      .flatMap((entry) => [entry.permission, ...(entry.alsoRequires || [])])
      .filter((key) => key?.startsWith('SECURITY_ADMINISTRATION.'))
      .map((key) => [key.slice(key.indexOf('.') + 1).replace(':', '_'), key]),
  ),
)

export const implementedRoutes = Object.freeze(appRoutes.filter((route) => route.implemented))

// `/security/users/:userId` matches `/security/users/105`; a parameter matches one non-empty segment.
function matchesPath(pattern, path) {
  const expected = pattern.split('/')
  const actual = path.split('/')
  return (
    expected.length === actual.length &&
    expected.every((segment, index) =>
      segment.startsWith(':') ? actual[index] !== '' : segment === actual[index],
    )
  )
}

export function findAppRoute(pathname) {
  if (typeof pathname !== 'string') return null
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  return (
    appRoutes.find((route) => route.path === path) ||
    appRoutes.find((route) => matchesPath(route.path, path)) ||
    null
  )
}

// Access decision for one route, given the permission state
// ({ status, mfaVerified, has }) exposed by usePermissions():
//   allowed | pending (still loading) | error (could not be loaded) |
//   denied | mfa_required | unavailable (not implemented or unknown).
// Default deny: anything other than `allowed` never renders or lists the route.
export function routeAccess(route, access) {
  if (!route?.implemented) return 'unavailable'
  if (!route.permission) return 'allowed'
  if (access?.status === 'loading') return 'pending'
  if (access?.status === 'error') return 'error'
  if (access?.status !== 'ready' || typeof access.has !== 'function') return 'denied'
  if (![route.permission, ...(route.alsoRequires || [])].every((key) => access.has(key) === true))
    return 'denied'
  if (route.anyOf && !route.anyOf.some((key) => access.has(key) === true)) return 'denied'
  // The MFA condition mirrors the backend: waived only when the server reports the
  // local-development exception (adminMfaRequired === false); the session is still unverified.
  if (route.requiresMfa && access.mfaVerified !== true && access.adminMfaRequired !== false)
    return 'mfa_required'
  return 'allowed'
}

export const canAccessRoute = (route, access) => routeAccess(route, access) === 'allowed'

// Whether an entry the user may open is also listed for them (`listedWhen`). `access.facts` holds
// what is known about the user (config/navigationFacts.js); an unknown fact keeps the entry listed,
// so nobody misses a page because something has not loaded.
export function isListed(route, access) {
  const rule = route.listedWhen
  if (!rule) return true
  if (rule.anyOf.some((key) => access?.has?.(key) === true)) return true
  return rule.facts.some((name) => access?.facts?.[name] !== false)
}

// Sidebar sections containing only listed entries (internal routes and
// resolved external destinations) the user may open; empty sections are
// omitted. `routes` is replaceable for tests only.
export function authorizedNavigation(access, routes = navigationEntries) {
  return navigationSections
    .map((section) => ({
      ...section,
      items: routes.filter(
        (route) =>
          route.section === section.id &&
          route.nav !== false &&
          canAccessRoute(route, access) &&
          isListed(route, access),
      ),
    }))
    .filter((section) => section.items.length)
}

// Command palette entries: the same authorized entries as the sidebar. An
// external entry carries `href` instead of `path`. Template demo pages are
// added only in the development preview, never for a session.
export function paletteCommands(access, authStatus, routes = navigationEntries) {
  const commands = authorizedNavigation(access, routes).flatMap((section) =>
    section.items.map((route) =>
      route.type === 'external'
        ? {
            id: route.id,
            label: route.label,
            icon: route.icon,
            href: route.href,
            external: true,
            group: section.label,
          }
        : {
            id: route.id,
            label: route.label,
            icon: route.icon,
            path: route.path,
            group: section.label,
          },
    ),
  )
  if (!templateDemosAvailable(authStatus)) return commands
  return [
    ...commands,
    ...orvexaDemoRoutes
      .filter((demo) => demo.path.startsWith('/demo/'))
      .map((demo) => ({
        id: `demo-${demo.id}`,
        label: demo.label,
        icon: demo.icon,
        path: demo.path,
        group: 'Template demos (preview only)',
      })),
  ]
}

export function searchCommands(commands, query, limit = 12) {
  const term = String(query ?? '')
    .trim()
    .toLowerCase()
  return commands
    .filter((item) => `${item.label} ${item.group}`.toLowerCase().includes(term))
    .slice(0, limit)
}
