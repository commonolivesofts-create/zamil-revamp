import { useCallback, useEffect, useState } from 'react'
import { ConfirmDialog } from '@/features/security-administration/components/AdminUi.jsx'
import { apiClient } from '@/services/api/apiClient.js'
import '@/styles/report-table.css'
import '@/styles/security-user-accounts.css'
import { EmptyTableRow } from '@/components/feedback/EmptyState.jsx'

export default function AccountLockoutsPage() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedUser, setSelectedUser] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  const reloadLockedAccounts = useCallback(() => {
    setLoading(true)
    setError('')
    setRefreshKey((k) => k + 1)
  }, [])

  useEffect(() => {
    let active = true
    apiClient
      .get('/auth/lockouts')
      .then((payload) => {
        if (!active) return
        const list = payload?.items ?? payload?.data?.items ?? []
        setItems(Array.isArray(list) ? list : [])
      })
      .catch((err) => {
        if (!active) return
        if (err?.status === 403 || err?.code === 'FORBIDDEN') {
          setError('You are not authorized to view or manage account lockouts.')
          setItems([])
        } else {
          setError(err?.message || 'Unable to load locked accounts.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [refreshKey])

  const handleConfirmUnlock = async () => {
    if (!selectedUser) return

    setSubmitting(true)
    setError('')
    try {
      await apiClient.post(`/auth/lockouts/${encodeURIComponent(selectedUser.userId)}/unlock`, {})
      setSelectedUser(null)
      reloadLockedAccounts()
    } catch (err) {
      setError(err?.message || 'Failed to unlock account.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="zrv-admin zrv-ua-page">
      <div className="zrv-ua-header">
        <div className="zrv-ua-heading">
          <h1>Account Lockout</h1>
          <p>Review and unlock user accounts.</p>
        </div>
        <div className="zrv-ua-actions">
          <button
            type="button"
            className="zrv-ua-button"
            onClick={reloadLockedAccounts}
            disabled={loading}
          >
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="zrv-admin-feedback zrv-admin-feedback--error">
          {error}
        </div>
      )}

      <section className="zrv-ua-panel">
        <div className="zrv-admin-panel__head">
          <h2>Locked Accounts</h2>
        </div>
        <div className="zrv-report-table-wrap">
          <table className="zrv-report-table zrv-security-table">
            <thead>
              <tr>
                <th>Employee Name</th>
                <th>Employee Number</th>
                <th>Username</th>
                <th>Failed Attempts</th>
                <th>Locked At</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="zrv-admin-state">
                    Loading locked accounts...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <EmptyTableRow
                  colSpan={7}
                  {...(error
                    ? {
                        kind: 'error',
                        title: 'The locked accounts could not be loaded',
                        role: null,
                      }
                    : {
                        icon: 'shield-check',
                        title: 'No accounts are currently locked',
                        text: 'An account appears here when it is locked.',
                      })}
                />
              ) : (
                items.map((item) => (
                  <tr key={item.userId}>
                    <td className="zrv-ua-employee-name">{item.employeeName}</td>
                    <td className="zrv-ua-employee-number">{item.employeeNumber}</td>
                    <td>{item.username}</td>
                    <td>{item.failedLoginAttempts}</td>
                    <td>{item.lockedAt ? new Date(item.lockedAt).toLocaleString() : '—'}</td>
                    <td>
                      <span className="zrv-admin-pill zrv-admin-pill--danger">
                        {item.isLocked === 'Y' ? 'Locked' : 'Unlocked'}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn-primary zrv-ua-white-text"
                        onClick={() => {
                          setSelectedUser(item)
                          setError('')
                        }}
                      >
                        Unlock
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedUser && (
        <ConfirmDialog
          title="Confirm Account Unlock"
          description={`Are you sure you want to unlock ${selectedUser.employeeName} (${selectedUser.username}, #${selectedUser.employeeNumber})?`}
          confirmLabel={submitting ? 'Unlocking...' : 'Confirm Unlock'}
          danger
          pending={submitting}
          onConfirm={handleConfirmUnlock}
          onClose={() => setSelectedUser(null)}
        />
      )}
    </div>
  )
}
