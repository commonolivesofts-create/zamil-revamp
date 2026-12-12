import { useCallback, useState } from 'react'
import '@/styles/security-permission-overrides.css'

import { AdminPage, SecurityStatCard } from '../components/AdminUi.jsx'
import UserDirectory from '../components/UserDirectory.jsx'

import { useResource } from '../useAdminData.js'
import { isGlobalDataLoadFailure } from '@/services/api/apiClient.js'
import GlobalErrorScreen from '@/components/feedback/GlobalErrorScreen.jsx'
import { loadAllAccountTotals } from '../accountTotals.js'

const SUMMARY_CARDS = Object.freeze([
  {
    id: 'total',
    title: 'Total Accounts',
    icon: 'users-round',
    tone: 'good',
  },
  {
    id: 'active',
    title: 'Active Accounts',
    icon: 'circle-check',
    tone: 'good',
  },
  {
    id: 'enrolled',
    title: 'Authenticator Enrolled',
    icon: 'shield-check',
    tone: 'good',
  },
  {
    id: 'locked',
    title: 'Locked Accounts',
    icon: 'lock-keyhole',
    tone: 'amber',
  },
])

function readCount(result) {
  const raw = result?.pagination?.total

  const value =
    typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN

  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('Account API did not return a valid total count.')
  }

  return value
}

// Shared with the Users and User roles pages (accountTotals.js).
const loadAccountStatistics = () => loadAllAccountTotals(readCount)

function percentage(value, total) {
  if (!total) {
    return '0.0%'
  }

  return `${((value / total) * 100).toFixed(1)}%`
}

export default function PermissionOverridesPage() {
  const statistics = useResource('permission-overrides:account-statistics', loadAccountStatistics)
  const globalStatisticsFailure =
    statistics.status === 'error' &&
    (isGlobalDataLoadFailure(statistics.error) || statistics.error?.code === 'ABORTED')

  const data = statistics.status === 'ready' ? statistics.data : null
  const [retryDirectory, setRetryDirectory] = useState(null)
  const reportDirectoryFailure = useCallback((failed, retry) => {
    setRetryDirectory(failed ? () => retry : null)
  }, [])
  const pageDataFailure = globalStatisticsFailure || Boolean(retryDirectory)
  const retryPageData = () => {
    if (globalStatisticsFailure) statistics.reload()
    retryDirectory?.()
  }

  const values = {
    total: data?.total ?? null,
    active: data?.active ?? null,
    enrolled: data?.enrolled ?? null,
    locked: data?.locked ?? null,
  }

  return (
    <div className="zrv-permission-overrides-page">
      <AdminPage
        eyebrow="Security Administration"
        title="Permission overrides"
        description="Choose an account to review or change permissions granted or denied directly to it, outside its roles."
      >
        {/* FOUR ACCOUNT SUMMARY CARDS */}

        <div hidden={pageDataFailure}>
          <section className="zrv-po-summary" aria-label="Account statistics">
            <div className="zrv-admin-stats zrv-po-summary__grid">
              {SUMMARY_CARDS.map((card) => {
                const value = values[card.id]

                const percentageValue =
                  card.id === 'total' || value === null || values.total === null
                    ? null
                    : percentage(value, values.total)

                return (
                  <SecurityStatCard
                    key={card.id}
                    label={card.title}
                    icon={card.icon}
                    tone={card.tone}
                    value={value === null ? '—' : value.toLocaleString()}
                    percentage={percentageValue}
                  />
                )
              })}
            </div>

            {statistics.status === 'error' && !globalStatisticsFailure ? (
              <div className="zrv-po-summary__error" role="alert">
                <span>Account statistics could not be loaded.</span>

                <button type="button" className="btn-secondary" onClick={statistics.reload}>
                  Retry
                </button>
              </div>
            ) : null}
          </section>

          {/* EXISTING USER DIRECTORY */}

          <section className="zrv-po-directory" aria-label="Manage account permission overrides">
            <UserDirectory
              rowLink={(user) => `/security/permission-overrides/${user.userId}`}
              rowAction="Manage overrides"
              compactReportTable
              searchPlaceholder="Search by Employee Number, Username, or Name..."
              onGlobalFailure={reportDirectoryFailure}
            />
          </section>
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
