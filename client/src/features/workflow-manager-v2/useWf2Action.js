import { useCallback, useState } from 'react'
import usePermissions from '@/features/access/usePermissions.js'
import { toast } from '@/components/feedback/toastStore.js'
import { inferSuccessTitle, normalizeSuccessFeedback } from '@/components/feedback/actionFeedback.js'
import { isGlobalDataLoadFailure } from '@/services/api/apiClient.js'
import { createSubmissionGuard } from '../security-administration/adminRequests.js'
import { describeWf2Failure, fieldErrorsFrom } from './wf2Model.js'
import { wf2ReadCache } from './wf2ReadCache.js'

// One state-changing Workflow Manager V2 request at a time (a double click is ignored, never
// sent twice). Outcomes: success, failed (refused — nothing changed), unknown (no reliable
// answer: never retried and never reported as success or failure) and ignored. A 403 refreshes
// the user's permissions. `fieldErrors` holds per-field messages from a 400 response.
// Every outcome is shown as a global toast (top right); `feedback` keeps it for the page (for
// example the Reload bar of a record changed elsewhere) and is marked `toasted`. A save that did
// not reach the server is reported by the API client itself, so it is not toasted twice.
/** Toast for a refused or unconfirmed change. */
export function showFailure(failure, hasFieldErrors = false) {
  const title =
    failure.kind === 'unknown'
      ? 'Not confirmed'
      : hasFieldErrors
        ? 'Check the highlighted fields'
        : failure.stale
          ? 'Changed by someone else'
          : 'Could not complete this'
  const show = failure.kind === 'unknown' ? toast.warning : toast.error
  show(failure.message, {
    title,
    details: failure.details,
    closeDialogs: failure.kind === 'unknown',
  })
}

export default function useWf2Action() {
  const { reload: reloadPermissions } = usePermissions()
  const [guard] = useState(createSubmissionGuard)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [fieldErrors, setFieldErrors] = useState({})

  const run = useCallback(
    async (operation, { success, successTitle } = {}) => {
      if (guard.isPending()) return { status: 'ignored' }
      setPending(true)
      setFeedback(null)
      setFieldErrors({})
      const outcome = await guard.run(operation)
      setPending(false)
      if (outcome.status === 'success') {
        // Anything read before this change may be out of date now.
        wf2ReadCache.clear()
        const next = normalizeSuccessFeedback(success, outcome.value, successTitle)
        if (next) {
          toast.success(next.message, {
            title: inferSuccessTitle(next.message, next.title),
            details: next.details,
          })
          setFeedback({ ...next, toasted: true })
        }
      } else if (outcome.status !== 'ignored') {
        const failure = describeWf2Failure(outcome.error)
        if (failure.permissionChanged) reloadPermissions()
        const fields = fieldErrorsFrom(outcome.error)
        setFieldErrors(fields)
        if (!isGlobalDataLoadFailure(outcome.error)) showFailure(failure, Object.keys(fields).length > 0)
        setFeedback({ ...failure, toasted: true })
      }
      return outcome
    },
    [guard, reloadPermissions],
  )

  const reset = useCallback(() => {
    setFeedback(null)
    setFieldErrors({})
  }, [])

  return { pending, feedback, fieldErrors, setFeedback, run, reset }
}
