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
import { isAccountant, isApprover } from '../ehRules.js'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-recruitment-responsive.css'
import '@/styles/hr-insight-report.css'
import '@/styles/expense-hub.css'

// What the page says to someone it is not for. The menu cannot hide these pages: approval steps
// come from the hub's own data, not from a permission.
const CLOSED = Object.freeze({
  approver: {
    icon: 'clipboard-check',
    title: 'You have no approval step',
    text: 'This page is for line managers and people with an Expense Hub approval role. Reports you submit are on My expense reports.',
  },
  accountant: {
    icon: 'shield-check',
    title: 'You are not an Expense Hub accountant',
    text: 'Only people with the Accountant approval role audit reports. Your administrator assigns it in Roles and scope.',
  },
  devTools: {
    icon: 'flask-conical',
    title: 'Test tools are switched off',
    text: 'This page exists only on test servers.',
  },
  needs: {
    icon: 'lock',
    title: 'You do not have access to this page',
    text: 'Ask your administrator if you need it.',
  },
})

const closedBy = (access, needs, value) => {
  if (needs && !needs.some(value.can)) return 'needs'
  if (access === 'approver' && !value.isApprover) return 'approver'
  if (access === 'accountant' && !value.isAccountant) return 'accountant'
  if (access === 'devTools' && !value.me.devTools) return 'devTools'
  return null
}

/**
 * An Expense Hub page in the HR module's frame (`zrv-hr`), like ThPage and AttPage: breadcrumb,
 * animated title, optional subtitle and header actions. It first resolves the caller's profile
 * (GET /me, cached across pages) so every child can `useExpenseHub()`; someone without an active
 * profile sees the server's explanation once.
 *
 * `access`: `approver` | `accountant` | `devTools`, for pages without a permission of their own;
 * `needs`: permission keys, any one of which opens the page (a page with one permission leaves
 * that to its registry entry). Everyone else gets an explanation instead of the children.
 * `bare`: the page draws its own HR header (InsightReport, RecruitmentShell, dashboard).
 * `skeleton`: ContentSkeleton variant while the profile loads.
 */
export default function EhPage({
  title,
  subtitle,
  actions,
  access,
  needs,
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
        isApprover: isApprover(me.data.capabilities),
        isAccountant: isAccountant(me.data.capabilities),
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

  const closed = value && closedBy(access, needs, value)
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
