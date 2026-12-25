import { useCallback, useMemo } from 'react'
import ContentSkeleton from '@/components/feedback/ContentSkeleton.jsx'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { RecruitmentHeader } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import { setSharedLoadOwner } from '@/features/training-hub/sharedLoad.js'
import useAuth from '@/features/auth/useAuth.js'
import { ExpenseHubContext } from '../ExpenseHubContext.js'
import { invalidateMe, loadMe } from '../expenseHubMe.js'
import { EH_BREADCRUMB } from '../ehFormat.js'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-recruitment-responsive.css'
import '@/styles/hr-insight-report.css'
import '@/styles/expense-hub.css'

// Why a page that is in the menu, or a test page reached by its address, has nothing to show.
const CLOSED = Object.freeze({
  devTools: {
    icon: 'flask-conical',
    title: 'Test tools are switched off',
    text: 'This page exists only on test servers.',
  },
  covers: {
    icon: 'building-2',
    title: 'No business unit to show',
    text: 'Your role covers none of the business units on this page. Your administrator sets them on your role in Security Administration.',
  },
})

const NONE = Object.freeze([])
const closedBy = ({ devToolsOnly, covers }, { me, units }) =>
  devToolsOnly && !me.devTools ? 'devTools' : covers && !units(covers).length ? 'covers' : null

/**
 * An Expense Hub page in the HR module's frame (`zrv-hr`), like ThPage and AttPage: breadcrumb,
 * animated title, optional subtitle and header actions. It first resolves the caller's profile
 * (GET /me, cached across pages) so every child can `useExpenseHub()`; someone without an active
 * profile sees the server's explanation once.
 *
 * Who may open a page is its registry entry's permission alone, so the menu and the page always
 * agree. `covers`: the permission whose business units the page shows (none: it says so).
 * `devToolsOnly`: exists only on servers with the test tools on.
 * `bare`: the page draws its own HR header (InsightReport, RecruitmentShell, dashboard).
 * `skeleton`: ContentSkeleton variant while the profile loads.
 */
export default function EhPage({
  title,
  subtitle,
  actions,
  covers,
  devToolsOnly = false,
  bare = false,
  variant = 'report',
  skeleton = 'table',
  children,
}) {
  const { user } = useAuth()
  setSharedLoadOwner(user?.id)
  const me = useResource(`expense-hub:me:${user?.id ?? ''}`, loadMe, { preserveDataOnError: true })
  const { reload } = me
  const reloadMe = useCallback(() => {
    invalidateMe()
    reload()
  }, [reload])
  const value = useMemo(
    () =>
      me.data && {
        me: me.data,
        can: (permission) => me.data.permissions.includes(permission),
        units: (permission) => me.data.businessUnits?.[permission] ?? NONE,
        reloadMe,
      },
    [me.data, reloadMe],
  )

  if (!me.data && me.status === 'loading')
    return (
      <div className="zrv-route-loading">
        <ContentSkeleton variant={skeleton} label={`Loading ${title}`} pageChrome stats />
      </div>
    )

  const closed = value && closedBy({ devToolsOnly, covers }, value)
  const body = value ? (
    closed ? (
      <EmptyState {...CLOSED[closed]} />
    ) : (
      <ExpenseHubContext.Provider value={value}>{children}</ExpenseHubContext.Provider>
    )
  ) : me.error?.status === 403 ? (
    <EmptyState
      icon="user-round-x"
      title="No Expense Hub profile"
      text={me.error.message}
      action={
        <button type="button" className="btn-secondary" onClick={reloadMe}>
          Check again
        </button>
      }
    />
  ) : me.error?.status === 404 ? (
    // The server answers /me for everyone once its module is on, so this is the switch.
    <EmptyState
      icon="lock"
      title="Expense Hub is switched off on this server"
      text={
        import.meta.env.DEV
          ? 'Set EXPENSE_HUB_MODULE_ENABLED=true in server/.env. Add EXPENSE_HUB_DATA_MODE=memory to try it with demo data.'
          : 'Please try again later or tell your administrator.'
      }
    />
  ) : (
    <ResourceState resource={me} label="your Expense Hub profile">
      {() => null}
    </ResourceState>
  )
  if (bare && value && !closed) return body

  return (
    <div className={`zrv-hr zrv-hr--${variant} eh-page`}>
      <RecruitmentHeader
        title={title}
        subtitle={subtitle}
        breadcrumb={EH_BREADCRUMB}
        rightContent={
          actions && value && !closed ? <div className="eh-head-actions">{actions}</div> : null
        }
      />
      {body}
    </div>
  )
}
