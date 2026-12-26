import { useCallback } from 'react'
import { canAccessRoute, findAppRoute } from '@/config/appNavigation.js'
import usePermissions from '@/features/access/usePermissions.js'

/** `canOpen(path)`: may the signed-in person open that page? For links to other modules. */
export function useCanOpen() {
  const access = usePermissions()
  return useCallback((path) => canAccessRoute(findAppRoute(path), access), [access])
}
