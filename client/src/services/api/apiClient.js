// Relative imports keep this module loadable by the Node-native tests.
import { apiConfig } from '../../config/apiConfig.js'
import {
  emitApiActivity,
  emitApiUnavailable,
  emitApiUnauthorized,
  clearGlobalApiUnavailable,
} from './apiEvents.js'
import { csrfStore as defaultCsrfStore } from './csrfStore.js'
import { toast } from '../../components/feedback/toastStore.js'

export const CSRF_HEADER = 'X-CSRF-Token'
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const CSRF_MODES = new Set(['session', 'challenge', 'none'])
const ERROR_CODE_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/
const MAX_MESSAGE_LENGTH = 500
const MAX_DETAILS = 50
// Form pages often load several independent reads on entry. Give short server
// restarts and transient gateway failures time to recover before showing the
// connection screen, while keeping retries bounded and cancellable.
// An API restart reconnecting its Oracle pools takes several seconds, so reads back off for
// about 15 s in total before a page shows the connection error.
const READ_RETRY_DELAYS_MS = [250, 500, 1000, 1500, 2500, 4000, 5000]

function isRetryableReadError(error) {
  return (
    error?.code === 'NETWORK_ERROR' ||
    error?.code === 'INVALID_RESPONSE' ||
    [500, 502, 503, 504].includes(error?.status)
  )
}

function waitForRetry(delay, signal) {
  if (signal?.aborted)
    return Promise.reject(new ApiError('The API request was cancelled.', { code: 'ABORTED' }))
  return new Promise((resolve, reject) => {
    const finish = () => {
      signal?.removeEventListener('abort', cancel)
      resolve()
    }
    const timer = setTimeout(finish, delay)
    const cancel = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
      reject(new ApiError('The API request was cancelled.', { code: 'ABORTED' }))
    }
    signal?.addEventListener('abort', cancel, { once: true })
  })
}

// `message` is only taken from the backend's error envelope, whose messages are
// documented as safe to display; anything else gets a generic message.
export class ApiError extends Error {
  constructor(
    message,
    {
      code = 'API_ERROR',
      status = null,
      details = [],
      requestId = null,
      retryAfterSeconds = null,
    } = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = details
    this.requestId = requestId
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export function isGlobalDataLoadFailure(error) {
  // Only transport/server failures are connection problems. A plain Error thrown by a caller
  // (for example a coding mistake in a loader) must not be reported as "unable to connect".
  return (
    error?.code === 'NETWORK_ERROR' ||
    error?.code === 'TIMEOUT' ||
    error?.code === 'INVALID_RESPONSE' ||
    error?.status >= 500
  )
}

// True when a state-changing request may or may not have been applied: the
// response was lost (network, timeout), unreadable, or an internal error. UIs
// must then neither claim success nor treat the change as rejected.
export function isOutcomeUnknown(error) {
  return (
    ['NETWORK_ERROR', 'TIMEOUT', 'INVALID_RESPONSE'].includes(error?.code) || error?.status === 500
  )
}

function containsControlCharacters(value) {
  for (const character of value) {
    const point = character.codePointAt(0)
    if (point < 32 || point === 127) return true
  }
  return false
}

function assertBaseUrl(baseUrl) {
  if (!baseUrl || typeof baseUrl !== 'string') {
    throw new ApiError('The application API is not configured.', { code: 'NOT_CONFIGURED' })
  }
  if (containsControlCharacters(baseUrl) || baseUrl.includes('\\')) {
    throw new ApiError('The API base URL is invalid.', { code: 'INVALID_CONFIG' })
  }
  if (baseUrl.startsWith('/') && !baseUrl.startsWith('//')) {
    if (baseUrl.includes('?') || baseUrl.includes('#')) {
      throw new ApiError('The API base URL is invalid.', { code: 'INVALID_CONFIG' })
    }
    return false // Same-origin relative URL.
  }
  try {
    const url = new URL(baseUrl)
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw new Error('Unsupported API URL')
    }
    return true // Explicit API origin.
  } catch {
    throw new ApiError('The API base URL is invalid.', { code: 'INVALID_CONFIG' })
  }
}

function assertResourcePath(path) {
  if (
    typeof path !== 'string' ||
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('\\') ||
    path.includes('?') ||
    path.includes('#') ||
    containsControlCharacters(path)
  ) {
    throw new ApiError('API requests require a local path beginning with /.', {
      code: 'INVALID_PATH',
    })
  }
  try {
    for (const segment of path.split('/')) {
      const decoded = decodeURIComponent(segment)
      if (decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\')) {
        throw new Error('Unsafe path segment')
      }
    }
  } catch {
    throw new ApiError('The API request path is invalid.', { code: 'INVALID_PATH' })
  }
}

function buildUrl(baseUrl, path, params) {
  const absoluteBase = assertBaseUrl(baseUrl)
  assertResourcePath(path)
  const base = baseUrl === '/' ? '' : baseUrl.replace(/\/+$/, '')
  const url = new URL(`${base}${path}`, 'https://frontend.invalid')
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value == null) continue
      const items = Array.isArray(value) ? value : [value]
      for (const item of items) {
        if (item == null) continue
        if (typeof item === 'object' && !(item instanceof Date)) {
          throw new ApiError('Query parameters must be primitive values or dates.', {
            code: 'INVALID_PARAMS',
          })
        }
        url.searchParams.append(key, item instanceof Date ? item.toISOString() : String(item))
      }
    }
  }
  return absoluteBase ? url.href : `${url.pathname}${url.search}`
}

function prepareBody(body, headers) {
  if (body === undefined) return undefined
  if (typeof FormData !== 'undefined' && body instanceof FormData) return body
  if (typeof Blob !== 'undefined' && body instanceof Blob) return body
  headers.set('Content-Type', 'application/json')
  try {
    return JSON.stringify(body)
  } catch {
    throw new ApiError('The API request body is invalid.', { code: 'INVALID_BODY' })
  }
}

function headerRequestId(response) {
  const value = response.headers?.get?.('X-Request-Id')
  return typeof value === 'string' && REQUEST_ID_PATTERN.test(value) ? value : null
}

function readRequestId(response, body) {
  const value = body?.meta?.requestId
  return typeof value === 'string' && REQUEST_ID_PATTERN.test(value)
    ? value
    : headerRequestId(response)
}

function invalidResponse(response, requestId = headerRequestId(response)) {
  return new ApiError('The server returned an invalid response.', {
    code: 'INVALID_RESPONSE',
    status: response.status,
    requestId,
  })
}

async function readJson(response) {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

const isCount = (value) => Number.isInteger(value) && value >= 0

function readPagination(response, body, requestId) {
  if (!('pagination' in body)) return null
  const p = body.pagination
  if (
    !p ||
    typeof p !== 'object' ||
    ![p.page, p.limit, p.total, p.totalPages].every(isCount) ||
    typeof p.hasNextPage !== 'boolean' ||
    typeof p.hasPreviousPage !== 'boolean'
  ) {
    throw invalidResponse(response, requestId)
  }
  return Object.freeze({
    page: p.page,
    limit: p.limit,
    total: p.total,
    totalPages: p.totalPages,
    hasNextPage: p.hasNextPage,
    hasPreviousPage: p.hasPreviousPage,
  })
}

// Successful responses resolve to { status, data, pagination, requestId }.
// JSON must be the backend's { success: true, data, meta } envelope.
async function parseSuccess(response, responseType) {
  const result = (data, pagination = null, requestId = headerRequestId(response)) =>
    Object.freeze({ status: response.status, data, pagination, requestId })
  if (responseType === 'void' || response.status === 204 || response.status === 205)
    return result(null)
  if (responseType === 'blob') return result(await response.blob())
  if (responseType === 'text') return result(await response.text())
  const body = await readJson(response)
  if (!body || typeof body !== 'object' || body.success !== true || !('data' in body)) {
    throw invalidResponse(response)
  }
  const requestId = readRequestId(response, body)
  return result(body.data, readPagination(response, body, requestId), requestId)
}

// Accepts the standard `[{ field, message }]` list, and the `{ fields: { name: message } }`
// object some modules (Training Hub) send, normalised to the same list.
function readDetails(details) {
  const fields = details?.fields
  if (!Array.isArray(details) && fields && typeof fields === 'object' && !Array.isArray(fields)) {
    details = Object.entries(fields).map(([field, message]) => ({ field, message }))
  }
  if (!Array.isArray(details)) return []
  return details
    .filter((item) => item && typeof item.field === 'string' && typeof item.message === 'string')
    .slice(0, MAX_DETAILS)
    .map(({ field, message }) => Object.freeze({ field, message }))
}

function readRetryAfter(response) {
  const seconds = Number.parseInt(response.headers?.get?.('Retry-After') ?? '', 10)
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null
}

function fallbackError(status) {
  if (status === 401) return ['UNAUTHENTICATED', 'Your session has expired. Please sign in again.']
  if (status === 403) return ['FORBIDDEN', 'You do not have permission for this action.']
  if (status === 429) return ['RATE_LIMITED', 'Too many attempts. Please wait and try again.']
  // A 502/504 without the backend's envelope comes from the proxy or gateway:
  // the backend itself was not reached (stopped, restarting or unreachable).
  if (status === 502 || status === 504)
    return ['HTTP_ERROR', 'The application server could not be reached. Try again in a moment.']
  return [
    'HTTP_ERROR',
    status >= 500
      ? 'The service is temporarily unavailable.'
      : 'The request could not be completed.',
  ]
}

// Errors keep the backend's stable code, safe message, validation details and
// request ID. Non-envelope bodies (for example a proxy error page) are ignored.
async function parseError(response) {
  const body = await readJson(response)
  const error =
    body?.success === false && body.error && typeof body.error === 'object' ? body.error : null
  const [fallbackCode, fallbackMessage] = fallbackError(response.status)
  const code =
    typeof error?.code === 'string' && ERROR_CODE_PATTERN.test(error.code)
      ? error.code
      : fallbackCode
  const message =
    typeof error?.message === 'string' &&
    error.message.trim() &&
    error.message.length <= MAX_MESSAGE_LENGTH &&
    !containsControlCharacters(error.message)
      ? error.message
      : fallbackMessage
  return new ApiError(message, {
    code,
    status: response.status,
    details: readDetails(error?.details),
    requestId: readRequestId(response, body),
    retryAfterSeconds: readRetryAfter(response),
  })
}

// This factory also supports isolated transport tests without any React provider.
// `notifyUnauthorized: false` marks requests whose 401 does not describe the
// current session (public login/MFA endpoints, session restoration); only other
// 401 responses invalidate the signed-in session through `onUnauthorized`.
// `csrf` selects the memory-held token for unsafe methods: the authenticated
// session token (default), the MFA challenge token, or none (login).
export function createApiClient({
  baseUrl,
  timeoutMs = 15000,
  onUnauthorized = () => {},
  onUnavailable = () => {},
  onWriteFailure = () => {},
  fetchImpl = fetch,
  csrfStore = null,
}) {
  async function requestOnce(
    path,
    {
      method = 'GET',
      params,
      body,
      headers: additionalHeaders,
      signal,
      responseType = 'json',
      timeout = timeoutMs,
      csrf = 'session',
      notifyUnauthorized = true,
    } = {},
  ) {
    const url = buildUrl(baseUrl, path, params)
    const verb = String(method).toUpperCase()
    if (!['json', 'text', 'blob', 'void'].includes(responseType)) {
      throw new ApiError('Unsupported API response type.', { code: 'INVALID_RESPONSE_TYPE' })
    }
    if (!CSRF_MODES.has(csrf)) {
      throw new ApiError('Unsupported CSRF mode.', { code: 'INVALID_CSRF_MODE' })
    }
    if (!Number.isFinite(timeout) || timeout <= 0) {
      throw new ApiError('The API timeout is invalid.', { code: 'INVALID_TIMEOUT' })
    }
    if (signal?.aborted) {
      throw new ApiError('The API request was cancelled.', { code: 'ABORTED' })
    }

    const requestHeaders = new Headers(additionalHeaders)
    if (!requestHeaders.has('Accept')) requestHeaders.set('Accept', 'application/json')
    // The client alone sets the CSRF header, from memory and only for unsafe methods.
    requestHeaders.delete(CSRF_HEADER)
    if (!SAFE_METHODS.has(verb) && csrf !== 'none') {
      const token =
        csrf === 'challenge' ? csrfStore?.getChallengeToken() : csrfStore?.getSessionToken()
      if (token) requestHeaders.set(CSRF_HEADER, token)
    }
    const payload = prepareBody(body, requestHeaders)
    const controller = new AbortController()
    let abortCause = null
    const cancel = () => {
      abortCause = 'caller'
      controller.abort()
    }
    signal?.addEventListener('abort', cancel, { once: true })
    const timer = setTimeout(() => {
      if (!controller.signal.aborted) {
        abortCause = 'timeout'
        controller.abort()
      }
    }, timeout)

    try {
      const response = await fetchImpl(url, {
        method: verb,
        headers: requestHeaders,
        body: payload,
        signal: controller.signal,
        credentials: 'include',
        cache: 'no-store',
        redirect: 'error',
      })
      if (!response.ok) {
        const error = await parseError(response)
        // CSRF rejections are never replayed automatically; callers decide.
        if (response.status === 401 && notifyUnauthorized) onUnauthorized()
        throw error
      }
      const result = await parseSuccess(response, responseType)
      if (notifyUnauthorized) emitApiActivity()
      clearGlobalApiUnavailable()
      return result
    } catch (error) {
      if (error instanceof ApiError) throw error
      if (controller.signal.aborted) {
        throw new ApiError(
          abortCause === 'timeout' ? 'The request timed out.' : 'The request was cancelled.',
          { code: abortCause === 'timeout' ? 'TIMEOUT' : 'ABORTED' },
        )
      }
      throw new ApiError('Unable to connect to the server.', { code: 'NETWORK_ERROR' })
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
    }
  }

  async function request(path, options = {}) {
    const method = String(options.method ?? 'GET').toUpperCase()
    // GET is safe to repeat. Explicitly marked read-only POSTs (for example
    // workflow preview and simulation) may also retry; mutations remain single-attempt.
    try {
      const retryableRead =
        method === 'GET' ? options.retryRead !== false : options.retryRead === true
      if (!retryableRead) return await requestOnce(path, options)
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await requestOnce(path, options)
        } catch (error) {
          const delay = READ_RETRY_DELAYS_MS[attempt]
          if (delay === undefined || !isRetryableReadError(error) || options.signal?.aborted)
            throw error
          await waitForRetry(delay, options.signal)
        }
      }
    } catch (error) {
      const retryableRead =
        method === 'GET' ? options.retryRead !== false : options.retryRead === true
      if (retryableRead && isGlobalDataLoadFailure(error)) {
        // Retrying is exposed only as an explicit user action. Never repeat a
        // failed write automatically; the user may choose to submit it again.
        const retry = () => request(path, { ...options, signal: undefined })
        onUnavailable(error, retry)
      }
      // A save that did not reach the server (or got no reliable answer) is reported once,
      // globally; it is never repeated automatically.
      if (
        !retryableRead &&
        method !== 'GET' &&
        error?.code !== 'ABORTED' &&
        isGlobalDataLoadFailure(error)
      ) {
        onWriteFailure(error)
      }
      throw error
    }
  }

  return Object.freeze({
    request,
    get: (path, options) => request(path, { ...options, method: 'GET' }),
    post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
    put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
    patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
    delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
  })
}

// Global toast for a save that did not get through: the server was unreachable (stopped,
// restarting), timed out or failed. The page keeps what the user entered, so they can try again.
export function describeWriteFailure(error) {
  if (error?.code === 'TIMEOUT') {
    return {
      title: 'The server is taking too long',
      message: 'We could not confirm the change. Check whether it was applied before trying again.',
    }
  }
  if (error?.code === 'NETWORK_ERROR' || error?.status === 502 || error?.status === 504) {
    return {
      title: 'Server not reachable',
      message:
        'The application server could not be reached, so the change was not confirmed. Check the current state before trying again.',
    }
  }
  return {
    title: 'The server could not save this',
    message: 'Something went wrong on the server. Check the current state before trying again.',
  }
}

function reportWriteFailure(error) {
  const { title, message } = describeWriteFailure(error)
  toast.error(message, { title, key: `api-write:${error?.code ?? ''}:${error?.status ?? ''}` })
}

// The single application API client.
export const apiClient = createApiClient({
  baseUrl: apiConfig.baseUrl,
  timeoutMs: apiConfig.timeoutMs,
  onUnauthorized: emitApiUnauthorized,
  onUnavailable: emitApiUnavailable,
  onWriteFailure: reportWriteFailure,
  csrfStore: defaultCsrfStore,
})
