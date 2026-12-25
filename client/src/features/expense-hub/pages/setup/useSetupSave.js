import { useCallback, useState } from 'react'
import { toast } from '@/components/feedback/toastStore.js'
import usePermissions from '@/features/access/usePermissions.js'
import { createSubmissionGuard } from '@/features/security-administration/adminRequests.js'
import { saveProblem } from './setupModel.js'

/**
 * Saves one change at a time. `save(operation, success, fieldNames)` resolves to
 *   'saved';
 *   'outdated': someone else changed the row first, or the answer never came;
 *   'refused': the reason stays in `problem`, beside what the user typed (an error toast would
 *   close the dialog, see toastStore.js).
 * The first two reload the page's data (`onChanged`) and finish a dialog. `showErrors`: gets the
 * messages that belong to a form field (`fieldNames`), e.g. the form's setErrors.
 */
export function useSetupSave(onChanged, showErrors) {
  const { reload: reloadPermissions } = usePermissions()
  const [guard] = useState(createSubmissionGuard)
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState(null)

  const save = async (operation, success, fieldNames) => {
    if (guard.isPending()) return 'refused'
    setPending(true)
    setProblem(null)
    const outcome = await guard.run(operation)
    setPending(false)
    if (outcome.status === 'failed') {
      const next = saveProblem(outcome.error, fieldNames)
      if (outcome.error.code === 'FORBIDDEN') reloadPermissions()
      if (!next.stale) {
        setProblem(next)
        showErrors?.(next.fields)
        return 'refused'
      }
      toast.warning(next.message)
    } else if (outcome.status === 'success') toast.success(success)
    onChanged()
    return outcome.status === 'success' ? 'saved' : 'outdated'
  }
  const clear = useCallback(() => setProblem(null), [])
  return { pending, problem, save, clear }
}
