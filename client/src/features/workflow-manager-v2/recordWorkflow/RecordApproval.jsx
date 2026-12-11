import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { toast } from '@/components/feedback/toastStore.js'
import { ConfirmDialog } from '@/features/security-administration/components/AdminUi.jsx'
import { recordWorkflowApi } from './recordWorkflowModel.js'
import { PATHS } from '../wf2Model.js'
import '@/styles/record-approval.css'

const FLASH = 'zrv-record-approval-flash'
const UNSAVED_HINT_ID = 'zrv-record-approval-unsaved-hint'
const UNSAVED = Object.freeze({
  title: 'Save the form first',
  message: 'This form has not been saved yet. Save it as a draft, then submit it for approval.',
})

function readFlash() {
  try {
    const value = sessionStorage.getItem(FLASH)
    sessionStorage.removeItem(FLASH)
    return value
  } catch {
    return null
  }
}

/** Adds the live form's approval action at the end of the form toolbar actions. */
export function RecordApproval({ api = recordWorkflowApi }) {
  const { pathname } = useLocation()
  const [lookup, setLookup] = useState(() => ({
    path: pathname,
    state: null,
    loading: true,
    error: null,
  }))
  const [confirmingPath, setConfirmingPath] = useState(null)
  const [sending, setSending] = useState(false)
  const [retry, setRetry] = useState(0)
  const [message, setMessage] = useState(() => {
    const flash = readFlash()
    return flash ? { kind: 'success', text: flash } : null
  })

  useEffect(() => {
    const controller = new AbortController()
    api
      .forPath(pathname, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) {
          setConfirmingPath(null)
          setLookup({ path: pathname, state: value, loading: false, error: null })
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setConfirmingPath(null)
          setLookup({ path: pathname, state: null, loading: false, error })
        }
      })
    return () => controller.abort()
  }, [api, pathname, retry])

  const currentLookup =
    lookup.path === pathname ? lookup : { path: pathname, state: null, loading: true }
  const confirming = confirmingPath === pathname

  // Approval availability failures (including timeouts) are surfaced through a
  // toast instead of inline technical text in the action bar. The hook stays
  // unconditional so React's hook order is stable across renders.
  useEffect(() => {
    if (currentLookup.loading || !currentLookup.error) return
    const availabilityMessage =
      typeof currentLookup.error?.message === 'string' && currentLookup.error.message.trim()
        ? currentLookup.error.message
        : 'Approval availability couldn’t be checked.'
    toast.error(availabilityMessage, { title: 'Approval availability' })
  }, [currentLookup.error, currentLookup.loading])

  if (currentLookup.loading) return null

  if (currentLookup.error) {
    return (
      <div className="zrv-record-approval__actions" aria-label="Approval actions">
        <button
          type="button"
          className="btn-secondary zrv-hr-btn"
          onClick={() => {
            setLookup({ path: pathname, state: null, loading: true, error: null })
            setRetry((value) => value + 1)
          }}
        >
          <OrvexaIcon name="refresh-cw" size={16} />
          <span>Retry approval check</span>
        </button>
      </div>
    )
  }

  const state = currentLookup.state
  if (!state) return null
  if (state.phase === 'NEW') return null
  const resubmit = state.eventCode === 'RESUBMIT'
  const label = resubmit ? 'Resubmit for approval' : 'Submit for approval'

  const openConfirm = () => {
    setConfirmingPath(pathname)
  }
  const closeConfirm = () => {
    if (sending) return
    setConfirmingPath(null)
  }

  const submit = async () => {
    if (sending) return
    setSending(true)
    setMessage(null)
    try {
      const result = await api.submit({ formCode: state.formCode, recordKey: state.recordKey })
      const text =
        result.eventCode === 'RESUBMIT' ? 'Resubmitted for approval.' : 'Submitted for approval.'
      setLookup({ path: pathname, state: result.state, loading: false })
      setMessage({ kind: 'success', text })
      try {
        sessionStorage.setItem(FLASH, text)
        window.location.reload()
      } catch {
        // Keep the successful local state if this browser blocks session storage or reload.
      }
    } catch (error) {
      const text =
        typeof error?.message === 'string' && error.message.trim()
          ? error.message
          : 'The record could not be submitted.'
      const details = Array.isArray(error?.details)
        ? error.details
            .map((item) => item?.message)
            .filter((item) => typeof item === 'string' && item && item !== text)
        : []
      // Submit failures are reported as a toast, not raw text in the action bar.
      toast.error(text, { title: 'Submission failed', details })
    } finally {
      setConfirmingPath(null)
      setSending(false)
    }
  }

  const reference = state.recordKey ? Object.values(state.recordKey).join(' / ') : ''
  const subject = [state.formName, reference && `#${reference}`].filter(Boolean).join(' ')
  const dialog = confirming
    ? createPortal(
        <ConfirmDialog
          title={resubmit ? 'Resubmit for approval?' : 'Submit for approval?'}
          description={
            resubmit
              ? `${subject || 'This record'} will start a new approval cycle and go to the first approvers again.`
              : `${subject || 'This record'} will be sent to its approval workflow and the first approvers will be asked to act on it.`
          }
          confirmLabel={label}
          pending={sending}
          onConfirm={submit}
          onClose={closeConfirm}
        />,
        document.body,
      )
    : null

  return (
    <div className="zrv-record-approval__actions" aria-label="Approval actions">
      {message && (
        <span
          className={`zrv-record-approval__message zrv-record-approval__message--${message.kind}`}
          role={message.kind === 'error' ? 'alert' : 'status'}
        >
          {message.text}
        </span>
      )}
      {state.latest?.instanceId && (
        <Link className="btn-secondary zrv-hr-btn" to={PATHS.request(state.latest.instanceId)}>
          <OrvexaIcon name="eye" size={16} />
          <span>View request</span>
        </Link>
      )}
      {state.canSubmit && (
        <button
          type="button"
          className="btn-secondary zrv-hr-btn"
          onClick={openConfirm}
          disabled={sending}
          aria-haspopup="dialog"
        >
          <OrvexaIcon name="send" size={16} />
          <span>{label}</span>
        </button>
      )}
      {state.phase === 'NEW' && (
        // Not `disabled`: a disabled button ignores clicks, so the user would get no answer.
        <button
          type="button"
          className="btn-secondary zrv-hr-btn zrv-record-approval__unsaved"
          aria-disabled="true"
          aria-describedby={UNSAVED_HINT_ID}
          title={UNSAVED.message}
          onClick={() =>
            toast.info(UNSAVED.message, { title: UNSAVED.title, key: 'record-approval-unsaved' })
          }
        >
          <OrvexaIcon name="send" size={16} />
          <span>{label}</span>
          <span id={UNSAVED_HINT_ID} hidden>
            {UNSAVED.message}
          </span>
        </button>
      )}
      {dialog}
    </div>
  )
}
