import { useCallback, useState } from 'react'
import { AdminPage, SecurityStatCard } from '../components/AdminUi.jsx'
import UserDirectory from '../components/UserDirectory.jsx'

import { useResource } from '../useAdminData.js'
import { isGlobalDataLoadFailure } from '@/services/api/apiClient.js'
import GlobalErrorScreen from '@/components/feedback/GlobalErrorScreen.jsx'

import '@/styles/security-user-roles.css'
import { loadAllAccountTotals } from '../accountTotals.js'

const SUMMARY_CARDS = Object.freeze([
  {
    id: 'total',
    label: 'Total accounts',
    icon: 'users-round',
    tone: 'good',
  },
  {
    id: 'active',
    label: 'Active accounts',
    icon: 'circle-check',
    tone: 'good',
  },
  {
    id: 'enrolled',
    label: 'Authenticator enrolled',
    icon: 'shield-check',
    tone: 'good',
  },
  {
    id: 'locked',
    label: 'Locked accounts',
    icon: 'lock-keyhole',
    tone: 'amber',
  },
])

function readTotal(result) {
  const total = result?.pagination?.total

  if (typeof total !== 'number' || !Number.isFinite(total) || total < 0) {
    throw new Error('The accounts API did not return a valid total count.')
  }

  return total
}

// Shared with the Users and Permission overrides pages (accountTotals.js).
const loadRoleStatistics = () => loadAllAccountTotals(readTotal)

function calculatePercentage(value, total) {
  if (!total || !Number.isFinite(value)) {
    return '0.0%'
  }

  return `${((value / total) * 100).toFixed(1)}%`
}

// ======================================================
// MAIN USER ROLES PAGE
// ======================================================

export default function UserRolesPage() {
  // Existing statistics resource.

  const statistics = useResource('user-roles:account-statistics', loadRoleStatistics)
  const globalStatisticsFailure =
    statistics.status === 'error' &&
    (isGlobalDataLoadFailure(statistics.error) || statistics.error?.code === 'ABORTED')

  const loading = statistics.status === 'loading'
  const [retryDirectory, setRetryDirectory] = useState(null)
  const reportDirectoryFailure = useCallback((failed, retry) => {
    setRetryDirectory(failed ? () => retry : null)
  }, [])
  const pageDataFailure = globalStatisticsFailure || Boolean(retryDirectory)

  const data = statistics.status === 'ready' ? statistics.data : null

  // Existing summary values.

  const summaryValues = {
    total: data?.total ?? 0,
    active: data?.active ?? 0,
    enrolled: data?.enrolled ?? 0,
    locked: data?.locked ?? 0,
  }
  const retryPageData = () => {
    if (globalStatisticsFailure) statistics.reload()
    retryDirectory?.()
  }

  return (
    <div className="zrv-user-roles-page">
      <AdminPage
        eyebrow="Security Administration"
        title="User roles"
        description="Choose an account to review its roles and effective access, or to assign and revoke roles."
      >
        {/* ======================================
            FOUR ACCOUNT SUMMARY CARDS
           ====================================== */}

        <div hidden={pageDataFailure}>
          <section className="zrv-user-roles-summary" aria-label="Account statistics">
            <div className="zrv-admin-stats zrv-user-roles-summary__grid">
              {SUMMARY_CARDS.map((card) => {
                const value = summaryValues[card.id]

                const percentage =
                  card.id === 'total' ? null : calculatePercentage(value, summaryValues.total)

                return (
                  <SecurityStatCard
                    key={card.id}
                    label={card.label}
                    icon={card.icon}
                    tone={card.tone}
                    value={value}
                    percentage={percentage}
                    loading={loading || !data}
                  />
                )
              })}
            </div>

            {/* Statistics error */}

            {statistics.status === 'error' && !globalStatisticsFailure ? (
              <div className="zrv-user-roles-summary__error" role="alert">
                <span>Account statistics could not be loaded.</span>

                <button type="button" className="btn-secondary" onClick={statistics.reload}>
                  Retry
                </button>
              </div>
            ) : null}
          </section>

          {/* ======================================
            EXISTING EMPLOYEE DIRECTORY
           ====================================== */}

          <div className="zrv-user-roles-directory">
            <UserDirectory
              rowLink={(user) => `/security/user-roles/${user.userId}`}
              rowAction="Manage roles"
              compactReportTable
              searchPlaceholder="Search by Employee Number, Username, or Name..."
              onGlobalFailure={reportDirectoryFailure}
            />
          </div>
        </div>
        {pageDataFailure && (
          <div className="zrv-global-error-slot zrv-global-error-slot--card">
            <GlobalErrorScreen inline onRetry={retryPageData} retryAll={false} />
          </div>
        )}
      </AdminPage>
    </div>
  )
}
