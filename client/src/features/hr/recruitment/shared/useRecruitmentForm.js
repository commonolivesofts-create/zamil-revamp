import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import {
  normalizeSuccessFeedback,
  showsInlineFeedback,
} from '@/components/feedback/actionFeedback.js'
import { useAdminAction } from '@/features/security-administration/useAdminData.js'
import { describeFailure } from '@/features/security-administration/adminFeedback.js'
import { activeRecruitmentErrors, recruitmentValidation } from './recruitmentFieldErrors.js'

// Navigation state carries only the step to reopen and a plain message (never
// record data): a new record moves to its own URL after its first save.
const readStep = (state, stepCount) =>
  Number.isInteger(state?.step) && state.step >= 0 && state.step < stepCount ? state.step : 0
const readNotice = (state) =>
  state?.notice &&
  typeof state.notice.message === 'string' &&
  ['success', 'error', 'unknown', 'warning', 'info'].includes(state.notice.kind)
    ? {
        kind: state.notice.kind,
        ...(state.notice.title ? { title: state.notice.title } : {}),
        message: state.notice.message,
        details: [],
        toasted: Boolean(state.notice.toasted),
      }
    : null

const outcomeFeedback = (outcome, success, successTitle) => {
  const toasted = !showsInlineFeedback()
  if (outcome.status === 'success') {
    const normalized = normalizeSuccessFeedback(success, outcome.value, successTitle)
    return normalized ? { ...normalized, toasted } : null
  }
  if (outcome.status === 'ignored') return null
  const failure = describeFailure(outcome.error)
  return { kind: failure.kind, message: failure.message, toasted }
}

// Form state of one recruitment record: answers, step, the last saved record,
// unsaved-change tracking and one change at a time through useAdminAction
// (never auto-retried; unknown outcomes are explained, not reported as
// success).
export function useRecruitmentForm({
  basePath,
  idKey,
  record: initialRecord,
  initialForm,
  validationFields = {},
  stepCount = 4,
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const action = useAdminAction()
  const [record, setRecord] = useState(initialRecord)
  const [form, setForm] = useState(initialForm)
  const [baseline, setBaseline] = useState(() => JSON.stringify(initialForm))
  const [step, setStep] = useState(() => readStep(location.state, stepCount))
  const [notice, setNotice] = useState(() => readNotice(location.state))
  const [focusError, setFocusError] = useState(0)
  const [serverErrors, setServerErrors] = useState({})
  const fieldErrors = activeRecruitmentErrors(serverErrors, form)

  // Serialised only when the answers change, not on every render (step, notices, dialogs); the
  // appraisal form carries signature images, so this string can be tens of KB.
  const serializedForm = useMemo(() => JSON.stringify(form), [form])
  const dirty = serializedForm !== baseline
  const set = (key) => (eventOrValue) => {
    const value = eventOrValue?.target ? eventOrValue.target.value : eventOrValue
    setForm((current) => ({ ...current, [key]: value }))
  }
  const patch = (changes) =>
    setForm((current) => ({
      ...current,
      ...(typeof changes === 'function' ? changes(current) : changes),
    }))

  const showProblem = (message, details = []) => {
    setNotice(null)
    action.setFeedback({ kind: 'error', message, details })
  }
  const showNotice = (message) => {
    setNotice(null)
    action.setFeedback({ kind: 'info', message })
  }
  // A failed validation opens the step with the first problem and focuses it.
  const reject = (targetStep, message, details = []) => {
    setStep(targetStep)
    setFocusError((value) => value + 1)
    // Field-level validation is already rendered beside the controls. A count
    // summary duplicates those errors and can linger after the user fixes them.
    const isValidationSummary =
      /(?:\b\d+\s+items?\s+need attention\b|\bone item needs attention\b|\b\d+\s+criteria need attention\b|review the highlighted fields)/i.test(
        message ?? '',
      )
    if (message && !isValidationSummary) showProblem(message, details)
    else dismiss()
  }
  const dismiss = () => {
    setNotice(null)
    action.setFeedback(null)
  }

  const resetToSaved = (saved, nextForm) => {
    setRecord(saved)
    setForm(nextForm)
    setBaseline(JSON.stringify(nextForm))
  }

  // Runs a change. `operation({ saved })` reports each record the server
  // returns, so a new record keeps its id even if a later call fails.
  async function perform(operation, { success, successTitle, navigateOnCreate = true } = {}) {
    setNotice(null)
    setServerErrors({})
    const snapshot = JSON.stringify(form)
    let created = null
    const keep = (saved) => {
      if (!record && !created) created = saved
      setRecord(saved)
    }
    const outcome = await action.run(() => operation({ saved: keep }), { success, successTitle })
    const validation = recruitmentValidation(
      outcome.error,
      typeof validationFields === 'function' ? validationFields(form) : validationFields,
      form,
    )
    if (validation) {
      setServerErrors(validation.errors)
      reject(validation.step)
    }
    if (outcome.status === 'success') setBaseline(snapshot)
    if (created && navigateOnCreate) {
      navigate(`${basePath}/${created[idKey]}`, {
        replace: true,
        state: { step, notice: outcomeFeedback(outcome, success, successTitle) },
      })
    }
    return outcome
  }

  return {
    record,
    form,
    setForm,
    set,
    patch,
    resetToSaved,
    step,
    setStep,
    dirty,
    pending: action.pending,
    feedback: action.feedback ?? notice,
    fieldErrors,
    dismiss,
    reject,
    showProblem,
    showNotice,
    perform,
    focusError,
    recordId: record?.[idKey] ?? null,
  }
}
