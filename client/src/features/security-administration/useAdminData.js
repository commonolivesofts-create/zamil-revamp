import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import usePermissions from '@/features/access/usePermissions.js'
import { createLatestRequest, createSubmissionGuard } from './adminRequests.js'
import { describeFailure } from './adminFeedback.js'
import {
  announceFeedback,
  normalizeSuccessFeedback,
  showsInlineFeedback,
} from '@/components/feedback/actionFeedback.js'
import {
  clearApiUnavailable,
  emitApiUnavailable,
  subscribeApiRetry,
} from '@/services/api/apiEvents.js'
import { isGlobalDataLoadFailure } from '@/services/api/apiClient.js'

// Loads data for `key` (null = nothing to load). A new key or reload() aborts
// the previous request; a late response never replaces a newer one. While the
// same key reloads, the previous data stays visible (`refreshing`); data for a
// different key (another user, role or filter) is never shown unless the caller
// opts in with `keepPreviousData` (reports and dashboards keep their rows while
// a filter, sort, page or refresh loads, with `refreshing` marked true).
// Returns { status: idle | loading | ready | error, data, error, refreshing, reload, replace }.
// `replace(data)` shows data the server has just returned for this key (the answer to a change), so
// it need not be read again; a load still under way is dropped, because it may be older.
export function useResource(
  key,
  load,
  { preserveDataOnError = false, keepPreviousData = false } = {},
) {
  const [request] = useState(createLatestRequest)
  const loadRef = useRef(load)
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState({
    base: null,
    requestKey: null,
    status: 'loading',
    data: null,
    error: null,
  })
  const fetchData = useEffectEvent((signal) => load(signal))
  const requestKey = key === null ? null : `${key}#${version}`

  useEffect(() => {
    loadRef.current = load
  }, [load])

  useEffect(() => {
    if (requestKey === null) return undefined
    const { signal, isCurrent } = request.start()
    Promise.resolve()
      .then(() => fetchData(signal))
      .then(
        (data) => {
          if (isCurrent()) {
            setResult({ base: key, requestKey, status: 'ready', data, error: null })
            clearApiUnavailable(key)
          }
        },
        (error) => {
          if (isCurrent()) {
            setResult((current) => ({
              base: key,
              requestKey,
              status: 'error',
              data: preserveDataOnError && current.base === key ? current.data : null,
              error,
            }))
            if (isGlobalDataLoadFailure(error)) {
              emitApiUnavailable(error, () => loadRef.current(new AbortController().signal), {
                placement: 'resource',
                resourceKey: key,
              })
            }
          }
        },
      )
    return () => request.cancel()
  }, [key, requestKey, request, preserveDataOnError])

  const reload = useCallback(() => setVersion((value) => value + 1), [])

  const replace = useCallback(
    (data) => {
      if (requestKey === null) return
      request.cancel()
      setResult({ base: key, requestKey, status: 'ready', data, error: null })
    },
    [key, requestKey, request],
  )

  useEffect(() => subscribeApiRetry(reload), [reload])

  if (requestKey === null)
    return { status: 'idle', data: null, error: null, refreshing: false, reload, replace, resourceKey: key }
  if (result.requestKey === requestKey)
    return { ...result, refreshing: false, reload, replace, resourceKey: key }
  if (result.base === key && result.status === 'ready')
    return { ...result, refreshing: true, reload, replace, resourceKey: key }
  if (result.base === key && preserveDataOnError && result.data !== null)
    return {
      ...result,
      status: 'ready',
      error: null,
      refreshing: true,
      reload,
      replace,
      resourceKey: key,
    }
  // Opt-in: keep the last rows/cards visible while a different query key loads.
  if (keepPreviousData && result.status === 'ready' && result.data !== null)
    return {
      ...result,
      status: 'ready',
      error: null,
      refreshing: true,
      stale: true,
      reload,
      replace,
      resourceKey: key,
    }
  return { status: 'loading', data: null, error: null, refreshing: false, reload, replace, resourceKey: key }
}

// Runs one state-changing operation at a time and reports its outcome.
// `run(operation, { success, refreshAccess })` resolves to the submission
// outcome; feedback is set for display. The signed-in user's effective
// permissions are refreshed after a refusal because permissions changed, and
// after a confirmed change that may alter the user's own access
// (`refreshAccess`: role activation, role grants, catalogue activation), so
// navigation and buttons follow the backend. An unknown outcome also refreshes
// them, since the change may have been applied.
export function useAdminAction() {
  const { reload: reloadPermissions } = usePermissions()
  const [guard] = useState(createSubmissionGuard)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const run = useCallback(
    async (operation, { success, successTitle, refreshAccess = false } = {}) => {
      if (guard.isPending()) return { status: 'ignored' }
      setPending(true)
      setFeedback(null)
      const outcome = await guard.run(operation)
      setPending(false)
      if (refreshAccess && (outcome.status === 'success' || outcome.status === 'unknown'))
        reloadPermissions()
      if (outcome.status === 'success') {
        const next = normalizeSuccessFeedback(success, outcome.value, successTitle)
        if (next) {
          if (!showsInlineFeedback()) {
            announceFeedback(next)
            next.toasted = true
          }
          setFeedback(next)
        }
      } else if (outcome.status !== 'ignored') {
        const failure = describeFailure(outcome.error)
        if (isGlobalDataLoadFailure(outcome.error)) failure.globalWriteFailure = true
        if (failure.permissionChanged) reloadPermissions()
        if (!showsInlineFeedback()) {
          announceFeedback(failure)
          failure.toasted = true
        }
        setFeedback(failure)
      }
      return outcome
    },
    [guard, reloadPermissions],
  )

  return { pending, feedback, setFeedback, run }
}
