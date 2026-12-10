// The four notification endpoints the header bell needs. The full V2 service spreads these in;
// the bell imports this module directly so the entry bundle does not carry the whole service
// (about 100 endpoints) and every response validator in wf2Contract.js.
// Relative imports keep this module loadable by the Node-native tests.
import { apiClient } from '../../services/api/apiClient.js'
import {
  check,
  count,
  isObject,
  readNotification,
  readNotificationRead,
  readPage,
} from './wf2Contract.js'
import { query, segment } from './wf2Request.js'

const BASE = '/workflow-v2'

export function createWf2NotificationsApi({ client }) {
  return {
    async listNotifications({ page, pageSize, readStatus, category } = {}, { signal } = {}) {
      const result = await client.get(`${BASE}/notifications`, {
        params: query({ page, pageSize, readStatus, category }),
        signal,
      })
      return readPage(result, readNotification)
    },
    async unreadNotificationCount({ signal } = {}) {
      const { data } = await client.get(`${BASE}/notifications/unread-count`, { signal })
      check(isObject(data))
      return count(data.unreadCount)
    },
    async markNotificationRead(notificationId) {
      const { data } = await client.post(
        `${BASE}/notifications/${segment(notificationId, 'notification')}/read`,
        {},
      )
      return readNotificationRead(data)
    },
    async markAllNotificationsRead() {
      const { data } = await client.post(`${BASE}/notifications/read-all`, {})
      check(isObject(data))
      return count(data.updatedCount)
    },
  }
}

export const wf2NotificationsApi = createWf2NotificationsApi({ client: apiClient })
