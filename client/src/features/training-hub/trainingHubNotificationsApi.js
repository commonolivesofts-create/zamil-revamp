// The two notification calls the header bell needs. The full Training Hub service spreads these
// in; the bell imports this file directly so the always-loaded header does not carry the service.
// Relative imports keep it loadable by the Node-native tests.
import { apiClient } from '../../services/api/apiClient.js'

const BASE = '/training-hub/notifications'

export function createTrainingHubNotificationsApi(client = apiClient) {
  return {
    /** The person's latest messages, newest first: { id, text, link, createdAt, read }. */
    notifications: (signal) => client.get(BASE, { signal }).then((r) => r.data),
    /** Marks one message as read, or all of them without an id. */
    async markRead(notificationId) {
      if (notificationId === undefined || notificationId === null) {
        return client.post(`${BASE}/read`, {}).then((r) => r.data)
      }
      const id = Number(notificationId)
      if (!Number.isSafeInteger(id) || id <= 0) throw new TypeError('Invalid Training Hub id')
      return client.post(`${BASE}/read`, { id }).then((r) => r.data)
    },
  }
}

export const trainingHubNotificationsApi = createTrainingHubNotificationsApi()
