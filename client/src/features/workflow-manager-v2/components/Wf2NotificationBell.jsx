import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { formatInstant, describeFailure } from '@/features/security-administration/adminFeedback.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import useAuth from '@/features/auth/useAuth.js'
import { Wf2Page } from './Wf2Ui.jsx'
import { PATHS } from '../wf2Model.js'
import { positionNotificationPanel } from '../wf2NotificationLayout.js'
import {
  buildSmartBriefing,
  countPriorityUnread,
  groupNotificationsByDay,
  isPriorityNotification,
  notificationEvent,
} from '../wf2NotificationPresentation.js'
import { wf2Service } from '../wf2Service.js'
import './Wf2NotificationBell.css'

export const WF2_NOTIFICATIONS_UPDATED_EVENT = 'wf2:notifications-updated'

const CATEGORY_OPTIONS = [
  ['ALL', 'All categories'],
  ['APPROVALS', 'Approvals'],
  ['OUTCOMES', 'Outcomes'],
  ['SYSTEM', 'Cancellations'],
]

const READ_OPTIONS = [
  ['ALL', 'All notifications'],
  ['UNREAD', 'Unread'],
  ['READ', 'Read'],
]

function relativeTime(value) {
  if (typeof value !== 'string') return '—'
  const timestamp = Date.parse(value)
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
  return formatInstant(value)
}

function NotificationRows({
  items,
  pendingId,
  onMarkRead,
  onNavigate,
  onOpen,
  groupByDate = false,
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
              const summary =
                [notification.formName, notification.reference].filter(Boolean).join(' · ') ||
                'Workflow request'
              return (
                <li
                  key={notification.notificationId}
                  className={`zrv-wf2-notification-item${notification.readAt ? '' : ' is-unread'}${priority ? ' is-priority' : ''}`}
                >
                  <span className="zrv-wf2-notification-icon">
                    <OrvexaIcon name={event.icon} className="size-[18px]" />
                  </span>
                  <div className="zrv-wf2-notification-copy">
                    <div className="zrv-wf2-notification-title-row">
                      {onOpen ? (
                        <button
                          type="button"
                          className="zrv-wf2-notification-title"
                          aria-label={`View details: ${event.title}`}
                          onClick={() => onOpen(notification)}
                        >
                          {event.title}
                        </button>
                      ) : (
                        <h4>{event.title}</h4>
                      )}
                      {priority && <span className="zrv-wf2-notification-priority">Priority</span>}
                      {!notification.readAt && (
                        <span className="zrv-wf2-notification-unread" aria-label="Unread" />
                      )}
                    </div>
                    <p className="zrv-wf2-notification-description">
                      {event.description(notification)}
                    </p>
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
                            {pendingId === notification.notificationId ? 'Saving…' : 'Mark read'}
                          </button>
                        )}
                        <Link to={PATHS.request(notification.instanceId)} onClick={onNavigate}>
                          {event.action}
                        </Link>
                      </span>
                    </div>
                  </div>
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
        to={PATHS.request(notification.instanceId)}
        onClick={onNavigate}
      >
        {event.action}
        <OrvexaIcon name="arrow-up-right" className="size-4" />
      </Link>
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
  const message =
    readStatus === 'UNREAD' && category === 'APPROVALS'
      ? 'No unread approval requests are waiting for review.'
      : readStatus === 'UNREAD'
        ? 'You are all caught up.'
        : readStatus === 'READ'
          ? 'No read notifications in this view.'
          : category === 'ALL'
            ? 'Workflow updates will appear here when an approver is assigned or a request changes state.'
            : `No ${categoryLabel.toLowerCase()} notifications in this view.`
  return (
    <div className="zrv-wf2-notification-empty">
      <span>
        <OrvexaIcon name="bell" className="size-5" />
      </span>
      <h3>
        {readStatus === 'UNREAD' && category === 'APPROVALS'
          ? 'No priority requests'
          : readStatus === 'UNREAD'
            ? 'You’re all caught up'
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

export function Wf2NotificationView({ openMenu, toggleMenu, pageMode = false }) {
  const { status, user } = useAuth()
  const authenticated = status === 'authenticated'
  const open = !pageMode && authenticated && openMenu === 'notifications'
  const [pendingId, setPendingId] = useState(null)
  const [pendingAll, setPendingAll] = useState(false)
  const [actionError, setActionError] = useState(null)
  const [readStatus, setReadStatus] = useState('ALL')
  const [compactFilter, setCompactFilter] = useState('ALL')
  const [category, setCategory] = useState('ALL')
  const [page, setPage] = useState(1)
  const [selectedNotification, setSelectedNotification] = useState(null)
  const [pulsePriority, setPulsePriority] = useState(false)
  const triggerRef = useRef(null)
  const panelRef = useRef(null)
  const previousPriorityCount = useRef(null)
  const [panelPosition, setPanelPosition] = useState(null)

  const unread = useResource(
    authenticated && !pageMode ? `wf2-notification-unread-count:${user?.id ?? ''}` : null,
    (signal) => wf2Service.unreadNotificationCount({ signal }),
  )
  const reloadUnread = unread.reload
  const pageSize = pageMode ? 20 : 8
  const listQuery = pageMode
    ? {
        page,
        pageSize,
        readStatus,
        ...(category === 'ALL' ? {} : { category }),
      }
    : {
        page: 1,
        pageSize: 8,
        readStatus: compactFilter === 'ALL' ? 'ALL' : 'UNREAD',
        ...(compactFilter === 'PRIORITY' ? { category: 'APPROVALS' } : {}),
      }
  const listKey =
    open || pageMode ? `wf2-notification-list:${user?.id ?? ''}:${JSON.stringify(listQuery)}` : null
  const notifications = useResource(
    listKey,
    (signal) => wf2Service.listNotifications(listQuery, { signal }),
    { preserveDataOnError: true },
  )
  const reloadNotifications = notifications.reload
  const notificationData = notifications.data
  const unreadCount = unread.status === 'error' ? null : (unread.data ?? null)
  const notificationItems = notificationData?.items ?? []
  const priorityUnreadCount = countPriorityUnread(notificationItems)
  const notificationError = notifications.error ?? (pageMode ? null : unread.error)
  const visibleError =
    notificationError ??
    (actionError ? { code: 'NOTIFICATION_ACTION_FAILED', userMessage: actionError.message } : null)
  const retrying =
    notifications.status === 'loading' ||
    (!pageMode && unread.status === 'loading' && !notifications.error)

  useEffect(() => {
    if (!authenticated || pageMode || unread.status !== 'ready' || unread.refreshing)
      return undefined
    const timer = window.setInterval(reloadUnread, 30000)
    return () => window.clearInterval(timer)
  }, [authenticated, pageMode, unread.status, unread.refreshing, reloadUnread])

  useEffect(() => {
    if ((!open && !pageMode) || notifications.status !== 'ready' || notifications.refreshing)
      return undefined
    const timer = window.setInterval(reloadNotifications, 30000)
    return () => window.clearInterval(timer)
  }, [open, pageMode, notifications.status, notifications.refreshing, reloadNotifications])

  useEffect(() => {
    if (!authenticated || pageMode) return undefined
    const refreshCount = () => reloadUnread()
    window.addEventListener(WF2_NOTIFICATIONS_UPDATED_EVENT, refreshCount)
    return () => window.removeEventListener(WF2_NOTIFICATIONS_UPDATED_EVENT, refreshCount)
  }, [authenticated, pageMode, reloadUnread])

  useEffect(() => {
    if (!open || notifications.status !== 'ready' || notifications.refreshing) return undefined
    const previousCount = previousPriorityCount.current
    previousPriorityCount.current = priorityUnreadCount
    if (previousCount === null || priorityUnreadCount <= previousCount) return undefined
    setPulsePriority(true)
    const timer = window.setTimeout(() => setPulsePriority(false), 1800)
    return () => window.clearTimeout(timer)
  }, [open, notifications.status, notifications.refreshing, priorityUnreadCount])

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
    window.addEventListener('resize', positionPanel)
    window.addEventListener('scroll', positionPanel, true)
    window.visualViewport?.addEventListener('resize', positionPanel)
    window.visualViewport?.addEventListener('scroll', positionPanel)
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(positionPanel)
    if (triggerRef.current) observer?.observe(triggerRef.current)
    if (panelRef.current) observer?.observe(panelRef.current)

    return () => {
      window.removeEventListener('resize', positionPanel)
      window.removeEventListener('scroll', positionPanel, true)
      window.visualViewport?.removeEventListener('resize', positionPanel)
      window.visualViewport?.removeEventListener('scroll', positionPanel)
      observer?.disconnect()
    }
  }, [open, pageMode, notifications.status, notifications.data, readStatus, compactFilter])

  if (!authenticated) return null

  const refreshAfterAction = () => {
    reloadNotifications()
    if (!pageMode) reloadUnread()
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
  const openNotificationDetails = (notification) => {
    setSelectedNotification(notification)
    if (!notification.readAt) void markRead(notification.notificationId)
  }
  const retryNotifications = () => {
    setActionError(null)
    reloadNotifications()
    if (!pageMode) reloadUnread()
  }
  const retryError = () => {
    if (actionError && !notificationError) {
      actionError.retry()
      return
    }
    retryNotifications()
  }
  const notificationContent = (compact) => {
    const emptyReadStatus = compact ? (compactFilter === 'ALL' ? 'ALL' : 'UNREAD') : readStatus
    const emptyCategory = compact ? (compactFilter === 'PRIORITY' ? 'APPROVALS' : 'ALL') : category
    if (!notificationData) {
      return notifications.status === 'loading' && !visibleError ? (
        <LoadingRows count={compact ? 3 : 6} />
      ) : null
    }
    if (!notificationData.items.length && notifications.status !== 'error')
      return <NotificationEmpty readStatus={emptyReadStatus} category={emptyCategory} />
    if (!notificationData.items.length) return null
    return (
      <>
        <NotificationRows
          items={notificationData.items}
          pendingId={pendingAll ? 'all' : pendingId}
          onMarkRead={markRead}
          onNavigate={onNavigate}
          onOpen={compact ? openNotificationDetails : undefined}
          groupByDate={!compact}
        />
        {!compact && (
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
        )}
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
            setPage(1)
          }}
        >
          {label}
        </button>
      ))}
    </div>
  )

  const compactFilters = (
    <div
      className="zrv-wf2-notification-quick-filters"
      role="group"
      aria-label="Notification filter"
    >
      {[
        ['ALL', 'All'],
        ['UNREAD', 'Unread'],
        ['PRIORITY', 'Priority'],
      ].map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={compactFilter === value}
          className={compactFilter === value ? 'is-selected' : ''}
          onClick={() => {
            setCompactFilter(value)
            setSelectedNotification(null)
          }}
        >
          {label}
        </button>
      ))}
    </div>
  )

  if (pageMode) {
    return (
      <Wf2Page
        eyebrow="Workflow Manager V2 · Notifications"
        title="Notification center"
        description="Review workflow assignments and request updates."
        actions={
          <Link className="btn-secondary" to="/dashboard">
            Back to dashboard
          </Link>
        }
      >
        <section className="zrv-wf2-notification-page" aria-label="Notifications">
          <div className="zrv-wf2-notification-page-toolbar">
            {notificationFilters(true)}
            <label className="zrv-wf2-notification-category">
              Category
              <select
                value={category}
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
              disabled={pendingAll || pendingId !== null}
              onClick={markAllRead}
            >
              {pendingAll ? 'Marking…' : 'Mark all as read'}
            </button>
          </div>
          <div className="zrv-wf2-notification-page-content">
            {visibleError && (
              <NotificationLoadError
                error={visibleError}
                retrying={notificationError ? retrying : pendingAll || pendingId !== null}
                onRetry={retryError}
              />
            )}
            {notificationContent(false)}
            {notifications.refreshing && (
              <span className="zrv-wf2-notification-refreshing" role="status">
                Updating notifications…
              </span>
            )}
          </div>
        </section>
      </Wf2Page>
    )
  }

  return (
    <div
      className={`dropdown relative zrv-wf2-notification${open ? ' is-open' : ''}`}
      data-orvexa-dropdown
    >
      <button
        ref={triggerRef}
        id="notifications-trigger"
        className={`dropdown-trigger icon-button relative zrv-wf2-notification-capsule${priorityUnreadCount > 0 ? ' has-priority' : ''}${pulsePriority ? ' is-pulsing' : ''}${open ? ' is-active' : ''}`}
        type="button"
        aria-label={[
          'Notifications',
          unreadCount === null ? null : `${unreadCount} unread`,
          priorityUnreadCount > 0 ? 'approval requests need attention' : null,
        ]
          .filter(Boolean)
          .join(', ')}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="notifications-panel"
        onClick={() => {
          setActionError(null)
          if (open) {
            setSelectedNotification(null)
            toggleMenu(null)
          } else {
            setSelectedNotification(null)
            toggleMenu('notifications')
          }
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
                <div className="zrv-wf2-notification-panel-title">
                  <h2>Notifications</h2>
                  <p>
                    {unreadCount === null ? 'Unread count unavailable' : `${unreadCount} unread`}
                  </p>
                </div>
                <div className="zrv-wf2-notification-panel-head-actions">
                  <button
                    type="button"
                    className="zrv-wf2-notification-mark-all"
                    disabled={
                      unreadCount === null || unreadCount === 0 || pendingAll || pendingId !== null
                    }
                    onClick={markAllRead}
                  >
                    <OrvexaIcon name="check-check" className="size-4" />
                    <span>{pendingAll ? 'Marking…' : 'Mark all read'}</span>
                  </button>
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
              <NotificationBriefing
                items={notificationItems}
                unreadCount={unreadCount}
                unavailable={Boolean(visibleError)}
              />
              <div className="zrv-wf2-notification-panel-filters">{compactFilters}</div>
              <div className="zrv-wf2-notification-panel-content">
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
                  notificationContent(true)
                )}
              </div>
              <div className="zrv-wf2-notification-panel-footer">
                <Link to={PATHS.notifications} onClick={onNavigate}>
                  <span>View all notifications</span>
                  <OrvexaIcon name="arrow-up-right" className="size-4" />
                </Link>
                <span>Refreshes automatically</span>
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
