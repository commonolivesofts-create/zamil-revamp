// The Expense Hub API (/api/v1/expense-hub on the main server) through the shared apiClient: the
// Zamil session, CSRF token, timeouts and error handling are the app's own. Each area has its
// own service file in services/, built with createEhApi(). Every call resolves to `data`.
import { apiClient } from '../../services/api/apiClient.js'

export const EH_BASE = '/expense-hub'

/** A positive whole-number id, or a TypeError before any request is sent. */
export const ehId = (value) => {
  const n = Number(value)
  if (!Number.isSafeInteger(n) || n <= 0) throw new TypeError('Invalid Expense Hub id')
  return n
}

/** Drops empty values so the server's strict query validation sees only real filters. */
const query = (values = {}) =>
  Object.fromEntries(
    Object.entries(values).filter(([, v]) => v !== undefined && v !== null && v !== ''),
  )

export function createEhApi(client = apiClient) {
  const data = (response) => response.data
  return Object.freeze({
    get: (path, params, signal) =>
      client.get(`${EH_BASE}${path}`, { params: query(params), signal }).then(data),
    /** Rows of a list endpoint ({ items: [...] }). */
    items: (path, params, signal) =>
      client
        .get(`${EH_BASE}${path}`, { params: query(params), signal })
        .then((response) => response.data?.items ?? []),
    blob: (path, signal) =>
      client.get(`${EH_BASE}${path}`, { responseType: 'blob', signal }).then(data),
    post: (path, body = {}, options) => client.post(`${EH_BASE}${path}`, body, options).then(data),
    put: (path, body = {}) => client.put(`${EH_BASE}${path}`, body).then(data),
    patch: (path, body = {}) => client.patch(`${EH_BASE}${path}`, body).then(data),
    del: (path) => client.delete(`${EH_BASE}${path}`).then(data),
  })
}

export const ehApi = createEhApi()
