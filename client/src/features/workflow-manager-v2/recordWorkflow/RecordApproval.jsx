import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { approvalSummary, recordWorkflowApi } from './recordWorkflowModel.js'
import { PATHS } from '../wf2Model.js'
import '@/styles/record-approval.css'

/*
 * Approval block of every form page (rendered by the shared form shell).
 *
 * It asks Workflow Manager V2 whether a LIVE form serves the record this page shows (matched by
 * the form's registered detail route). Pages of forms without a live workflow get null and show
 * nothing, so they work exactly as before. For a live form it shows where the record stands and,
 * when the user may, "Submit for approval" (or "Resubmit" after a rejection). No form code.
 */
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
      // No approval block when the state cannot be read: the page itself keeps working.
      .catch(() => {})
    return () => controller.abort()
  }, [api, pathname])

  if (!state) return null
  const summary = approvalSummary(state)
  const resubmit = state.eventCode === 'RESUBMIT'
  const label = resubmit ? 'Resubmit for approval' : 'Submit for approval'

  const submit = async () => {
    if (sending) return
    setSending(true)
    setMessage(null)
    try {
      const result = await api.submit({ formCode: state.formCode, recordKey: state.recordKey })
      const text = result.eventCode === 'RESUBMIT' ? 'Resubmitted for approval.' : 'Submitted for approval.'
      // Reload so the page shows the record's new status and locks what approval locks.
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
        details: (error?.details ?? []).map((item) => item.message).filter((item) => item && item !== error?.message),
      })
      setSending(false)
      setConfirming(false)
    }
  }

  return (
    <section className={`zrv-record-approval zrv-record-approval--${summary.tone}`} aria-label="Approval">
      <span className="zrv-record-approval__icon" aria-hidden="true">
        <OrvexaIcon name={summary.tone === 'done' ? 'check' : summary.tone === 'progress' ? 'clock' : 'send'} size={17} />
      </span>
      <div className="zrv-record-approval__body">
        <b>
          Approval · {summary.title}
          {state.latest?.cycleNo > 1 && <small> (cycle {state.latest.cycleNo})</small>}
        </b>
        <span>{summary.text}</span>
        {message && (
          <div className={`zrv-record-approval__message zrv-record-approval__message--${message.kind}`} role={message.kind === 'error' ? 'alert' : 'status'}>
            {message.text}
            {message.details?.length > 0 && (
              <ul>
                {message.details.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      <div className="zrv-record-approval__actions">
        {state.latest?.instanceId && (
          <Link className="btn-secondary zrv-hr-btn" to={PATHS.request(state.latest.instanceId)}>
            <OrvexaIcon name="eye" size={16} />
            <span>View request</span>
          </Link>
        )}
        {state.canSubmit &&
          (confirming ? (
            <>
              <button type="button" className="btn-secondary zrv-hr-btn" onClick={() => setConfirming(false)} disabled={sending}>
                Cancel
              </button>
              <button type="button" className="btn-primary zrv-hr-btn" onClick={submit} disabled={sending}>
                <OrvexaIcon name="send" size={16} />
                <span>{sending ? 'Submitting…' : `Confirm: ${label.toLowerCase()}`}</span>
              </button>
            </>
          ) : (
            <button type="button" className="btn-primary zrv-hr-btn" onClick={() => setConfirming(true)}>
              <OrvexaIcon name="send" size={16} />
              <span>{label}</span>
            </button>
          ))}
      </div>
    </section>
  )
}
