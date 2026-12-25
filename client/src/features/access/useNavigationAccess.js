import { useMemo, useSyncExternalStore } from 'react'
import {
  navigationFactsOf,
  navigationFactsSnapshot,
  subscribeNavigationFacts,
} from '@/config/navigationFacts.js'
import useAuth from '@/features/auth/useAuth.js'
import usePermissions from './usePermissions.js'

// usePermissions() plus `facts`, what the menu knows about the user besides permissions
// (config/navigationFacts.js). For the places that list pages: the sidebar, the command palette
// and the dashboard.
export default function useNavigationAccess() {
  const access = usePermissions()
  const { user } = useAuth()
  const snapshot = useSyncExternalStore(
    subscribeNavigationFacts,
    navigationFactsSnapshot,
    navigationFactsSnapshot,
  )
  const facts = navigationFactsOf(snapshot, user?.id)
  return useMemo(() => ({ ...access, facts }), [access, facts])
}
