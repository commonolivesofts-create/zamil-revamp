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
  const [lookup, setLookup] = useState(() => ({ path: pathname, state: null, loading: true }))
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState(null)
  const [message, setMessage] = useState(() => {
    const flash = readFlash()
    return flash ? { kind: 'success', text: flash } : null
  })

  useEffect(() => {
    const controller = new AbortController()
    setConfirming(false)
    api
      .forPath(pathname, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setLookup({ path: pathname, state: value, loading: false })
      })
      .catch(() => {
        if (!controller.signal.aborted) setLookup({ path: pathname, state: null, loading: false })
      })
    return () => controller.abort()
  }, [api, pathname])

  const currentLookup =
    lookup.path === pathname ? lookup : { path: pathname, state: null, loading: true }
  if (currentLookup.loading) {
    return (
      <button
        type="button"
        className="btn-secondary zrv-hr-btn"
        disabled
        aria-label="Checking approval availability"
      >
        <OrvexaIcon name="send" size={16} />
        <span>Submit for approval</span>
      </button>
    )
  }

  const state = currentLookup.state
  if (!state) return null
  const resubmit = state.eventCode === 'RESUBMIT'
  const label = resubmit ? 'Resubmit for approval' : 'Submit for approval'

  const openConfirm = () => {
    setFailure(null)
    setConfirming(true)
  }
  const closeConfirm = () => {
    if (sending) return
    setConfirming(false)
    setFailure(null)
  }

  const submit = async () => {
    if (sending) return
    setSending(true)
    setMessage(null)
    setFailure(null)
    try {
      const result = await api.submit({ formCode: state.formCode, recordKey: state.recordKey })
      const text =
        result.eventCode === 'RESUBMIT' ? 'Resubmitted for approval.' : 'Submitted for approval.'
      setLookup({ path: pathname, state: result.state, loading: false })
      setConfirming(false)
      setSending(false)
      setMessage({ kind: 'success', text })
      try {
        sessionStorage.setItem(FLASH, text)
        window.location.reload()
      } catch {
        // Keep the successful local state if this browser blocks session storage or reload.
      }
    } catch (error) {
      // The dialog stays open and shows why, so the user can retry or cancel.
      setFailure({
        kind: 'error',
        message: error?.message || 'The record could not be submitted.',
        details: (error?.details ?? [])
          .map((item) => item.message)
          .filter((item) => item && item !== error?.message),
      })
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
          feedback={failure}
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
          title={message.details?.join('\n')}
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
