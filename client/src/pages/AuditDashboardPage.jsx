import { useCallback, useEffect, useMemo, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Dialog } from '@/features/security-administration/components/AdminUi.jsx'
import { EmployeePicker } from '@/features/hr/recruitment/shared/components/EmployeePicker.jsx'
import { apiClient } from '@/services/api/apiClient.js'
import { ReportPager } from '@/features/hr/recruitment/shared/components/ReportPager.jsx'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-report-pager.css'
import '@/styles/hr-insight-report.css'
import '@/styles/report-table.css'
import '@/styles/security-user-accounts.css'
import '@/styles/audit-dashboard.css'

const DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

const INITIAL_FILTERS = {
  username: '',
  employeeNumber: '',
  eventCategory: '',
  actionType: '',
  status: '',
  moduleName: '',
  dateFrom: '',
  dateTo: '',
}

const FORM_NAME_MAP = {
  AUTH: 'Sign In & Account Security',
  USERS: 'User Accounts',
  'ACCESS-CONTROL': 'Roles & Permissions',
  'EMPLOYEE-DIRECTORY': 'Employee Directory',
  HR: 'HR Services',
  'WORKFLOW-MANAGER': 'Workflow Approvals',
  'WORKFLOW-MANAGER-V2': 'Workflow Forms',
  NOTIFICATIONS: 'Notifications',
}

const ACTION_LABEL_MAP = {
  LOGIN_SUCCESS: 'Signed in',
  LOGIN_FAILED: 'Failed sign-in attempt',
  INVALID_USERNAME: 'Failed sign-in (unknown username)',
  INVALID_PASSWORD: 'Failed sign-in (wrong password)',
  LOGIN_BLOCKED_LOCKED: 'Sign-in blocked (account locked)',
  ACCOUNT_LOCKED: 'Account locked',
  ACCOUNT_UNLOCKED: 'Account unlocked',
  PASSWORD_RESET_REQUESTED: 'Requested password reset',
  PASSWORD_RESET_COMPLETED: 'Completed password reset',
  PASSWORD_SETUP_COMPLETED: 'Completed password setup',
  PASSWORD_CHANGED: 'Changed password',
  MFA_RECOVERED: 'Recovered authenticator',
  ACTION_TOKEN_ISSUED: 'Issued account link',
  LOGOUT: 'Signed out',
  SESSION_EXPIRED: 'Session expired',
  SESSION_TERMINATED: 'Session ended',
  PAGE_VIEW: 'Opened form',
  CREATE: 'Created record',
  UPDATE: 'Updated record',
  DELETE: 'Deleted record',
  SUBMIT: 'Submitted request',
  APPROVE: 'Approved request',
  REJECT: 'Rejected request',
  CANCEL: 'Cancelled request',
  FILE_UPLOAD: 'Uploaded file',
  FILE_DOWNLOAD: 'Downloaded file',
  REPORT_GENERATE: 'Generated report',
  UNAUTHORIZED_ACCESS: 'Access denied',
}

function formatTimestamp(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : DATE_FORMATTER.format(date)
}

function formatFormName(item) {
  const path = String(item.pageName || item.requestPath || '').toLowerCase()
  if (path.includes('/forgot-password')) return 'Forgot Password'
  if (path.includes('/password/setup')) return 'Password Setup'
  if (path.includes('/password/reset')) return 'Password Reset'
  if (path.includes('/mfa/recovery')) return 'Authenticator Recovery'
  if (path.includes('/lockouts')) return 'Account Lockout'
  if (path.includes('/password')) return 'Change Password'
  if (path.includes('/mfa')) return 'Authenticator Setup'
  if (path.includes('/login')) return 'Sign In'
  if (path.includes('/logout')) return 'Sign Out'
  if (path.includes('/me')) return 'My Profile'
  if (path.includes('/users')) return 'User Accounts'
  if (path.includes('/roles')) return 'Roles & Permissions'
  if (path.includes('/permissions')) return 'Permission Catalog'
  if (path.includes('/offer')) return 'Employment Offer'
  if (path.includes('/requisition')) return 'Requisitions'
  if (path.includes('/interview')) return 'Interviews'
  if (path.includes('/probation')) return 'Probation Evaluation'
  if (path.includes('/orientation')) return 'Orientation'
  if (path.includes('/appraisal')) return 'Performance Appraisal'
  if (path.includes('/transfer')) return 'Transfer Request'
  if (path.includes('/clearance')) return 'Employee Clearance'
  if (path.includes('/employee-directory')) return 'Employee Directory'

  if (item.moduleName && FORM_NAME_MAP[item.moduleName.toUpperCase()]) {
    return FORM_NAME_MAP[item.moduleName.toUpperCase()]
  }
  const source = item.pageName || item.moduleName || ''
  const cleaned = source
    .replace(/^\/api\/v\d+\//i, '')
    .split('?')[0]
    .split('/')
    .filter((seg) => seg && !/^\d+$/.test(seg))
  if (cleaned.length === 0) return 'System'
  const label = cleaned[cleaned.length - 1] || cleaned[0]
  return label.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

function formatActionLabel(actionType) {
  return (
    ACTION_LABEL_MAP[actionType] ||
    String(actionType || 'Activity')
      .replace(/_/g, ' ')
      .toLowerCase()
  )
}

function groupAuditsByPeriod(items) {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const sevenDaysAgo = startOfToday - 6 * 24 * 60 * 60 * 1000

  const groups = { Today: [], 'This Week': [], Earlier: [] }
  for (const item of items) {
    const ts = item.createdAt ? new Date(item.createdAt).getTime() : 0
    if (ts >= startOfToday) groups.Today.push(item)
    else if (ts >= sevenDaysAgo) groups['This Week'].push(item)
    else groups.Earlier.push(item)
  }
  return Object.entries(groups).filter(([, list]) => list.length > 0)
}

const CATEGORY_LABEL_MAP = {
  AUTHENTICATION: 'Authentication',
  SESSION: 'Session',
  ACTIVITY: 'Form Activity',
  SECURITY: 'Security',
}

function nodeMeta(item) {
  const action = String(item.actionType || '')
  if (item.status === 'DENIED' || action === 'ACCOUNT_LOCKED') {
    return { tone: 'zrv-audit-entry__node--danger', icon: 'shield' }
  }
  if (item.status === 'FAILED') {
    return { tone: 'zrv-audit-entry__node--muted', icon: 'x' }
  }
  if (action === 'CREATE' || action === 'APPROVE' || action === 'ACCOUNT_UNLOCKED') {
    return {
      tone: 'zrv-audit-entry__node--good',
      icon: action === 'ACCOUNT_UNLOCKED' ? 'unlock' : 'check',
    }
  }
  if (action === 'UPDATE' || action === 'PASSWORD_CHANGED') {
    return { tone: '', icon: 'edit' }
  }
  if (action === 'DELETE' || action === 'CANCEL') {
    return { tone: 'zrv-audit-entry__node--danger', icon: 'trash-2' }
  }
  if (action === 'LOGIN_SUCCESS') return { tone: 'zrv-audit-entry__node--good', icon: 'log-in' }
  if (action === 'LOGOUT') return { tone: 'zrv-audit-entry__node--muted', icon: 'log-out' }
  return { tone: '', icon: 'file-text' }
}

const SKELETON_ROWS = [0, 1, 2, 3, 4]

function AuditTimelineSkeleton() {
  return (
    <div
      className="zrv-audit-timeline zrv-audit-skeleton"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="zrv-audit-sr-only">Loading audit records…</span>
      <div className="zrv-audit-skeleton__group">
        <span className="zrv-audit-skel zrv-audit-skel--title" aria-hidden="true" />
        <div className="zrv-audit-feed">
          {SKELETON_ROWS.map((index) => (
            <div key={index} className="zrv-audit-skeleton__entry" aria-hidden="true">
              <span className="zrv-audit-skel zrv-audit-skeleton__node" />
              <div className="zrv-audit-skeleton__card">
                <div className="zrv-audit-skeleton__lines">
                  <span
                    className="zrv-audit-skel zrv-audit-skel--line"
                    style={{ width: `${66 - index * 6}%` }}
                  />
                  <span className="zrv-audit-skel zrv-audit-skel--line zrv-audit-skel--short" />
                </div>
                <span className="zrv-audit-skel zrv-audit-skel--pill" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function AuditTableSkeleton() {
  return (
    <div
      className="zrv-ir-tablewrap zrv-audit-skeleton"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="zrv-audit-sr-only">Loading audit records…</span>
      <table className="zrv-ir-table zrv-report-table zrv-audit-table zrv-audit-table--skeleton">
        <thead>
          <tr>
            <th>Date &amp; Time</th>
            <th>User</th>
            <th>Form</th>
            <th>Action</th>
            <th>Record</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody aria-hidden="true">
          {SKELETON_ROWS.map((index) => (
            <tr key={index}>
              <td>
                <span className="zrv-audit-skel zrv-audit-skel--line zrv-audit-skel--md" />
              </td>
              <td>
                <span className="zrv-audit-skel zrv-audit-skel--line zrv-audit-skel--sm" />
              </td>
              <td>
                <span
                  className="zrv-audit-skel zrv-audit-skel--line"
                  style={{ width: `${58 + (index % 3) * 10}%` }}
                />
              </td>
              <td>
                <span className="zrv-audit-skel zrv-audit-skel--line zrv-audit-skel--sm" />
              </td>
              <td>
                <span className="zrv-audit-skel zrv-audit-skel--line zrv-audit-skel--xs" />
              </td>
              <td>
                <span className="zrv-audit-skel zrv-audit-skel--pill" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function AuditStatusPill({ status }) {
  const tone = status === 'SUCCESS' ? 'ok' : status === 'FAILED' ? 'warn' : 'bad'
  return <span className={`zrv-hr-pill zrv-hr-is-${tone}`}>{status}</span>
}

export default function AuditDashboardPage() {
  const [viewMode, setViewMode] = useState('timeline')
  const [showMoreFilters, setShowMoreFilters] = useState(false)
  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [appliedFilters, setAppliedFilters] = useState(INITIAL_FILTERS)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [items, setItems] = useState([])
  const [employees, setEmployees] = useState([])
  const [employeesLoading, setEmployeesLoading] = useState(true)
  const [scope, setScope] = useState(null)
  const [pagination, setPagination] = useState({ page: 1, pageSize: 10, total: 0, totalPages: 1 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedAudit, setSelectedAudit] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)

  const reloadAudits = useCallback(() => {
    setLoading(true)
    setError('')
    setRefreshKey((k) => k + 1)
  }, [])

  useEffect(() => {
    let active = true
    const query = { page, pageSize }
    for (const [k, v] of Object.entries(appliedFilters)) {
      if (v && String(v).trim()) query[k] = String(v).trim()
    }
    apiClient
      .get('/audit/activities', { params: query })
      .then((payload) => {
        if (!active) return
        const data = payload?.data ?? payload
        setItems(Array.isArray(data?.items) ? data.items : [])
        setScope(data?.scope === 'ALL' ? 'ALL' : 'SELF')
        if (data?.pagination) {
          setPagination({
            page: Number(data.pagination.page) || page,
            pageSize: Number(data.pagination.pageSize) || pageSize,
            total: Number(data.pagination.total) || 0,
            totalPages: Math.max(1, Number(data.pagination.totalPages) || 1),
          })
        }
      })
      .catch((err) => {
        if (!active) return
        if (err?.status === 403 || err?.code === 'FORBIDDEN') {
          setError('You are not authorized to view the audit dashboard.')
        } else {
          setError(err?.message || 'Failed to load audit records.')
        }
        setItems([])
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [appliedFilters, page, pageSize, refreshKey])

  useEffect(() => {
    let active = true
    apiClient
      .get('/audit/employees')
      .then((payload) => {
        if (!active) return
        const list = payload?.items ?? payload?.data?.items ?? []
        setEmployees(Array.isArray(list) ? list : [])
      })
      .catch(() => {})
      .finally(() => {
        if (active) setEmployeesLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  // The audit employee master is a fixed list loaded once above, so the shared
  // searchable picker filters it locally by number, name or username.
  const searchEmployees = useCallback(
    (term) => {
      const query = String(term || '')
        .trim()
        .toLowerCase()
      const items = employees
        .filter(
          (employee) =>
            !query ||
            [employee.employeeNumber, employee.fullName, employee.username]
              .filter(Boolean)
              .some((value) => String(value).toLowerCase().includes(query)),
        )
        .map((employee) => ({
          employeeId: employee.employeeNumber,
          employeeNumber: employee.employeeNumber,
          fullName: employee.fullName,
          username: employee.username,
          name: employee.fullName || employee.username || employee.employeeNumber,
          position: employee.username ? `@${employee.username}` : undefined,
        }))
      return Promise.resolve({ items })
    },
    [employees],
  )

  const selectedEmployee = useMemo(() => {
    const value = String(filters.username || '').trim()
    return value ? { employeeNumber: value, name: value } : null
  }, [filters.username])

  const groupedItems = useMemo(() => groupAuditsByPeriod(items), [items])
  const activeFilterCount = useMemo(
    () => Object.values(filters).filter((value) => String(value ?? '').trim() !== '').length,
    [filters],
  )

  const handleSearch = (e) => {
    e.preventDefault()
    setPage(1)
    setAppliedFilters(filters)
  }

  const handleReset = () => {
    setFilters(INITIAL_FILTERS)
    setAppliedFilters(INITIAL_FILTERS)
    setPage(1)
  }

  return (
    <div className="zrv-admin zrv-ua-page zrv-audit-page">
      <div className="zrv-ua-header">
        <div className="zrv-ua-heading">
          <div className="zrv-ua-breadcrumb">
            <span className="zrv-ua-dot" aria-hidden="true" />
            <span>Security Administration</span>
            <span className="zrv-ua-slash" aria-hidden="true">
              /
            </span>
            <span>Activity Audit</span>
          </div>
          <h1>User Activity Audit</h1>
          <p>Review sign-ins, form actions, and security events across the application.</p>
        </div>

        <div className="zrv-ua-actions">
          <div className="zrv-audit-segmented" role="group" aria-label="Audit view mode">
            <button
              type="button"
              className={`zrv-audit-segmented__btn ${viewMode === 'timeline' ? 'is-active' : ''}`}
              onClick={() => setViewMode('timeline')}
              aria-pressed={viewMode === 'timeline'}
            >
              <OrvexaIcon name="clock" size={14} />
              Timeline
            </button>
            <button
              type="button"
              className={`zrv-audit-segmented__btn ${viewMode === 'table' ? 'is-active' : ''}`}
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
            >
              <OrvexaIcon name="list" size={14} />
              All Audits
            </button>
          </div>
          <button type="button" className="zrv-ua-button" onClick={reloadAudits} disabled={loading}>
            <OrvexaIcon name="refresh-cw" size={14} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="zrv-admin-feedback zrv-admin-feedback--error">
          {error}
        </div>
      )}

      <section className="zrv-ua-panel zrv-audit-filter-panel">
        <form className="zrv-audit-filters" onSubmit={handleSearch}>
          <div className="zrv-audit-filters__head">
            <div className="zrv-audit-filters__intro">
              <span className="zrv-audit-filters__icon" aria-hidden="true">
                <OrvexaIcon name="sliders-horizontal" size={15} />
              </span>
              <div>
                <h2>Filter activity</h2>
                <p>
                  {scope === 'SELF'
                    ? 'Showing your own activity only.'
                    : 'Narrow sign-ins, form actions and security events.'}
                </p>
              </div>
            </div>
            <div className="zrv-audit-filters__meta">
              {scope === 'SELF' && (
                <span className="zrv-audit-scope">
                  <OrvexaIcon name="lock" size={12} />
                  Your activity only
                </span>
              )}
              {activeFilterCount > 0 && (
                <span className="zrv-audit-filter-count">
                  {activeFilterCount} active {activeFilterCount === 1 ? 'filter' : 'filters'}
                </span>
              )}
            </div>
          </div>

          <div
            className={`zrv-audit-filters__grid${scope === 'ALL' ? '' : ' zrv-audit-filters__grid--self'}`}
          >
            {scope === 'ALL' && (
              <div className="zrv-hr zrv-audit-filters__employee">
                <EmployeePicker
                  id="audit-employee-search"
                  label="Employee"
                  tight
                  value={selectedEmployee}
                  onPick={(employee) =>
                    setFilters((f) => ({
                      ...f,
                      username: `${employee.employeeNumber} - ${employee.name}`,
                    }))
                  }
                  searchService={searchEmployees}
                  cacheKey={`audit-employees:${employees.length}`}
                  loading={employeesLoading}
                  loadingLabel="Loading employee options…"
                  placeholder="Search employee number or name…"
                />
              </div>
            )}

            <div className="zrv-admin-field">
              <label htmlFor="audit-category">Category</label>
              <select
                id="audit-category"
                className="ux-select"
                value={filters.eventCategory}
                onChange={(e) => setFilters((f) => ({ ...f, eventCategory: e.target.value }))}
              >
                <option value="">All Categories</option>
                <option value="AUTHENTICATION">Authentication</option>
                <option value="SESSION">Session</option>
                <option value="ACTIVITY">Form Activity</option>
                <option value="SECURITY">Security</option>
              </select>
            </div>

            <div className="zrv-admin-field">
              <label htmlFor="audit-action">Action</label>
              <select
                id="audit-action"
                className="ux-select"
                value={filters.actionType}
                onChange={(e) => setFilters((f) => ({ ...f, actionType: e.target.value }))}
              >
                <option value="">All Actions</option>
                <option value="CREATE">Created</option>
                <option value="UPDATE">Updated</option>
                <option value="DELETE">Deleted</option>
                <option value="SUBMIT">Submitted</option>
                <option value="APPROVE">Approved</option>
                <option value="REJECT">Rejected</option>
                <option value="CANCEL">Cancelled</option>
                <option value="PAGE_VIEW">Opened Form</option>
                <option value="LOGIN_SUCCESS">Signed In</option>
                <option value="LOGOUT">Signed Out</option>
                <option value="PASSWORD_RESET_REQUESTED">Password Reset</option>
                <option value="PASSWORD_CHANGED">Changed Password</option>
                <option value="ACCOUNT_LOCKED">Account Locked</option>
                <option value="ACCOUNT_UNLOCKED">Account Unlocked</option>
              </select>
            </div>

            <div className="zrv-admin-field">
              <label htmlFor="audit-status">Status</label>
              <select
                id="audit-status"
                className="ux-select"
                value={filters.status}
                onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
              >
                <option value="">All Statuses</option>
                <option value="SUCCESS">Success</option>
                <option value="FAILED">Failed</option>
                <option value="DENIED">Denied</option>
              </select>
            </div>

            <div className="zrv-admin-toolbar__submit zrv-audit-filters__actions">
              <button type="submit" className="btn-primary zrv-ua-white-text">
                <OrvexaIcon name="search" size={14} />
                Apply
              </button>
              <button type="button" className="btn-secondary" onClick={handleReset}>
                Reset
              </button>
              <button
                type="button"
                className="btn-secondary zrv-audit-filters__more-toggle"
                onClick={() => setShowMoreFilters((v) => !v)}
                aria-expanded={showMoreFilters}
                aria-controls="audit-more-filters"
              >
                {showMoreFilters ? 'Less' : 'More'}
                <OrvexaIcon name={showMoreFilters ? 'chevron-up' : 'chevron-down'} size={14} />
              </button>
            </div>
          </div>

          {showMoreFilters && (
            <div id="audit-more-filters" className="zrv-audit-filters__more">
              <div className="zrv-admin-field">
                <label htmlFor="audit-page-size">Per Page</label>
                <select
                  id="audit-page-size"
                  className="ux-select"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value))
                    setPage(1)
                  }}
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
              <div className="zrv-admin-field">
                <label htmlFor="audit-from">From Date</label>
                <input
                  id="audit-from"
                  type="date"
                  className="ux-input"
                  value={filters.dateFrom}
                  onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                />
              </div>
              <div className="zrv-admin-field">
                <label htmlFor="audit-to">To Date</label>
                <input
                  id="audit-to"
                  type="date"
                  className="ux-input"
                  value={filters.dateTo}
                  onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                />
              </div>
            </div>
          )}
        </form>
      </section>

      <div className="zrv-hr zrv-ir zrv-audit-results">
        <section
          className="zrv-ir-card zrv-ir-stream"
          aria-labelledby="audit-results-heading"
        >
          <header className="zrv-ir-card__head zrv-audit-results__head">
            <div>
              <h2 id="audit-results-heading">
                {viewMode === 'timeline' ? 'Activity Timeline' : 'All Audit Records'}
                {loading ? (
                  <span
                    className="zrv-audit-skel zrv-audit-skel--count"
                    aria-hidden="true"
                  />
                ) : (
                  <span className="zrv-audit-count"> ({pagination.total})</span>
                )}
              </h2>
              <p className="zrv-audit-results__sub">
                {viewMode === 'timeline'
                  ? 'Grouped by when the activity happened.'
                  : 'Every matching record in a compact table. Select a row for full details.'}
              </p>
            </div>
            {scope && (
              <span className="zrv-audit-result-scope">
                {scope === 'ALL' ? 'All users' : 'Your activity'}
              </span>
            )}
          </header>

          {loading ? (
            viewMode === 'timeline' ? (
              <AuditTimelineSkeleton />
            ) : (
              <AuditTableSkeleton />
            )
          ) : items.length === 0 ? (
            <div className="zrv-audit-empty">
              <span className="zrv-audit-empty__icon" aria-hidden="true">
                <OrvexaIcon name={error ? 'shield-alert' : 'inbox'} size={20} />
              </span>
              <strong>{error ? 'Couldn’t load audit records' : 'No audit records found'}</strong>
              <p>
                {error ||
                  (activeFilterCount > 0
                    ? 'Try adjusting or clearing the active filters.'
                    : 'Activity will appear here as users sign in and work in the application.')}
              </p>
              {!error && activeFilterCount > 0 && (
                <button type="button" className="btn-secondary" onClick={handleReset}>
                  Clear filters
                </button>
              )}
            </div>
          ) : viewMode === 'timeline' ? (
            <div className="zrv-audit-timeline">
              {groupedItems.map(([period, periodItems]) => (
                <div key={period} className="zrv-audit-group">
                  <h3 className="zrv-audit-group__title">{period}</h3>
                  <div className="zrv-audit-feed">
                    {periodItems.map((item) => {
                      const actorLabel =
                        item.fullName ||
                        item.username ||
                        (item.employeeNumber ? `Employee #${item.employeeNumber}` : 'System')
                      const formName = formatFormName(item)
                      const actionLabel = formatActionLabel(item.actionType)
                      const node = nodeMeta(item)
                      const categoryLabel =
                        CATEGORY_LABEL_MAP[item.eventCategory] || item.eventCategory
                      return (
                        <div key={item.auditId} className="zrv-audit-entry">
                          <span aria-hidden="true" className={`zrv-audit-entry__node ${node.tone}`}>
                            <OrvexaIcon name={node.icon} size={13} />
                          </span>
                          <button
                            type="button"
                            className="zrv-audit-entry__card"
                            onClick={() => setSelectedAudit(item)}
                          >
                            <div className="zrv-audit-entry__main">
                              <div className="zrv-audit-entry__headline">
                                <strong>{actorLabel}</strong>{' '}
                                <span className="zrv-audit-entry__verb">{actionLabel}</span>{' '}
                                <span>
                                  in <strong>{formName}</strong>
                                </span>
                              </div>
                              <div className="zrv-audit-entry__meta">
                                <span>{formatTimestamp(item.createdAt)}</span>
                                {item.employeeNumber && <span>• #{item.employeeNumber}</span>}
                                {item.recordId && <span>• Record #{item.recordId}</span>}
                                {item.ipAddress && <span>• {item.ipAddress}</span>}
                              </div>
                            </div>
                            <div className="zrv-audit-entry__right">
                              <span className="zrv-audit-entry__tag">{categoryLabel}</span>
                              {item.status !== 'SUCCESS' && (
                                <AuditStatusPill status={item.status} />
                              )}
                              <OrvexaIcon
                                name="chevron-right"
                                size={15}
                                className="zrv-audit-entry__chevron"
                              />
                            </div>
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div
              className="zrv-ir-tablewrap"
              tabIndex={0}
              role="region"
              aria-label="All audit records"
            >
              <table className="zrv-ir-table zrv-report-table zrv-audit-table">
                <caption className="zrv-hr-sr">All audit records</caption>
                <thead>
                  <tr>
                    <th scope="col">Date &amp; Time</th>
                    <th scope="col">User</th>
                    <th scope="col">Form</th>
                    <th scope="col">Action</th>
                    <th scope="col">Record</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => {
                    const actorLabel = item.fullName || item.username || '—'
                    const userMeta = [
                      item.employeeNumber ? `#${item.employeeNumber}` : null,
                      item.username && item.username !== actorLabel ? `@${item.username}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                    return (
                      <tr
                        key={item.auditId}
                        style={{ '--i': index }}
                        className={
                          selectedAudit?.auditId === item.auditId ? 'zrv-ir-is-on' : undefined
                        }
                        onClick={() => setSelectedAudit(item)}
                      >
                        <td className="zrv-audit-table__time">
                          <button
                            type="button"
                            className="zrv-ir-num zrv-audit-table__time-btn"
                            onClick={(event) => {
                              event.stopPropagation()
                              setSelectedAudit(item)
                            }}
                          >
                            {formatTimestamp(item.createdAt)}
                          </button>
                        </td>
                        <td data-label="User">
                          <b>{actorLabel}</b>
                          {userMeta && <small>{userMeta}</small>}
                        </td>
                        <td data-label="Form">{formatFormName(item)}</td>
                        <td data-label="Action">{formatActionLabel(item.actionType)}</td>
                        <td data-label="Record">{item.recordId || '—'}</td>
                        <td data-label="Status">
                          <AuditStatusPill status={item.status} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          <ReportPager
            page={pagination.page}
            pages={pagination.totalPages}
            total={pagination.total}
            onPage={setPage}
            disabled={loading}
            label="Audit pages"
          />
        </section>
      </div>

      {selectedAudit && (
        <Dialog
          title={formatFormName(selectedAudit)}
          onClose={() => setSelectedAudit(null)}
          className="zrv-audit-modal-dialog"
        >
          {selectedAudit.status !== 'SUCCESS' && (
            <div className="zrv-audit-modal__head">
              <span className="zrv-admin-pill zrv-admin-pill--danger">
                {selectedAudit.status}
              </span>
            </div>
          )}

          <div className="zrv-audit-modal__grid">
            <div className="zrv-audit-modal__item">
              <span className="zrv-audit-modal__label">User</span>
              <span className="zrv-audit-modal__value">
                {selectedAudit.fullName || selectedAudit.username || 'System'}
                {selectedAudit.employeeNumber ? ` (#${selectedAudit.employeeNumber})` : ''}
              </span>
            </div>
            <div className="zrv-audit-modal__item">
              <span className="zrv-audit-modal__label">Form</span>
              <span className="zrv-audit-modal__value">{formatFormName(selectedAudit)}</span>
            </div>
            <div className="zrv-audit-modal__item">
              <span className="zrv-audit-modal__label">Action</span>
              <span className="zrv-audit-modal__value">
                {formatActionLabel(selectedAudit.actionType)}
              </span>
            </div>
            <div className="zrv-audit-modal__item">
              <span className="zrv-audit-modal__label">Date & Time</span>
              <span className="zrv-audit-modal__value">
                {formatTimestamp(selectedAudit.createdAt)}
              </span>
            </div>
            {selectedAudit.recordId && (
              <div className="zrv-audit-modal__item">
                <span className="zrv-audit-modal__label">Record ID</span>
                <span className="zrv-audit-modal__value">{selectedAudit.recordId}</span>
              </div>
            )}
            {selectedAudit.ipAddress && (
              <div className="zrv-audit-modal__item">
                <span className="zrv-audit-modal__label">IP Address</span>
                <span className="zrv-audit-modal__value">{selectedAudit.ipAddress}</span>
              </div>
            )}
          </div>

          {selectedAudit.errorMessage && (
            <div className="zrv-audit-modal__section">
              <p className="zrv-audit-modal__reason">
                <strong>Reason:</strong> {selectedAudit.errorMessage}
              </p>
            </div>
          )}

          {selectedAudit.oldValues && (
            <div className="zrv-audit-modal__section">
              <span className="zrv-audit-modal__label">Previous Values</span>
              <pre className="zrv-audit-modal__pre">
                {JSON.stringify(selectedAudit.oldValues, null, 2)}
              </pre>
            </div>
          )}

          {selectedAudit.newValues && !Array.isArray(selectedAudit.newValues?.queries) && (
            <div className="zrv-audit-modal__section">
              <span className="zrv-audit-modal__label">Submitted Form Values</span>
              <pre className="zrv-audit-modal__pre">
                {JSON.stringify(selectedAudit.newValues, null, 2)}
              </pre>
            </div>
          )}

          <div className="zrv-audit-modal__foot">
            <button
              type="button"
              className="btn-primary zrv-ua-white-text"
              onClick={() => setSelectedAudit(null)}
            >
              Close
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
