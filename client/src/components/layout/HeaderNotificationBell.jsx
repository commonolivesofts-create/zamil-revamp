import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { isFeatureEnabled } from '@/config/appNavigation.js'
import { publishNavigationFacts } from '@/config/navigationFacts.js'
import usePermissions from '@/features/access/usePermissions.js'
import useAuth from '@/features/auth/useAuth.js'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import {
  combinedUnread,
  hubUnread,
  loadHubNotifications,
  mergeNotifications,
  withRead,
} from '@/features/training-hub/trainingHubNotifications.js'
import { trainingHubNotificationsApi } from '@/features/training-hub/trainingHubNotificationsApi.js'
import Wf2NotificationBell, {
  WF2_NOTIFICATIONS_UPDATED_EVENT,
} from '@/features/workflow-manager-v2/components/Wf2NotificationBell.jsx'
import { PATHS } from '@/features/workflow-manager-v2/wf2Model.js'
import { positionNotificationPanel } from '@/features/workflow-manager-v2/wf2NotificationLayout.js'
import {
  groupNotificationsByDay,
  isPriorityNotification,
  notificationDetailsLabel,
  notificationEvent,
  notificationPath,
  notificationSummary,
} from '@/features/workflow-manager-v2/wf2NotificationPresentation.js'
import { wf2NotificationsApi } from '@/features/workflow-manager-v2/wf2NotificationsApi.js'
import './HeaderNotificationBell.css'

const TRAINING_HUB = { env: 'VITE_FEATURE_TRAINING_HUB_MODULE' }
// Workflow messages at the pace of their own bell; Training Hub messages are never urgent.
const WORKFLOW_POLL_MS = 30_000
const TRAINING_POLL_MS = 60_000
const VIEWS = [
  ['ALL', 'All'],
  ['WORKFLOW', 'Workflow'],
  ['TRAINING', 'Training Hub'],
]
const tabHidden = () => document.visibilityState === 'hidden'

/**
 * The header bell. People who use the Training Hub see its messages beside the Workflow Manager V2
 * ones; everybody else gets the Workflow Manager V2 bell unchanged, and nothing is asked of the hub.
 */
export default function HeaderNotificationBell(props) {
  const { status, user } = useAuth()
  const access = usePermissions()
  const withTraining =
    status === 'authenticated' &&
    isFeatureEnabled(TRAINING_HUB) &&
    access.can?.('TRAINING_HUB.HUB:VIEW') === true
  if (!withTraining) return <Wf2NotificationBell {...props} />
  // Keyed by person, so a new sign-in never shows the previous person's messages.
  return <CombinedBell key={user?.id ?? ''} userId={user?.id ?? ''} {...props} />
}

/** Reloads every `interval` while the tab is visible, and once on return after a missed turn. */
function usePolling(active, busy, reload, interval) {
  useEffect(() => {
    if (!active || busy) return undefined
    const timer = window.setInterval(() => {
      if (!tabHidden()) reload()
    }, interval)
    return () => window.clearInterval(timer)
  }, [active, busy, reload, interval])

  useEffect(() => {
    if (!active) return undefined
    let hiddenAt = tabHidden() ? Date.now() : null
    const onVisibilityChange = () => {
      if (tabHidden()) {
        hiddenAt = Date.now()
        return
      }
      const missed = hiddenAt !== null && Date.now() - hiddenAt >= interval
      hiddenAt = null
      if (missed) reload()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [active, reload, interval])
}

function CombinedBell({ userId, openMenu, toggleMenu, alertsActive = true }) {
  const open = openMenu === 'notifications'
  const [view, setView] = useState('ALL')
  const [selected, setSelected] = useState(null)
  const [markingAll, setMarkingAll] = useState(false)
  const [actionFailed, setActionFailed] = useState(false)
  const triggerRef = useRef(null)
  const panelRef = useRef(null)

  // Three independent loads: a slow or failed one never holds up the others.
  const unread = useResource(`header-notifications:unread:${userId}`, (signal) =>
    wf2NotificationsApi.unreadNotificationCount({ signal }),
  )
  const workflow = useResource(
    open ? `header-notifications:workflow:${userId}` : null,
    (signal) =>
      wf2NotificationsApi.listNotifications(
        { page: 1, pageSize: 5, readStatus: 'ALL' },
        { signal },
      ),
    { preserveDataOnError: true },
  )
  const lastTraining = useRef([])
  const training = useResource(`header-notifications:training:${userId}`, async (signal) => {
    const answer = await loadHubNotifications(
      trainingHubNotificationsApi,
      signal,
      lastTraining.current,
    )
    lastTraining.current = answer.items
    return answer
  })

  const hub = training.data
  const hubItems = hub?.items ?? []
  const hubOff = hub?.status === 'off'
  const workflowUnread = unread.status === 'error' ? null : (unread.data ?? null)
  const unreadCount = combinedUnread(workflowUnread, hub)
  const workflowItems = workflow.data?.items ?? []

  const { reload: reloadUnread } = unread
  const { reload: reloadWorkflow } = workflow
  const { reload: reloadTraining } = training
  const refreshWorkflow = useCallback(() => {
    reloadUnread()
    reloadWorkflow()
  }, [reloadUnread, reloadWorkflow])
  usePolling(
    true,
    unread.status !== 'ready' || unread.refreshing,
    refreshWorkflow,
    WORKFLOW_POLL_MS,
  )
  usePolling(
    !hubOff,
    training.status !== 'ready' || training.refreshing,
    reloadTraining,
    TRAINING_POLL_MS,
  )

  useEffect(() => {
    window.addEventListener(WF2_NOTIFICATIONS_UPDATED_EVENT, refreshWorkflow)
    return () => window.removeEventListener(WF2_NOTIFICATIONS_UPDATED_EVENT, refreshWorkflow)
  }, [refreshWorkflow])

  // Once the messages are in, so it never competes with the page the person opened.
  const hubReady = hub?.status === 'ready'
  useEffect(() => {
    if (hubReady && userId) loadMenuFacts(userId)
  }, [hubReady, userId])

  const panelPosition = usePanelPosition(open, triggerRef, panelRef)

  const close = () => toggleMenu(null)
  const markTraining = async (id) => {
    await trainingHubNotificationsApi.markRead(id)
    const items = withRead(lastTraining.current, id)
    lastTraining.current = items
    training.replace({ status: 'ready', items })
  }
  const openWorkflow = (notification) => {
    setSelected(notification)
    if (notification.readAt) return
    // A message that could not be marked simply stays unread.
    wf2NotificationsApi.markNotificationRead(notification.notificationId).then(announce, () => {})
  }
  const openTraining = (item) => {
    if (!item.read) markTraining(item.id).catch(() => {})
    close()
  }
  const markAll = async () => {
    setMarkingAll(true)
    setActionFailed(false)
    const jobs = []
    if (workflowUnread !== 0) {
      jobs.push(wf2NotificationsApi.markAllNotificationsRead().then(announce))
    }
    if (hubUnread(hubItems) > 0) jobs.push(markTraining())
    const results = await Promise.allSettled(jobs)
    setActionFailed(results.some((result) => result.status === 'rejected'))
    setMarkingAll(false)
  }

  const shown = hubOff ? 'WORKFLOW' : view
  const rows = mergeNotifications(workflowItems, hubItems, shown)
  const showsWorkflow = shown !== 'TRAINING'
  const showsTraining = shown !== 'WORKFLOW'
  const workflowFailed = workflow.status === 'error' || unread.status === 'error'
  const loading =
    (showsWorkflow && workflow.status === 'loading') ||
    (showsTraining && training.status === 'loading')
  const failed = (showsWorkflow && workflowFailed) || (showsTraining && hub?.status === 'failed')

  return (
    <div
      className={`dropdown relative zrv-wf2-notification${open ? ' is-open' : ''}`}
      data-orvexa-dropdown
    >
      <div
        className={`zrv-wf2-notification-capsule${unreadCount > 0 ? ' has-unread' : ''}${open ? ' is-active' : ''}${alertsActive ? '' : ' is-muted'}`}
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
            setSelected(null)
            setActionFailed(false)
            toggleMenu(open ? null : 'notifications')
          }}
          onKeyDown={(event) => {
            if (!open || !(event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey)))
              return
            const first = focusableIn(panelRef.current)[0]
            if (!first) return
            event.preventDefault()
            first.focus()
          }}
        >
          <OrvexaIcon name="bell" className="size-[18px]" />
          {unreadCount > 0 && (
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
              className="zrv-wf2-notification-panel zrv-header-notification is-open"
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
                const items = focusableIn(panelRef.current)
                const edge = event.shiftKey ? items[0] : items.at(-1)
                if (!edge || document.activeElement !== edge) return
                event.preventDefault()
                triggerRef.current?.focus()
              }}
            >
              <div className="zrv-wf2-notification-panel-head">
                <div className="zrv-wf2-notification-panel-heading">
                  <div className="zrv-wf2-notification-panel-title">
                    <h2>Notifications</h2>
                  </div>
                </div>
                <div className="zrv-wf2-notification-panel-head-actions">
                  {(unreadCount > 0 || markingAll) && (
                    <button
                      type="button"
                      className="zrv-wf2-notification-mark-all"
                      disabled={markingAll}
                      onClick={markAll}
                    >
                      {markingAll ? 'Marking…' : 'Mark all as read'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="zrv-wf2-notification-close"
                    aria-label="Close notifications"
                    onClick={() => {
                      close()
                      triggerRef.current?.focus()
                    }}
                  >
                    <OrvexaIcon name="x" className="size-4" />
                  </button>
                </div>
              </div>

              {selected ? (
                <div className="zrv-wf2-notification-panel-content">
                  <WorkflowPreview
                    notification={selected}
                    onBack={() => setSelected(null)}
                    onNavigate={close}
                  />
                </div>
              ) : (
                <>
                  {!hubOff && (
                    <div
                      className="zrv-wf2-notification-read-filters zrv-header-notification-views"
                      role="group"
                      aria-label="Show notifications from"
                    >
                      {VIEWS.map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={view === value ? 'is-selected' : ''}
                          aria-pressed={view === value}
                          onClick={() => setView(value)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                  {actionFailed && (
                    <Note retry={markAll}>Some notifications could not be marked as read.</Note>
                  )}
                  {showsWorkflow && workflowFailed && (
                    <Note retry={refreshWorkflow}>Workflow notifications could not be loaded.</Note>
                  )}
                  {showsTraining && hub?.status === 'failed' && (
                    <Note retry={reloadTraining}>
                      Training Hub notifications could not be loaded.
                    </Note>
                  )}
                  <div className="zrv-wf2-notification-panel-content">
                    {rows.length > 0 && (
                      <Rows
                        rows={rows}
                        onOpenWorkflow={openWorkflow}
                        onOpenTraining={openTraining}
                      />
                    )}
                    {loading && (
                      <p className="zrv-header-notification-note" role="status">
                        {rows.length ? 'Loading more notifications…' : 'Loading notifications…'}
                      </p>
                    )}
                    {!rows.length && !loading && !failed && (
                      <div className="zrv-wf2-notification-empty">
                        <span>
                          <OrvexaIcon name="bell" className="size-5" />
                        </span>
                        <h3>No notifications yet</h3>
                        <p>Updates about your requests and training will appear here.</p>
                      </div>
                    )}
                  </div>
                </>
              )}
              {(selected || showsWorkflow) && (
                <div className="zrv-wf2-notification-panel-footer">
                  <Link to={PATHS.notifications} onClick={close}>
                    {hubOff ? 'View all notifications' : 'View all workflow notifications'}
                    <OrvexaIcon name="chevron-right" className="size-4" />
                  </Link>
                </div>
              )}
            </section>
          </div>,
          document.body,
        )}
    </div>
  )
}

/**
 * Asks the hub once who the person is, so the menu lists only the Training Hub pages that suit them
 * before they open one. The answer is the one its pages share. A failure changes nothing: the menu
 * then waits for the first page.
 */
async function loadMenuFacts(userId) {
  try {
    const [{ loadMe }, { setSharedLoadOwner }, { trainingHubFacts }] = await Promise.all([
      import('@/features/training-hub/trainingHubMe.js'),
      import('@/features/training-hub/sharedLoad.js'),
      import('@/features/training-hub/trainingHubFacts.js'),
    ])
    setSharedLoadOwner(userId)
    publishNavigationFacts(userId, trainingHubFacts(await loadMe()))
  } catch {
    // The entries stay listed; opening one still checks access.
  }
}

// Tells every bell and the Notifications page that the read state changed.
const announce = () => {
  window.dispatchEvent(new Event(WF2_NOTIFICATIONS_UPDATED_EVENT))
}

const focusableIn = (element) =>
  element ? [...element.querySelectorAll('button:not(:disabled), a[href]')] : []

/** Keeps the panel under the bell while the page scrolls or its content changes size. */
function usePanelPosition(open, triggerRef, panelRef) {
  const [position, setPosition] = useState(null)
  useLayoutEffect(() => {
    if (!open) return undefined
    const place = () => {
      const trigger = triggerRef.current
      const panel = panelRef.current
      if (!trigger || !panel) return
      const next = positionNotificationPanel(
        trigger.getBoundingClientRect(),
        panel.offsetWidth,
        panel.scrollHeight + 2,
        document.documentElement.clientWidth,
        window.innerHeight,
      )
      setPosition((current) =>
        current?.left === next.left &&
        current?.top === next.top &&
        current?.maxHeight === next.maxHeight
          ? current
          : next,
      )
    }
    place()
    // At most one layout read per frame, with passive listeners so scrolling is never held up.
    let frame = 0
    const schedule = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        place()
      })
    }
    const onScroll = { capture: true, passive: true }
    window.addEventListener('resize', schedule, { passive: true })
    window.addEventListener('scroll', schedule, onScroll)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    if (panelRef.current) observer?.observe(panelRef.current)
    // The rows live in a scrolling box: watch them too, or a longer list would not grow the panel.
    const changes = typeof MutationObserver === 'undefined' ? null : new MutationObserver(schedule)
    if (panelRef.current) changes?.observe(panelRef.current, { childList: true, subtree: true })
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule, { passive: true })
      window.removeEventListener('scroll', schedule, onScroll)
      observer?.disconnect()
      changes?.disconnect()
    }
  }, [open, triggerRef, panelRef])
  return position
}

function Note({ children, retry }) {
  return (
    <p className="zrv-header-notification-note" role="alert">
      {children}
      <button type="button" onClick={retry}>
        Try again
      </button>
    </p>
  )
}

function Rows({ rows, onOpenWorkflow, onOpenTraining }) {
  return (
    <div className="zrv-wf2-notification-rows">
      {groupNotificationsByDay(rows).map(([day, items]) => (
        <Fragment key={day}>
          <h3 className="zrv-wf2-notification-date">{day}</h3>
          <ul className="zrv-wf2-notification-list">
            {items.map((row) =>
              row.source === 'TRAINING' ? (
                <TrainingRow key={row.key} row={row} onOpen={onOpenTraining} />
              ) : (
                <WorkflowRow key={row.key} notification={row.item} onOpen={onOpenWorkflow} />
              ),
            )}
          </ul>
        </Fragment>
      ))}
    </div>
  )
}

function WorkflowRow({ notification, onOpen }) {
  const event = notificationEvent(notification.eventCode)
  const unread = !notification.readAt
  const priority = unread && isPriorityNotification(notification)
  return (
    <li
      className={`zrv-wf2-notification-item is-compact${unread ? ' is-unread' : ''}${priority ? ' is-priority' : ''}`}
    >
      <button
        type="button"
        className="zrv-wf2-notification-open"
        aria-label={notificationDetailsLabel(notification)}
        onClick={() => onOpen(notification)}
      >
        <RowContent
          icon={event.icon}
          title={event.title}
          tag={priority ? 'Priority' : unread ? 'Unread' : null}
          priority={priority}
          text={event.description(notification)}
          source={notificationSummary(notification)}
          at={notification.createdAt}
        />
      </button>
    </li>
  )
}

function TrainingRow({ row, onOpen }) {
  return (
    <li
      className={`zrv-wf2-notification-item is-compact is-training${row.unread ? ' is-unread' : ''}`}
    >
      <Link className="zrv-wf2-notification-open" to={row.path} onClick={() => onOpen(row.item)}>
        <RowContent
          icon="graduation-cap"
          title="Training update"
          tag={row.unread ? 'Unread' : null}
          text={row.item.text}
          source="Training Hub"
          at={row.createdAt}
        />
      </Link>
    </li>
  )
}

function RowContent({ icon, title, tag, priority = false, text, source, at }) {
  return (
    <>
      <span className="zrv-wf2-notification-icon">
        <OrvexaIcon name={icon} className="size-[18px]" />
      </span>
      <span className="zrv-wf2-notification-copy">
        <span className="zrv-wf2-notification-title-row">
          <span className="zrv-wf2-notification-title">{title}</span>
          {tag && (
            <span className={`zrv-wf2-notification-type${priority ? ' is-priority' : ''}`}>
              {tag}
            </span>
          )}
        </span>
        <span className="zrv-wf2-notification-description">{text}</span>
        <span className="zrv-wf2-notification-compact-meta">
          <span className="zrv-wf2-notification-reference" title={source}>
            {source}
          </span>
          <time dateTime={at ?? undefined}>{formatInstant(at)}</time>
        </span>
      </span>
    </>
  )
}

function WorkflowPreview({ notification, onBack, onNavigate }) {
  const event = notificationEvent(notification.eventCode)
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
      </div>
      <h3>{event.title}</h3>
      <p className="zrv-wf2-notification-detail-description">{event.description(notification)}</p>
      <p className="zrv-wf2-notification-preview-reference">{notificationSummary(notification)}</p>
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
