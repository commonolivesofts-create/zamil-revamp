import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import useAuth from '@/features/auth/useAuth.js'
import { PermissionContext } from './PermissionContext.js'
import { permissionService } from './permissionService.js'
import { createPermissionStore, resolveAccess } from './permissionStore.js'

// Follows the authentication state without changing it. Race handling
// (revisions, aborts, stale or foreign responses) lives in permissionStore.js.
export default function PermissionProvider({ children }) {
  const { status, user } = useAuth()
  // Permissions follow only the signed-in user's id (see authenticatedSubject in
  // permissionStore.js). Depending on the id, not the user object, keeps the context value when
  // the profile changes (e.g. a new photo), so every usePermissions() consumer is not re-rendered.
  const userId = user?.id
  const [store] = useState(() => createPermissionStore({ service: permissionService }))
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)

  useEffect(() => {
    void store.sync({ status, user: { id: userId } })
  }, [store, status, userId])

  // Cleanup aborts any request and clears permissions (React Strict Mode safe:
  // the re-run sync effect loads them again).
  useEffect(() => () => store.clear(), [store])

  const value = useMemo(() => {
    const access = resolveAccess(snapshot, { status, user: { id: userId } })
    return Object.freeze({
      status: access.status,
      mfaVerified: access.mfaVerified,
      adminMfaRequired: access.adminMfaRequired,
      permissions: access.permissions,
      errorCode: access.errorCode,
      has: access.has,
      can: (key) => access.status === 'ready' && access.has(key) === true,
      reload: store.reload,
    })
  }, [snapshot, status, userId, store])

  return <PermissionContext.Provider value={value}>{children}</PermissionContext.Provider>
}
