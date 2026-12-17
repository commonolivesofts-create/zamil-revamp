import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '@/services/api/apiClient.js';
import '@/styles/report-table.css';
import '@/styles/security-user-accounts.css';

export default function AccountLockoutsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedUser, setSelectedUser] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const reloadLockedAccounts = useCallback(() => {
    setLoading(true);
    setError('');
    setRefreshKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .get('/auth/lockouts')
      .then((payload) => {
        if (!active) return;
        const list = payload?.items ?? payload?.data?.items ?? [];
        setItems(Array.isArray(list) ? list : []);
      })
      .catch((err) => {
        if (!active) return;
        if (err?.status === 403 || err?.code === 'FORBIDDEN') {
          setError('You are not authorized to view or manage account lockouts.');
          setItems([]);
        } else {
          setError(err?.message || 'Unable to load locked accounts.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const handleConfirmUnlock = async (e) => {
    e.preventDefault();
    if (!selectedUser) return;

    setSubmitting(true);
    setError('');
    try {
      await apiClient.post(`/auth/lockouts/${encodeURIComponent(selectedUser.userId)}/unlock`, {});
      setSelectedUser(null);
      reloadLockedAccounts();
    } catch (err) {
      setError(err?.message || 'Failed to unlock account.');
    } finally {
      setSubmitting(false);
    }
  };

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
                <tr>
                  <td colSpan={7} className="zrv-admin-state">
                    {error || 'No accounts are currently locked.'}
                  </td>
                </tr>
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
                          setSelectedUser(item);
                          setError('');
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
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            zIndex: 50,
          }}
        >
          <form
            onSubmit={handleConfirmUnlock}
            style={{
              background: 'var(--color-surface, #ffffff)',
              color: 'var(--color-text, #0f172a)',
              border: '1px solid var(--color-border, #e2e8f0)',
              borderRadius: '12px',
              padding: '24px',
              width: '100%',
              maxWidth: '440px',
              boxShadow: '0 10px 25px rgba(0, 0, 0, 0.2)',
            }}
          >
            <h2
              style={{
                fontSize: '1.125rem',
                fontWeight: 600,
                marginTop: 0,
                color: 'var(--color-text, #0f172a)',
              }}
            >
              Confirm Account Unlock
            </h2>
            <p style={{ color: 'var(--color-text-muted, #475569)', fontSize: '0.9rem' }}>
              Are you sure you want to unlock <strong>{selectedUser.employeeName}</strong> (
              {selectedUser.username}, #{selectedUser.employeeNumber})?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setSelectedUser(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary zrv-ua-white-text" disabled={submitting}>
                {submitting ? 'Unlocking...' : 'Confirm Unlock'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
