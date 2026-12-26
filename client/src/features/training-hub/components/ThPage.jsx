import { useCallback, useEffect, useMemo } from 'react'
import ContentSkeleton from '@/components/feedback/ContentSkeleton.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { RecruitmentHeader } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import { publishNavigationFacts } from '@/config/navigationFacts.js'
import useAuth from '@/features/auth/useAuth.js'
import { setSharedLoadOwner } from '../sharedLoad.js'
import { TrainingHubContext } from '../TrainingHubContext.js'
import { trainingHubFacts } from '../trainingHubFacts.js'
import { invalidateMe, loadMe } from '../trainingHubMe.js'
import { TH_BREADCRUMB } from '../thFormat.js'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-recruitment-responsive.css'
import '@/styles/training-hub.css'

/**
 * A Training Hub page in the HR module's frame (`zrv-hr`): breadcrumb, animated title, optional
 * subtitle and header actions, exactly like the Talent Management and Recruitment pages.
 *
 * It first resolves the caller's Training Hub profile (cached across pages) so every child can
 * `useTrainingHub()`; a Zamil user without an active profile sees the server's message once.
 *
 * `bare`: the page renders its own HR header (InsightReport report pages); ThPage then only
 * provides the profile context and the loading/error state.
 * `skeleton`: ContentSkeleton variant shown while the profile loads (`table`, `dashboard`, `form`…).
 * `variant`: extra `zrv-hr--<variant>` class (`report` for tables and workspaces, the default).
 */
export default function ThPage({
  title,
  subtitle,
  description,
  actions,
  bare = false,
  variant = 'report',
  skeleton = 'table',
  children,
}) {
  const { user } = useAuth()
  // Shared Training Hub loads belong to this user; keyed by user so a new sign-in refetches.
  setSharedLoadOwner(user?.id)
  const me = useResource(`training-hub:me:${user?.id ?? ''}`, loadMe, {
    preserveDataOnError: true,
  })
  // The menu lists the pages for managers, trainers and approvers by what this answer says.
  const userId = user?.id
  useEffect(() => {
    if (me.data) publishNavigationFacts(userId, trainingHubFacts(me.data))
  }, [me.data, userId])
  const { reload } = me
  const reloadMe = useCallback(() => {
    invalidateMe()
    reload()
  }, [reload])
  const value = useMemo(() => ({ me: me.data, reloadMe }), [me.data, reloadMe])

  if (!me.data && me.status === 'loading') {
    return (
      <div className="zrv-route-loading">
        <ContentSkeleton variant={skeleton} label={`Loading ${title}`} pageChrome stats />
      </div>
    )
  }

  const body = me.data ? (
    <TrainingHubContext.Provider value={value}>{children}</TrainingHubContext.Provider>
  ) : (
    <ResourceState resource={me} label="your Training Hub profile">
      {() => null}
    </ResourceState>
  )
  if (bare && me.data) return body

  return (
    <div className={`zrv-hr zrv-hr--${variant} th-page`}>
      <RecruitmentHeader
        title={title}
        subtitle={subtitle ?? description}
        breadcrumb={TH_BREADCRUMB}
        rightContent={actions ? <div className="th-head-actions">{actions}</div> : null}
      />
      {body}
    </div>
  )
}
