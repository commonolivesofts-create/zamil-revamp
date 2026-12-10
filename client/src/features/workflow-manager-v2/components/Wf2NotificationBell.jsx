import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { formatInstant, describeFailure } from '@/features/security-administration/adminFeedback.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import useAuth from '@/features/auth/useAuth.js'
import { PATHS } from '../wf2Model.js'
import { positionNotificationPanel } from '../wf2NotificationLayout.js'
import {
  buildSmartBriefing,
  groupNotificationsByDay,
  isPriorityNotification,
  notificationDetailsLabel,
  notificationEvent,
  notificationPath,
  notificationSummary,
} from '../wf2NotificationPresentation.js'
// The slim notifications API, not wf2Service: this file is in the always-loaded header.
import { wf2NotificationsApi as wf2Service } from '../wf2NotificationsApi.js'
import './Wf2NotificationBell.css'

export const WF2_NOTIFICATIONS_UPDATED_EVENT = 'wf2:notifications-updated'

// Notifications are polled only while the tab is visible: background tabs (often several per
// user) used to poll every 30 s for nobody. A tab that comes back after missing a poll
// refreshes once at once instead.
const POLL_INTERVAL_MS = 30000
const tabHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'

const CATEGORY_OPTIONS = [
  ['ALL', 'All categories'],
  ['APPROVALS', 'Approvals'],
  ['OUTCOMES', 'Outcomes'],
  ['SYSTEM', 'Cancellations'],
]

const READ_OPTIONS = [
  ['ALL', 'All'],
  ['UNREAD', 'Unread'],
  ['PRIORITY', 'Priority'],
  ['READ', 'Read'],
]

function relativeTime(value) {
  const timestamp = typeof value === 'number' ? value : Date.parse(value)
  if (!Number.isFinite(timestamp)) return '—'
  const difference = timestamp - Date.now()
  const seconds = Math.round(difference / 1000)
  const minutes = Math.round(seconds / 60)
  const hours = Math.round(minutes / 60)
  const days = Math.round(hours / 24)
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  if (Math.abs(seconds) < 60) return formatter.format(seconds, 'second')
  if (Math.abs(minutes) < 60) return formatter.format(minutes, 'minute')
  if (Math.abs(hours) < 24) return formatter.format(hours, 'hour')
  if (Math.abs(days) < 7) return formatter.format(days, 'day')
  return formatInstant(typeof value === 'number' ? new Date(value).toISOString() : value)
}

function notificationTypeLabel(notification) {
  return notification.eventCode === 'TASK_ASSIGNED' ? 'Approval' : 'Update'
}

function NotificationRows({
  items,
  pendingId,
  onMarkRead,
  onNavigate,
  onOpen,
  groupByDate = false,
  compact = false,
}) {
  const groups = groupByDate ? groupNotificationsByDay(items) : [['', items]]
  return (
    <div className="zrv-wf2-notification-rows">
      {groups.map(([group, groupItems]) => (
        <Fragment key={group || 'all'}>
          {group && <h3 className="zrv-wf2-notification-date">{group}</h3>}
          <ul className="zrv-wf2-notification-list">
            {groupItems.map((notification) => {
              const event = notificationEvent(notification.eventCode)
              const priority = !notification.readAt && isPriorityNotification(notification)
              const summary = notificationSummary(notification)
              const rowContent = (
                <>
                  <span className="zrv-wf2-notification-icon">
                    <OrvexaIcon name={event.icon} className="size-[18px]" />
                  </span>
                  <div className="zrv-wf2-notification-copy">
                    <div className="zrv-wf2-notification-title-row">
                      {compact ? (
                        <span className="zrv-wf2-notification-title">{event.title}</span>
                      ) : onOpen ? (
                        <button
                          type="button"
                          className="zrv-wf2-notification-title"
                          aria-label={notificationDetailsLabel(notification)}
                          onClick={() => onOpen(notification)}
                        >
                          {event.title}
                        </button>
                      ) : (
                        <h4>{event.title}</h4>
                      )}
                      {compact ? (
                        !notification.readAt && (
                          <span
                            className={`zrv-wf2-notification-type${priority ? ' is-priority' : ''}`}
                          >
                            {priority ? 'Priority' : 'Unread'}
                          </span>
                        )
                      ) : (
                        priority && <span className="zrv-wf2-notification-priority">Priority</span>
                      )}
                      {!compact && !notification.readAt && (
                        <span className="zrv-wf2-notification-unread" aria-label="Unread" />
                      )}
                    </div>
                    <p className="zrv-wf2-notification-description">
                      {event.description(notification)}
                    </p>
                    {compact ? (
                      <div className="zrv-wf2-notification-compact-meta">
                        <p className="zrv-wf2-notification-reference" title={summary}>
                          {summary}
                        </p>
                        <time
                          title={formatInstant(notification.createdAt)}
                          dateTime={notification.createdAt ?? undefined}
                        >
                          {relativeTime(notification.createdAt)}
                          {notification.cycleNo > 1 ? ` · Cycle ${notification.cycleNo}` : ''}
                        </time>
                      </div>
                    ) : (
                      <>
                        <p className="zrv-wf2-notification-reference" title={summary}>
                          {summary}
                        </p>
                        <div className="zrv-wf2-notification-meta">
                          <time
                            title={formatInstant(notification.createdAt)}
                            dateTime={notification.createdAt ?? undefined}
                          >
                            {relativeTime(notification.createdAt)}
                            {notification.cycleNo > 1 ? ` · Cycle ${notification.cycleNo}` : ''}
                          </time>
                          <span className="zrv-wf2-notification-actions">
                            {!notification.readAt && (
                              <button
                                type="button"
                                disabled={pendingId !== null}
                                onClick={() => onMarkRead(notification.notificationId)}
                              >
                                {pendingId === notification.notificationId
                                  ? 'Saving…'
                                  : 'Mark read'}
                              </button>
                            )}
                            <Link to={notificationPath(notification, PATHS.request)} onClick={onNavigate}>
                              {event.action}
                            </Link>
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </>
              )
              return (
                <li
                  key={notification.notificationId}
                  className={`zrv-wf2-notification-item${notification.readAt ? '' : ' is-unread'}${priority ? ' is-priority' : ''}${compact ? ' is-compact' : ''}`}
                >
                  {compact && onOpen ? (
                    <div
                      className="zrv-wf2-notification-open"
                      role="button"
                      tabIndex={0}
                      aria-label={notificationDetailsLabel(notification)}
                      onClick={() => onOpen(notification)}
                      onKeyDown={(keyboardEvent) => {
                        if (keyboardEvent.key === 'Enter' || keyboardEvent.key === ' ') {
                          keyboardEvent.preventDefault()
                          onOpen(notification)
                        }
                      }}
                    >
                      {rowContent}
                    </div>
                  ) : (
                    rowContent
                  )}
                </li>
              )
            })}
          </ul>
        </Fragment>
      ))}
    </div>
  )
}

function NotificationBriefing({ items, unreadCount, unavailable }) {
  if (unavailable && !items.length && unreadCount === null) return null
  const briefing = buildSmartBriefing(items, unreadCount)
  return (
    <section
      className={`zrv-wf2-notification-briefing${briefing.priority ? ' is-priority' : ''}`}
      aria-label="Rule-based notification summary"
    >
      <span className="zrv-wf2-notification-briefing-icon" aria-hidden="true">
        <OrvexaIcon
          name={briefing.priority ? 'clipboard-check' : 'sparkles'}
          className="size-[17px]"
        />
      </span>
      <div>
        <div className="zrv-wf2-notification-briefing-label">
          <strong>Smart briefing</strong>
          <span>RULE-BASED</span>
        </div>
        <p>{briefing.message}</p>
      </div>
    </section>
  )
}

function NotificationSummary({
  total,
  unread,
  priority,
  onRetry,
  failed,
}) {
  const read =
    total !== null &&
    unread !== null &&
    unread <= total
      ? total - unread
      : null

  const share = (value) =>
    total > 0 &&
    value !== null &&
    value <= total
      ? `${((value / total) * 100).toFixed(1)}%`
      : null

  const metrics = [
    [
      'bell',
      'Total notifications',
      total,
      null,
    ],
    [
      'mail',
      'Unread notifications',
      unread,
      share(unread),
    ],
    [
      'clipboard-check',
      'Priority unread',
      priority,
      share(priority),
    ],
    [
      'circle-check',
      'Read notifications',
      read,
      share(read),
    ],
  ]

  return (
    <section
      className="zrv-wf2-notification-summary"
      aria-label="Notification statistics"
    >
      {metrics.map(
        ([icon, label, value, percent]) => (
          <div
            className="zrv-wf2-notification-stat"
            key={label}
          >
            <span className="zrv-wf2-notification-stat-icon">
              <OrvexaIcon name={icon} />
            </span>

            <div>
              <span className="zrv-wf2-notification-stat-label">
                {label}
              </span>

              <div className="zrv-wf2-notification-stat-value">
                <strong>{value ?? '—'}</strong>

                {percent && (
                  <small>{percent}</small>
                )}
              </div>
            </div>
          </div>
        ),
      )}

      {failed && (
        <button
          type="button"
          onClick={onRetry}
        >
          Retry notification statistics
        </button>
      )}
    </section>
  )
}

function NotificationTable({
  items,
  pendingId,
  onMarkRead,
  onNavigate,
  onOpen,
}) {
  return (
    <div
      className="zrv-wf2-notification-table-scroll"
      tabIndex={0}
      role="region"
      aria-label="Notification table"
    >
      <table className="zrv-wf2-notification-table zrv-report-table">
        <thead>
          <tr>
            <th scope="col">Notification</th>
            <th scope="col">Category</th>
            <th scope="col">Status</th>
            <th scope="col">Received</th>
            <th scope="col">Action</th>
          </tr>
        </thead>

        <tbody>
          {items.map((notification) => {
            const event = notificationEvent(
              notification.eventCode,
            )

            const priority =
              !notification.readAt &&
              isPriorityNotification(notification)

            const category =
              notification.eventCode === 'TASK_ASSIGNED'
                ? 'Approvals'
                : notification.eventCode === 'CANCELLED'
                  ? 'Cancellations'
                  : [
                        'APPROVED',
                        'REJECTED',
                        'RETURNED',
                      ].includes(notification.eventCode)
                    ? 'Outcomes'
                    : 'Update'

            const reference =
              [
                notification.formName,
                notification.reference,
              ]
                .filter(Boolean)
                .join(' · ') || 'Workflow request'

            return (
              <tr
                key={notification.notificationId}
                data-state={
                  priority
                    ? 'priority'
                    : notification.readAt
                      ? 'read'
                      : 'unread'
                }
              >
                <td>
                  <div className="zrv-wf2-notification-table-main">
                    <span className="zrv-wf2-notification-icon">
                      <OrvexaIcon
                        name={event.icon}
                        className="size-[18px]"
                      />
                    </span>

                    <div>
                      <button
                        type="button"
                        className="zrv-wf2-notification-title"
                        aria-label={notificationDetailsLabel(notification)}
                        onClick={() =>
                          onOpen(notification)
                        }
                      >
                        {event.title}
                      </button>

                      <p className="zrv-wf2-notification-description">
                        {event.description(notification)}
                      </p>

                      <p
                        className="zrv-wf2-notification-reference"
                        title={reference}
                      >
                        {reference}
                      </p>
                    </div>
                  </div>
                </td>

                <td>
                  <span className="zrv-wf2-notification-table-category">
                    {category}
                  </span>
                </td>

                <td>
                  <span
                    className="zrv-wf2-notification-table-status"
                    data-tone={
                      priority
                        ? 'priority'
                        : notification.readAt
                          ? 'read'
                          : 'unread'
                    }
                  >
                    {notification.readAt
                      ? 'Read'
                      : priority
                        ? 'Priority · Unread'
                        : 'Unread'}
                  </span>
                </td>

                <td>
                  <time
                    dateTime={
                      notification.createdAt ?? undefined
                    }
                  >
                    {relativeTime(notification.createdAt)}
                  </time>

                  <small className="zrv-wf2-notification-table-date">
                    {formatInstant(notification.createdAt)}

                    {notification.cycleNo > 1
                      ? ` · Cycle ${notification.cycleNo}`
                      : ''}
                  </small>
                </td>

                <td>
                  <span className="zrv-wf2-notification-actions">
                    {!notification.readAt && (
                      <button
                        type="button"
                        disabled={pendingId !== null}
                        onClick={() =>
                          onMarkRead(
                            notification.notificationId,
                          )
                        }
                      >
                        {pendingId ===
                        notification.notificationId
                          ? 'Saving…'
                          : 'Mark read'}
                      </button>
                    )}

                    <Link
                      to={notificationPath(notification, PATHS.request)}
                      onClick={onNavigate}
                    >
                      {event.action}
                    </Link>
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function NotificationSwitch({ active, onToggle, location }) {
  return (
    <button
      type="button"
      className={`zrv-wf2-notification-switch${active ? ' is-on' : ''}`}
      role="switch"
      aria-checked={active}
      aria-label={`${location} notification alerts`}
      onClick={() => onToggle?.(!active)}
    >
      <span className="zrv-wf2-notification-switch-label">{active ? 'ON' : 'OFF'}</span>
      <span className="zrv-wf2-notification-switch-thumb" aria-hidden="true" />
    </button>
  )
}

function muteLabel(muteUntil) {
  if (muteUntil === 'manual') return 'Muted until manually enabled'
  if (typeof muteUntil === 'number' && muteUntil > Date.now()) {
    return `Muted until ${new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(muteUntil)}`
  }
  return 'Alerts are not muted'
}

function NotificationDetail({ notification, onBack, onNavigate }) {
  const event = notificationEvent(notification.eventCode)
  const summary =
    [notification.formName, notification.reference].filter(Boolean).join(' · ') ||
    'Workflow request'
  return (
    <article className="zrv-wf2-notification-detail">
      <button type="button" className="zrv-wf2-notification-back" onClick={onBack}>
        <OrvexaIcon name="arrow-left" className="size-4" />
        Back to notifications
      </button>
      <span className="zrv-wf2-notification-detail-icon">
        <OrvexaIcon name={event.icon} className="size-5" />
      </span>
      <h3>{event.title}</h3>
      <p className="zrv-wf2-notification-detail-description">{event.description(notification)}</p>
      <dl>
        <div>
          <dt>Workflow</dt>
          <dd>{summary}</dd>
        </div>
        {notification.levelName && (
          <div>
            <dt>Approval level</dt>
            <dd>{notification.levelName}</dd>
          </div>
        )}
        {notification.cycleNo > 1 && (
          <div>
            <dt>Cycle</dt>
            <dd>{notification.cycleNo}</dd>
          </div>
        )}
        <div>
          <dt>Received</dt>
          <dd>{formatInstant(notification.createdAt)}</dd>
        </div>
      </dl>
      <Link
        className="zrv-wf2-notification-detail-action"
        to={notificationPath(notification, PATHS.request)}
        onClick={onNavigate}
      >
        {event.action}
        <OrvexaIcon name="arrow-up-right" className="size-4" />
      </Link>
    </article>
  )
}

function NotificationPreview({ notification, onBack, onNavigate }) {
  const event = notificationEvent(notification.eventCode)
  const summary = notificationSummary(notification)
  return (
    <article className="zrv-wf2-notification-preview">
      <button type="button" className="zrv-wf2-notification-back" onClick={onBack}>
        <OrvexaIcon name="arrow-left" className="size-4" />
        Back to notifications
      </button>
      <div className="zrv-wf2-notification-preview-heading">
        <span className="zrv-wf2-notification-detail-icon">
          <OrvexaIcon name={event.icon} className="size-5" />
        </span>
        <span className="zrv-wf2-notification-type">{notificationTypeLabel(notification)}</span>
      </div>
      <h3>{event.title}</h3>
      <p className="zrv-wf2-notification-detail-description">{event.description(notification)}</p>
      <p className="zrv-wf2-notification-preview-reference">{summary}</p>
      {notification.levelName && (
        <p className="zrv-wf2-notification-preview-level">
          Approval level: <strong>{notification.levelName}</strong>
        </p>
      )}
      <div className="zrv-wf2-notification-preview-actions">
        <Link
          to={PATHS.notifications}
          state={{ notification }}
          onClick={onNavigate}
          className="zrv-wf2-notification-preview-full"
        >
          View full notification
        </Link>
        <Link
          to={notificationPath(notification, PATHS.request)}
          onClick={onNavigate}
          className="zrv-wf2-notification-detail-action"
        >
          {event.action}
          <OrvexaIcon name="arrow-up-right" className="size-4" />
        </Link>
      </div>
    </article>
  )
}

function LoadingRows({ count = 3 }) {
  return (
    <div className="zrv-wf2-notification-skeleton" aria-label="Loading notifications">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="zrv-wf2-notification-skeleton-row">
          <span />
          <div>
            <i />
            <i />
            <i />
          </div>
        </div>
      ))}
      <span className="sr-only" role="status">
        Loading notifications
      </span>
    </div>
  )
}

function NotificationLoadError({ error, retrying, onRetry }) {
  const [copyState, setCopyState] = useState('')
  const friendlyMessage =
    error?.userMessage ??
    (error?.code === 'WF2_NOTIFICATION_SCHEMA_MISSING'
      ? 'Notifications are not configured yet. Please contact your administrator.'
      : error?.status === 401
        ? 'Your session has ended. Sign in again to continue.'
        : error?.status === 503
          ? 'The notification service is temporarily unavailable. Please try again shortly.'
          : error?.code === 'NETWORK_ERROR' || error?.code === 'TIMEOUT'
            ? 'We could not connect to notifications. Check your connection and try again.'
            : 'Notifications could not be loaded right now. Please try again.')
  return (
    <div className="zrv-wf2-notification-error" role="alert">
      <span className="zrv-wf2-notification-error-icon">
        <OrvexaIcon name="cloud-alert" className="size-[18px]" />
      </span>
      <div>
        <h3>Notifications unavailable</h3>
        <p>{friendlyMessage}</p>
        <button type="button" disabled={retrying} onClick={onRetry}>
          {retrying && <OrvexaIcon name="loader-circle" className="size-3.5" />}
          {retrying ? 'Trying again…' : 'Try again'}
        </button>
        {(error?.code || error?.requestId) && (
          <details>
            <summary>Technical details</summary>
            {error.code && <p>Service code: {error.code}</p>}
            {error.requestId && (
              <p className="zrv-wf2-notification-support-ref">
                Support reference: <code>{error.requestId}</code>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(error.requestId)
                      setCopyState('Copied')
                    } catch {
                      setCopyState('Copy is unavailable in this browser')
                    }
                  }}
                >
                  {copyState || 'Copy reference'}
                </button>
              </p>
            )}
          </details>
        )}
      </div>
    </div>
  )
}

function NotificationEmpty({ readStatus, category }) {
  const categoryLabel = CATEGORY_OPTIONS.find(([key]) => key === category)?.[1]
  const noNotifications = readStatus === 'ALL' && category === 'ALL'
  const message =
    readStatus === 'PRIORITY' || (readStatus === 'UNREAD' && category === 'APPROVALS')
      ? 'No unread approval requests are waiting for review.'
      : readStatus === 'UNREAD'
        ? 'You are all caught up.'
        : readStatus === 'READ'
          ? 'No read notifications in this view.'
          : noNotifications
            ? 'Workflow updates will appear here when a request changes.'
            : category === 'ALL'
              ? 'Workflow updates will appear here when an approver is assigned or a request changes state.'
              : `No ${categoryLabel.toLowerCase()} notifications in this view.`
  return (
    <div className="zrv-wf2-notification-empty">
      <span>
        <OrvexaIcon name="bell" className="size-5" />
      </span>
      <h3>
        {readStatus === 'PRIORITY' || (readStatus === 'UNREAD' && category === 'APPROVALS')
          ? 'No priority requests'
          : readStatus === 'UNREAD'
            ? 'You’re all caught up'
            : noNotifications
              ? 'No notifications yet'
              : 'Nothing to see here'}
      </h3>
      <p>{message}</p>
    </div>
  )
}

function PageControls({ pagination, disabled, onPage }) {
  if (!pagination || pagination.totalPages <= 1) return null
  return (
    <div className="zrv-wf2-notification-pagination">
      <span>
        Page {pagination.page} of {pagination.totalPages} · {pagination.total} notifications
      </span>
      <div className="flex gap-2">
        <button
          type="button"
          className="zrv-wf2-notification-page-button"
          disabled={disabled || !pagination.hasPreviousPage}
          onClick={() => onPage(pagination.page - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className="zrv-wf2-notification-page-button"
          disabled={disabled || !pagination.hasNextPage}
          onClick={() => onPage(pagination.page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  )
}

export function Wf2NotificationView({
  openMenu,
  toggleMenu,
  pageMode = false,
  alertsActive = true,
  setAlertsEnabled,
  muteUntil = null,
  setMuteUntil,
  // Page frame for pageMode, passed in by the Notifications page so the header bell does not
  // import Wf2Ui (and the 232 KB workflow stylesheet) into the entry bundle.
  PageFrame,
}) {
  const location = useLocation()
  const { status, user } = useAuth()
  const authenticated = status === 'authenticated'
  const open = !pageMode && authenticated && openMenu === 'notifications'
  const routeNotification = location.state?.notification
  const [pendingId, setPendingId] = useState(null)
  const [pendingAll, setPendingAll] = useState(false)
  const [actionError, setActionError] = useState(null)
  const [readStatus, setReadStatus] = useState('ALL')
  const [category, setCategory] = useState('ALL')
  const [page, setPage] = useState(1)
  const [selectedNotification, setSelectedNotification] = useState(
    pageMode && routeNotification?.notificationId ? routeNotification : null,
  )
  const [muteExpanded, setMuteExpanded] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [pulsePriority, setPulsePriority] = useState(false)
  const triggerRef = useRef(null)
  const panelRef = useRef(null)
  const settingsTriggerRef = useRef(null)
  const settingsPanelRef = useRef(null)
  const [settingsPosition, setSettingsPosition] = useState(null)
  const previousUnreadCount = useRef(null)
  const [panelPosition, setPanelPosition] = useState(null)

  const unread = useResource(
    authenticated ? `wf2-notification-unread-count:${user?.id ?? ''}` : null,
    (signal) => wf2Service.unreadNotificationCount({ signal }),
  )
  const reloadUnread = unread.reload
  const listQuery = pageMode
    ? {
        page,
        pageSize: 20,
        readStatus: readStatus === 'PRIORITY' ? 'UNREAD' : readStatus,
        ...((readStatus === 'PRIORITY' ? 'APPROVALS' : category) === 'ALL'
          ? {}
          : { category: readStatus === 'PRIORITY' ? 'APPROVALS' : category }),
      }
    : { page: 1, pageSize: 5, readStatus: 'ALL' }
  const listKey =
    authenticated && (pageMode || open)
      ? `wf2-notification-list:${user?.id ?? ''}:${JSON.stringify(listQuery)}`
      : null
  const notifications = useResource(
    listKey,
    (signal) => wf2Service.listNotifications(listQuery, { signal }),
    { preserveDataOnError: true },
  )
  const summary = useResource(
    authenticated && pageMode ? `wf2-notification-summary:${user?.id ?? ''}` : null,
    async (signal) => {
      const [all, priority] = await Promise.all([
        wf2Service.listNotifications({ page: 1, pageSize: 1, readStatus: 'ALL' }, { signal }),
        wf2Service.listNotifications(
          { page: 1, pageSize: 1, readStatus: 'UNREAD', category: 'APPROVALS' },
          { signal },
        ),
      ])
      return {
        total: all.pagination.total,
        priority: priority.pagination.total,
      }
    },
  )
  const reloadSummary = summary.reload
  const reloadNotifications = notifications.reload
  const notificationData = notifications.data
  const unreadCount = unread.status === 'error' ? null : (unread.data ?? null)
  const notificationItems = notificationData?.items ?? []
  const notificationError = notifications.error ?? (pageMode ? null : unread.error)
  const visibleError =
    notificationError ??
    (actionError ? { code: 'NOTIFICATION_ACTION_FAILED', userMessage: actionError.message } : null)
  const retrying =
    notifications.status === 'loading' ||
    notifications.refreshing ||
    (!pageMode && (unread.status === 'loading' || unread.refreshing))

  useEffect(() => {
    if (!authenticated || pageMode || unread.status !== 'ready' || unread.refreshing)
      return undefined
    const timer = window.setInterval(() => {
      if (!tabHidden()) reloadUnread()
    }, POLL_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [authenticated, pageMode, unread.status, unread.refreshing, reloadUnread])

  useEffect(() => {
    if ((!open && !pageMode) || notifications.status !== 'ready' || notifications.refreshing)
      return undefined
    const timer = window.setInterval(() => {
      if (!tabHidden()) reloadNotifications()
    }, POLL_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [open, pageMode, notifications.status, notifications.refreshing, reloadNotifications])

  useEffect(() => {
    if (!authenticated || !pageMode) return undefined
    const timer = window.setInterval(() => {
      if (tabHidden()) return
      if (unread.status !== 'loading' && !unread.refreshing) reloadUnread()
      if (summary.status !== 'loading' && !summary.refreshing) reloadSummary()
    }, POLL_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [
    authenticated, pageMode, unread.status, unread.refreshing,
    summary.status, summary.refreshing, reloadUnread, reloadSummary,
  ])

  useEffect(() => {
    if (!authenticated) return undefined
    let hiddenAt = tabHidden() ? Date.now() : null
    const onVisibilityChange = () => {
      if (tabHidden()) {
        hiddenAt = Date.now()
        return
      }
      const missedPoll = hiddenAt !== null && Date.now() - hiddenAt >= POLL_INTERVAL_MS
      hiddenAt = null
      if (!missedPoll) return
      reloadUnread()
      if (pageMode || open) reloadNotifications()
      if (pageMode) reloadSummary()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [authenticated, pageMode, open, reloadUnread, reloadNotifications, reloadSummary])

  useEffect(() => {
    if (!authenticated) return undefined
    const refreshCount = () => {
      reloadUnread()
      if (pageMode) {
        reloadNotifications()
        reloadSummary()
      }
    }
    window.addEventListener(WF2_NOTIFICATIONS_UPDATED_EVENT, refreshCount)
    return () => window.removeEventListener(WF2_NOTIFICATIONS_UPDATED_EVENT, refreshCount)
  }, [authenticated, pageMode, reloadUnread, reloadNotifications, reloadSummary])

  useLayoutEffect(() => {
    if (!pageMode || !settingsOpen) return undefined

    const position = () => {
      const rect = settingsTriggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const viewportWidth = document.documentElement.clientWidth
      const width = Math.max(0, Math.min(390, viewportWidth - 24))
      const top = Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - 160))
      const left = Math.max(12, Math.min(rect.right - width, viewportWidth - width - 12))
      setSettingsPosition({
        position: 'fixed',
        top,
        left,
        width,
        maxHeight: Math.max(0, window.innerHeight - top - 12),
      })
    }

    position()
    window.addEventListener('resize', position)
    return () => window.removeEventListener('resize', position)
  }, [pageMode, settingsOpen])

  const settingsPositionReady = Boolean(settingsPosition)

  useEffect(() => {
    if (!pageMode || !settingsOpen || !settingsPositionReady) return
    settingsPanelRef.current?.querySelector('button')?.focus({ preventScroll: true })
  }, [pageMode, settingsOpen, settingsPositionReady])

  useEffect(() => {
    if (!pageMode || !settingsOpen) return undefined
    const closeOnOutsideClick = (event) => {
      if (
        !settingsTriggerRef.current?.contains(event.target) &&
        !settingsPanelRef.current?.contains(event.target)
      ) {
        setSettingsOpen(false)
      }
    }
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return
      setSettingsOpen(false)
      settingsTriggerRef.current?.focus()
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [pageMode, settingsOpen])

  useEffect(() => {
    if (unread.status !== 'ready' || unread.refreshing || unreadCount === null) return undefined
    const previousCount = previousUnreadCount.current
    previousUnreadCount.current = unreadCount
    if (previousCount === null || unreadCount <= previousCount) return undefined
    setPulsePriority(true)
    const timer = window.setTimeout(() => setPulsePriority(false), 1800)
    return () => window.clearTimeout(timer)
  }, [unread.status, unread.refreshing, unreadCount])

  useLayoutEffect(() => {
    if (!open || pageMode) return undefined

    const positionPanel = () => {
      const trigger = triggerRef.current
      const panel = panelRef.current
      if (!trigger || !panel) return

      const rect = trigger.getBoundingClientRect()
      const position = positionNotificationPanel(
        rect,
        panel.offsetWidth,
        panel.scrollHeight + 2,
        document.documentElement.clientWidth,
        window.innerHeight,
      )
      setPanelPosition((previous) =>
        previous?.left === position.left &&
        previous?.top === position.top &&
        previous?.maxHeight === position.maxHeight
          ? previous
          : position,
      )
    }

    positionPanel()
    // Scroll and resize fire many times per frame and every call forces a layout read; measure
    // at most once per animation frame, with passive listeners so scrolling is never blocked.
    let frame = 0
    const schedule = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        positionPanel()
      })
    }
    const scrollOptions = { capture: true, passive: true }
    window.addEventListener('resize', schedule, { passive: true })
    window.addEventListener('scroll', schedule, scrollOptions)
    window.visualViewport?.addEventListener('resize', schedule, { passive: true })
    window.visualViewport?.addEventListener('scroll', schedule, { passive: true })
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    if (triggerRef.current) observer?.observe(triggerRef.current)
    if (panelRef.current) observer?.observe(panelRef.current)

    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule, { passive: true })
      window.removeEventListener('scroll', schedule, scrollOptions)
      window.visualViewport?.removeEventListener('resize', schedule, { passive: true })
      window.visualViewport?.removeEventListener('scroll', schedule, { passive: true })
      observer?.disconnect()
    }
  }, [open, pageMode, notifications.status, notifications.data, readStatus])

  const muteFor = useCallback(
    (option) => {
      const now = new Date()
      const durations = {
        '30m': 30 * 60 * 1000,
        '1h': 60 * 60 * 1000,
        '4h': 4 * 60 * 60 * 1000,
      }
      if (option === 'tomorrow') {
        now.setDate(now.getDate() + 1)
        now.setHours(0, 0, 0, 0)
        setMuteUntil?.(now.getTime())
      } else if (option === 'manual') {
        setMuteUntil?.('manual')
      } else if (option in durations) {
        setMuteUntil?.(Date.now() + durations[option])
      }
      setMuteExpanded(false)
    },
    [setMuteUntil],
  )

  if (!authenticated) return null

  const refreshAfterAction = () => {
    if (!pageMode) reloadNotifications()
    window.dispatchEvent(new Event(WF2_NOTIFICATIONS_UPDATED_EVENT))
  }

  const markRead = async (notificationId) => {
    if (pendingId !== null || pendingAll) return
    setPendingId(notificationId)
    setActionError(null)
    try {
      await wf2Service.markNotificationRead(notificationId)
      refreshAfterAction()
    } catch (error) {
      setActionError({
        message: describeFailure(error).message,
        retry: () => markRead(notificationId),
      })
    } finally {
      setPendingId(null)
    }
  }

  const markAllRead = async () => {
    if (
      pendingId !== null ||
      pendingAll ||
      (!pageMode && (unreadCount === null || unreadCount === 0))
    )
      return
    setPendingAll(true)
    setActionError(null)
    try {
      await wf2Service.markAllNotificationsRead()
      refreshAfterAction()
    } catch (error) {
      setActionError({ message: describeFailure(error).message, retry: markAllRead })
    } finally {
      setPendingAll(false)
    }
  }

  const onNavigate = () => {
    toggleMenu?.(null)
  }
  const toggleAlerts = (enabled) => setAlertsEnabled?.(enabled)
  const openNotificationDetails = (notification) => {
    setSelectedNotification(notification)
    if (!notification.readAt) void markRead(notification.notificationId)
  }
  const retryNotifications = () => {
    setActionError(null)
    reloadNotifications()
    reloadUnread()
    if (pageMode) reloadSummary()
  }
  const retryError = () => {
    if (actionError && !notificationError) {
      actionError.retry()
      return
    }
    retryNotifications()
  }
  const notificationContent = () => {
    if (!notificationData) {
      return notifications.status === 'loading' && !visibleError ? <LoadingRows count={6} /> : null
    }
    if (!notificationData.items.length && notifications.status !== 'error')
      return <NotificationEmpty readStatus={readStatus} category={category} />
    if (!notificationData.items.length) return null
    return (
      <>
        <NotificationTable
          items={notificationData.items}
          pendingId={pendingAll ? 'all' : pendingId}
          onMarkRead={markRead}
          onNavigate={onNavigate}
          onOpen={openNotificationDetails}
        />
        <PageControls
          pagination={notificationData.pagination}
          disabled={
            notifications.status === 'error' ||
            notifications.refreshing ||
            pendingAll ||
            pendingId !== null
          }
          onPage={setPage}
        />
      </>
    )
  }

  const notificationFilters = (includeAll) => (
    <div
      className="zrv-wf2-notification-read-filters"
      role="group"
      aria-label="Filter by read status"
    >
      {(includeAll ? READ_OPTIONS : READ_OPTIONS.slice(0, 2)).map(([value, label]) => (
        <button
          key={value}
          type="button"
          className={readStatus === value ? 'is-selected' : ''}
          aria-pressed={readStatus === value}
          onClick={() => {
            setReadStatus(value)
            if (value === 'PRIORITY') setCategory('ALL')
            setPage(1)
          }}
        >
          {label}
        </button>
      ))}
    </div>
  )

  if (pageMode) {
    return (
      <PageFrame
        eyebrow="Workflow Manager V2 · Notifications"
        title="Notification center"
        actions={
          <Link className="btn-secondary" to="/dashboard">
            Back to dashboard
          </Link>
        }
      >
        <NotificationSummary
          total={summary.status === 'error' ? null : summary.data?.total ?? null}
          unread={unreadCount}
          priority={summary.status === 'error' ? null : summary.data?.priority ?? null}
          failed={summary.status === 'error' || unread.status === 'error'}
          onRetry={() => {
            reloadSummary()
            reloadUnread()
          }}
        />
        <section className="zrv-wf2-notification-page" aria-label="Notifications">
          <div className="zrv-wf2-notification-toolbar-wrap">
            <div className="zrv-wf2-notification-page-toolbar">
              {notificationFilters(true)}
              <label className="zrv-wf2-notification-category">
                Category
                <select
                  value={category}
                  disabled={readStatus === 'PRIORITY'}
                  onChange={(event) => {
                    setCategory(event.target.value)
                    setPage(1)
                  }}
                >
                  {CATEGORY_OPTIONS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="zrv-wf2-notification-mark-all"
                disabled={
                  pendingAll || pendingId !== null || unreadCount === null || unreadCount === 0
                }
                onClick={markAllRead}
              >
                {pendingAll ? 'Marking…' : 'Mark all as read'}
              </button>
              <button
                ref={settingsTriggerRef}
                type="button"
                className="zrv-wf2-notification-settings-trigger"
                aria-expanded={settingsOpen}
                aria-controls="notification-settings"
                onClick={() => {
                  if (!settingsOpen) setSettingsPosition(null)
                  setSettingsOpen((current) => !current)
                }}
              >
                <OrvexaIcon name="settings-2" className="size-4" />
                Settings
                <OrvexaIcon
                  name="chevron-down"
                  className={`zrv-wf2-notification-settings-chevron${settingsOpen ? ' is-open' : ''}`}
                />
              </button>
            </div>
            {settingsOpen && settingsPosition && createPortal(
              <div
                ref={settingsPanelRef}
                style={settingsPosition}
                id="notification-settings"
                className="zrv-wf2-notification-settings-panel"
                role="group"
                aria-label="Notification settings"
              >
                <div
                  className="zrv-wf2-notification-preference-row zrv-wf2-notification-preference-inline"
                >
                  <span className="zrv-wf2-notification-preference-icon">
                    <OrvexaIcon name="settings-2" />
                  </span>
                  <span className="zrv-wf2-notification-preference-copy">
                    <strong>Notification Preferences</strong>
                    <small>Manage in-app alerts on this device</small>
                  </span>
                  <NotificationSwitch
                    active={alertsActive}
                    onToggle={toggleAlerts}
                    location="Notification Center"
                  />
                </div>
                <div>
                  <button
                    type="button"
                    className="zrv-wf2-notification-preference-row"
                    aria-expanded={muteExpanded}
                    onClick={() => setMuteExpanded((expanded) => !expanded)}
                  >
                    <span className="zrv-wf2-notification-preference-icon">
                      <OrvexaIcon name="bell-off" />
                    </span>
                    <span className="zrv-wf2-notification-preference-copy">
                      <strong>Mute Notifications</strong>
                      <small>{muteLabel(muteUntil)}</small>
                    </span>
                    <OrvexaIcon
                      name="chevron-right"
                      className={`zrv-wf2-notification-row-chevron${muteExpanded ? ' is-expanded' : ''}`}
                    />
                  </button>
                  {muteExpanded && (
                    <div className="zrv-wf2-notification-mute-options">
                      {[
                        ['30m', '30 minutes'],
                        ['1h', '1 hour'],
                        ['4h', '4 hours'],
                        ['tomorrow', 'Until tomorrow'],
                        ['manual', 'Until manually enabled'],
                      ].map(([value, label]) => (
                        <button key={value} type="button" onClick={() => muteFor(value)}>
                          {label}
                        </button>
                      ))}
                      {muteUntil !== null && (
                        <button type="button" onClick={() => setMuteUntil?.(null)}>
                          Clear mute
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>,
              document.body,
            )}
          </div>
          <div className="zrv-wf2-notification-page-content">
            {(notificationData || unreadCount !== null) && (
              <NotificationBriefing
                items={notificationItems}
                unreadCount={unreadCount}
                unavailable={Boolean(notificationError)}
              />
            )}
            {visibleError && (
              <NotificationLoadError
                error={visibleError}
                retrying={notificationError ? retrying : pendingAll || pendingId !== null}
                onRetry={retryError}
              />
            )}
            {selectedNotification ? (
              <NotificationDetail
                notification={selectedNotification}
                onBack={() => setSelectedNotification(null)}
                onNavigate={onNavigate}
              />
            ) : (
              notificationContent()
            )}
            {notifications.refreshing && (
              <span className="zrv-wf2-notification-refreshing" role="status">
                Updating notifications…
              </span>
            )}
          </div>
        </section>
      </PageFrame>
    )
  }

  return (
    <div
      className={`dropdown relative zrv-wf2-notification${open ? ' is-open' : ''}`}
      data-orvexa-dropdown
    >
      <div
        className={`zrv-wf2-notification-capsule${unreadCount > 0 ? ' has-unread' : ''}${pulsePriority ? ' is-pulsing' : ''}${open ? ' is-active' : ''}${alertsActive ? '' : ' is-muted'}`}
      >
        <button
          ref={triggerRef}
          id="notifications-trigger"
          className="dropdown-trigger zrv-wf2-notification-trigger"
          type="button"
          aria-label={[
            'Notifications',
            unreadCount === null ? null : `${unreadCount} unread`,
            alertsActive ? 'alerts active' : 'alerts paused',
          ]
            .filter(Boolean)
            .join(', ')}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-controls="notifications-panel"
          onClick={() => {
            setActionError(null)
            setSelectedNotification(null)
            toggleMenu(open ? null : 'notifications')
          }}
          onKeyDown={(event) => {
            if (open && (event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey))) {
              const first = panelRef.current?.querySelector(
                'button:not(:disabled), a[href], select:not(:disabled)',
              )
              if (first) {
                event.preventDefault()
                first.focus()
              }
            }
          }}
        >
          <OrvexaIcon name="bell" className="size-[18px]" />
          {unreadCount !== null && unreadCount > 0 && (
            <span className="zrv-wf2-notification-badge" aria-hidden="true">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </div>

      {open &&
        createPortal(
          <div data-orvexa-dropdown-portal="notifications">
            <section
              ref={panelRef}
              id="notifications-panel"
              className="zrv-wf2-notification-panel is-open"
              role="dialog"
              aria-modal="false"
              aria-label="Notifications"
              style={{
                left: panelPosition?.left ?? 0,
                top: panelPosition?.top ?? 0,
                maxHeight: panelPosition?.maxHeight ?? 'min(70dvh, 38rem)',
                visibility: panelPosition ? 'visible' : 'hidden',
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Tab') return
                const focusable = panelRef.current?.querySelectorAll(
                  'button:not(:disabled), a[href], select:not(:disabled)',
                )
                if (!focusable?.length) return
                const first = focusable[0]
                const last = focusable[focusable.length - 1]
                if (event.shiftKey && document.activeElement === first) {
                  event.preventDefault()
                  triggerRef.current?.focus()
                } else if (!event.shiftKey && document.activeElement === last) {
                  event.preventDefault()
                  triggerRef.current?.focus()
                }
              }}
            >
              <div className="zrv-wf2-notification-panel-head">
                <div className="zrv-wf2-notification-panel-heading">
                  <div className="zrv-wf2-notification-panel-title">
                    <h2>Notifications</h2>
                  </div>
                </div>
                <div className="zrv-wf2-notification-panel-head-actions">
                  {(unreadCount > 0 || pendingAll) && (
                    <button
                      type="button"
                      className="zrv-wf2-notification-mark-all"
                      disabled={pendingAll || pendingId !== null || unread.refreshing}
                      onClick={markAllRead}
                    >
                      {pendingAll || unread.refreshing ? 'Marking…' : 'Mark all as read'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="zrv-wf2-notification-close"
                    aria-label="Close notifications"
                    onClick={() => {
                      setSelectedNotification(null)
                      toggleMenu(null)
                      triggerRef.current?.focus()
                    }}
                  >
                    <OrvexaIcon name="x" className="size-4" />
                  </button>
                </div>
              </div>
              {visibleError && (
                <NotificationLoadError
                  error={visibleError}
                  retrying={retrying || pendingAll || pendingId !== null}
                  onRetry={retryError}
                />
              )}
              <div className="zrv-wf2-notification-panel-content">
                {selectedNotification ? (
                  <NotificationPreview
                    notification={selectedNotification}
                    onBack={() => setSelectedNotification(null)}
                    onNavigate={onNavigate}
                  />
                ) : (
                  <>
                    {notifications.status === 'loading' && !notificationData && !visibleError && (
                      <LoadingRows count={3} />
                    )}
                    {notificationData?.items.length > 0 && (
                      <NotificationRows
                        items={notificationData.items}
                        pendingId={pendingAll ? 'all' : pendingId}
                        onMarkRead={markRead}
                        onNavigate={onNavigate}
                        onOpen={openNotificationDetails}
                        groupByDate
                        compact
                      />
                    )}
                    {notificationData &&
                      notificationData.items.length === 0 &&
                      notifications.status === 'ready' &&
                      !visibleError && <NotificationEmpty readStatus="ALL" category="ALL" />}
                  </>
                )}
              </div>
              <div className="zrv-wf2-notification-panel-footer">
                <Link to={PATHS.notifications} onClick={onNavigate}>
                  View all notifications
                  <OrvexaIcon name="chevron-right" className="size-4" />
                </Link>
              </div>
            </section>
          </div>,
          document.body,
        )}
    </div>
  )
}

export default function Wf2NotificationBell(props) {
  return <Wf2NotificationView {...props} />
}
