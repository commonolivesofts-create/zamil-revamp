import { ApiError } from '../../services/api/apiClient.js'

/**
 * A request shared by several pages, cached for `maxAgeMs`. The shared request is never tied to
 * one caller's AbortSignal: a page that unmounts (or the StrictMode double mount in development)
 * must not cancel the load the next page is waiting on. Each caller's signal only stops its wait.
 * A failed load is dropped from the cache so the next caller retries.
 */
export function sharedLoader(fetch, maxAgeMs) {
  let cached = null
  const load = (signal, { now = Date.now, fetch: run = fetch } = {}) => {
    if (!cached || now() - cached.at >= maxAgeMs) {
      const entry = { at: now(), promise: run() }
      cached = entry
      entry.promise.catch(() => {
        if (cached === entry) cached = null
      })
    }
    return forCaller(cached.promise, signal)
  }
  const invalidate = () => {
    cached = null
  }
  return { load, invalidate }
}

const aborted = () => new ApiError('The API request was cancelled.', { code: 'ABORTED' })

function forCaller(promise, signal) {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(aborted())
  return new Promise((resolve, reject) => {
    const stop = () => reject(aborted())
    signal.addEventListener('abort', stop, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', stop)
        resolve(value)
      },
      (error) => {
        signal.removeEventListener('abort', stop)
        reject(error)
      },
    )
  })
}
