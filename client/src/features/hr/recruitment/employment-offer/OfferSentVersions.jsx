import { useEffect, useState } from 'react'
import { hrRecruitmentServices } from '../shared/hrRecruitmentService.js'
import { businessToday, enDate, isIsoDate } from '../shared/hrFormat.js'
import { HrField } from '../shared/components/RecruitmentInputs.jsx'

const service = hrRecruitmentServices.offers

export function OfferSentVersions({ record, canUpdate, dirty, pending, printOffer }) {
  const [history, setHistory] = useState(null)
  const [acceptByDate, setAcceptByDate] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const { offerId, offerDate, status } = record
  const candidateEmail = record.candidateEmail || ''

  useEffect(() => {
    const controller = new AbortController()
    service.listSentVersions(offerId, { signal: controller.signal }).then(
      (result) => {
        if (!controller.signal.aborted) setHistory(result)
      },
      () => {
        if (!controller.signal.aborted) setError('Could not load sent offer versions.')
      },
    )
    return () => controller.abort()
  }, [offerId, status])

  async function markSent() {
    if (!isIsoDate(acceptByDate) || acceptByDate < offerDate) {
      setError('Accept-by date must be on or after the offer date.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const version = await service.markSent(offerId, acceptByDate)
      setNotice(
        version.alreadySent
          ? `${version.offerNumber}, version ${version.versionNo}, was already sent with these terms; no new e-mail was sent.`
          : `${version.offerNumber}, version ${version.versionNo}, was e-mailed to ${version.emailedTo || candidateEmail} and recorded as sent.`,
      )
      setHistory(await service.listSentVersions(offerId))
    } catch (failure) {
      setError(failure?.message || 'Could not mark this offer as sent. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function printVersion(versionNo) {
    setBusy(true)
    setError('')
    try {
      const savedVersion = await service.getSentVersion(offerId, versionNo)
      if (!(await printOffer(savedVersion))) throw new Error()
    } catch {
      setError('Could not print this sent version. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const canSend = canUpdate && history?.canMarkSent && status === 'COMPLETE'
  const versions = history?.items ?? []
  if (!canSend && versions.length === 0 && !error) return null

  return (
    <section className="zrv-hr-offer-acceptance" aria-label="Sent offer versions">
      <b>{versions[0] ? `Sent versions · ${versions[0].offerNumber}` : 'Sent offer'}</b>
      {versions.length > 0 && (
        <ul>
          {versions.map((version) => (
            <li key={version.versionNo}>
              Version {version.versionNo} · Sent {enDate(businessToday(new Date(version.sentAt)))} · Accept by{' '}
              {enDate(version.acceptByDate)}{' '}
              <button
                type="button"
                className="btn-secondary zrv-hr-btn"
                onClick={() => printVersion(version.versionNo)}
                disabled={busy}
              >
                Print version {version.versionNo}
              </button>
            </li>
          ))}
        </ul>
      )}
      {canSend && (
        <>
          <p>
            {candidateEmail
              ? `Marking the offer as sent e-mails the saved offer letter to ${candidateEmail}.`
              : 'Add the candidate’s e-mail address to the offer and save it before marking it as sent.'}
          </p>
          <div className="zrv-hr-offer-acceptance__controls">
            <HrField id="of-accept-by-date" label="Accept by" required>
              <input
                id="of-accept-by-date"
                type="date"
                className="ux-input zrv-hr-input"
                min={offerDate}
                value={acceptByDate}
                onChange={(event) => {
                  setAcceptByDate(event.target.value)
                  setError('')
                }}
                aria-required="true"
              />
            </HrField>
            <button
              type="button"
              className="btn-primary zrv-hr-btn"
              onClick={markSent}
              disabled={busy || pending || dirty || !candidateEmail}
            >
              {busy
                ? 'Sending…'
                : versions.length
                  ? 'E-mail revision and mark as sent'
                  : 'E-mail offer and mark as sent'}
            </button>
          </div>
          {dirty && <small>Save your changes before marking the offer as sent.</small>}
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
