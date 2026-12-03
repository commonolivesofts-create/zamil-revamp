import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { recordWorkflowApi } from './recordWorkflowModel.js'
import { PATHS } from '../wf2Model.js'
import '@/styles/record-approval.css'

const FLASH = 'zrv-record-approval-flash'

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
  const [state, setState] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState(() => {
    const flash = readFlash()
    return flash ? { kind: 'success', text: flash } : null
  })

  useEffect(() => {
    const controller = new AbortController()
    setState(null)
    setConfirming(false)
    api
      .forPath(pathname, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setState(value)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [api, pathname])

  if (!state) return null
  const resubmit = state.eventCode === 'RESUBMIT'
  const label = resubmit ? 'Resubmit for approval' : 'Submit for approval'

  const submit = async () => {
    if (sending) return
    setSending(true)
    setMessage(null)
    try {
      const result = await api.submit({ formCode: state.formCode, recordKey: state.recordKey })
      const text =
        result.eventCode === 'RESUBMIT' ? 'Resubmitted for approval.' : 'Submitted for approval.'
      try {
        sessionStorage.setItem(FLASH, text)
        window.location.reload()
      } catch {
        setState(result.state)
        setMessage({ kind: 'success', text })
      }
    } catch (error) {
      setMessage({
        kind: 'error',
        text: error?.message || 'The record could not be submitted.',
        details: (error?.details ?? [])
          .map((item) => item.message)
          .filter((item) => item && item !== error?.message),
      })
      setSending(false)
      setConfirming(false)
    }
  }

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
      {state.canSubmit &&
        (confirming ? (
          <>
            <button
              type="button"
              className="btn-secondary zrv-hr-btn"
              onClick={() => setConfirming(false)}
              disabled={sending}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-secondary zrv-hr-btn"
              onClick={submit}
              disabled={sending}
            >
              <OrvexaIcon name="send" size={16} />
              <span>{sending ? 'Submitting…' : `Confirm: ${label.toLowerCase()}`}</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn-secondary zrv-hr-btn"
            onClick={() => setConfirming(true)}
          >
            <OrvexaIcon name="send" size={16} />
            <span>{label}</span>
          </button>
        ))}
      {state.phase === 'NEW' && (
        <button
          type="button"
          className="btn-secondary zrv-hr-btn"
          disabled
          title="Save the request first"
        >
          <OrvexaIcon name="send" size={16} />
          <span>{label}</span>
        </button>
      )}
    </div>
  )
}
