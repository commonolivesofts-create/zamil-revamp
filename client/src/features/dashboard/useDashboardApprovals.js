import { useEffect } from 'react'

import useAuth from '@/features/auth/useAuth.js'
import usePermissions from '@/features/access/usePermissions.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { wf2Service } from '@/features/workflow-manager-v2/wf2Service.js'
import { WF2 } from '@/features/workflow-manager-v2/wf2Model.js'

const PREVIEW_SIZE = 5
const REFRESH_INTERVAL = 30000

export default function useDashboardApprovals() {
  const { user, status } = useAuth()
  const access = usePermissions()

  const userId = user?.id

  const enabled =
    status === 'authenticated' &&
    Boolean(userId) &&
    access.status === 'ready' &&
    access.can(WF2.WORKLIST_VIEW)

  const approvals = useResource(
    enabled
      ? `dashboard-approvals:${userId}`
      : null,
    (signal) =>
      wf2Service.worklist(
        {
          tab: 'APPROVALS',
          page: 1,
          pageSize: PREVIEW_SIZE,
        },
        { signal },
      ),
  )

  const { reload } = approvals

  useEffect(() => {
    if (!enabled) return undefined

    const refresh = () => {
      if (document.visibilityState === 'visible') {
        reload()
      }
    }

    const timer = window.setInterval(
      refresh,
      REFRESH_INTERVAL,
    )

    window.addEventListener('focus', refresh)

    document.addEventListener(
      'visibilitychange',
      refresh,
    )

    return () => {
      window.clearInterval(timer)

      window.removeEventListener('focus', refresh)

      document.removeEventListener(
        'visibilitychange',
        refresh,
      )
    }
  }, [enabled, userId, reload])

  const items = approvals.data?.items ?? []
  const total = approvals.data?.pagination?.total ?? null

  const hasLoaded =
    enabled &&
    approvals.status === 'ready' &&
    Array.isArray(approvals.data?.items)

  const isLoading =
    enabled &&
    approvals.status === 'loading'

  const isError =
    enabled &&
    approvals.status === 'error'

  const isEmpty =
    hasLoaded &&
    total === 0 &&
    items.length === 0

  return {
    ...approvals,
    enabled,
    items,
    total,
    hasLoaded,
    isLoading,
    isError,
    isEmpty,
  }
}