const EVENTS = Object.freeze({
  TASK_ASSIGNED: {
    title: 'Approval needed',
    icon: 'clipboard-check',
    description: (notification) => `Waiting at ${notification.levelName ?? 'your approval level'}.`,
    action: 'Review request',
  },
  APPROVED: {
    title: 'Request approved',
    icon: 'circle-check',
    description: () => 'The workflow request was approved.',
    action: 'View workflow',
  },
  REJECTED: {
    title: 'Request rejected',
    icon: 'circle-x',
    description: () => 'The workflow request was rejected.',
    action: 'View workflow',
  },
  RETURNED: {
    title: 'Returned for correction',
    icon: 'rotate-ccw',
    description: () => 'The workflow request was returned for correction.',
    action: 'View workflow',
  },
  INFO_REQUESTED: {
    title: 'A question for you',
    icon: 'message-circle-question',
    description: () => 'An approver needs information from you before deciding.',
    action: 'Answer',
  },
  INFO_ANSWERED: {
    title: 'Your question was answered',
    icon: 'message-circle-question',
    description: () => 'You can read the answer and decide.',
    action: 'Review request',
  },
  CANCELLED: {
    title: 'Request cancelled',
    icon: 'ban',
    description: () => 'The workflow request was cancelled.',
    action: 'View workflow',
  },
  // Orientation Training: a department head has activities on an approved schedule.
  ACTIVITY_ASSIGNED: {
    title: 'Orientation activities assigned',
    icon: 'clipboard-check',
    description: (notification) =>
      `Mark your orientation activities for ${notification.reference ?? 'a new hire'} as completed or not completed.`,
    action: 'Open my activities',
  },
  // Orientation Training: every activity of the schedule has an outcome.
  ACTIVITIES_DONE: {
    title: 'Orientation activities finished',
    icon: 'circle-check',
    description: () => 'Department heads recorded an outcome for every orientation activity.',
    action: 'View training',
  },
})

// A head's activity notification opens their activity list; everything else (including
// ACTIVITIES_DONE) opens the orientation's workflow request, which links to the record.
const ORIENTATION_ACTIVITIES_PATH = '/hr/recruitment/orientation/activities'
export function notificationPath(notification, requestPath) {
  if (notification?.eventCode === 'ACTIVITY_ASSIGNED') return ORIENTATION_ACTIVITIES_PATH
  return requestPath(notification.instanceId)
}

export function notificationEvent(eventCode) {
  return (
    EVENTS[eventCode] ?? {
      title: 'Workflow update',
      icon: 'bell',
      description: () => 'A workflow request was updated.',
      action: 'View workflow',
    }
  )
}

export function notificationSummary(notification = {}) {
  return (
    [notification.formName, notification.reference].filter(Boolean).join(' · ') ||
    'Workflow request'
  )
}

export function notificationDetailsLabel(notification = {}) {
  const event = notificationEvent(notification.eventCode)
  const status = notification.readAt ? 'Read' : 'Unread'
  return `${event.title}: ${notificationSummary(notification)}. ${status}. View details.`
}

export function isPriorityNotification(notification) {
  return notification?.eventCode === 'TASK_ASSIGNED'
}

export function countPriorityUnread(items = []) {
  return items.filter(
    (notification) => !notification.readAt && isPriorityNotification(notification),
  ).length
}

export function buildSmartBriefing(items = [], unreadCount = null) {
  const priorityCount = countPriorityUnread(items)
  if (priorityCount > 0) {
    return {
      priority: true,
      message:
        priorityCount === 1
          ? 'An approval request in your latest updates is waiting for review.'
          : `${priorityCount} approval requests in your latest updates are waiting for review.`,
    }
  }
  if (unreadCount === 0) {
    return {
      priority: false,
      message: 'You’re all caught up. New workflow updates will appear here.',
    }
  }
  if (unreadCount !== null) {
    return {
      priority: false,
      message: `${unreadCount} unread workflow ${unreadCount === 1 ? 'update is' : 'updates are'} ready to review.`,
    }
  }
  return {
    priority: false,
    message: items.length
      ? 'Review your latest workflow activity.'
      : 'Your workflow activity will appear here when there is an update.',
  }
}

export function groupNotificationsByDay(items, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const yesterday = today - 24 * 60 * 60 * 1000
  const groups = new Map()
  for (const notification of items) {
    const date = new Date(notification.createdAt)
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
    const label = day === today ? 'Today' : day === yesterday ? 'Yesterday' : 'Earlier'
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label).push(notification)
  }
  return [...groups.entries()]
}
