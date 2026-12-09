import { useEffect, useState } from 'react'
import { hrRecruitmentServices } from '../shared/hrRecruitmentService.js'
import { businessToday, enDate } from '../shared/hrFormat.js'

const service = hrRecruitmentServices.offers

// History of what was e-mailed to the candidate. Sending itself is the toolbar's Send offer button.
export function OfferSentVersions({ record, printOffer }) {
  const [history, setHistory] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { offerId, status } = record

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

  const versions = history?.items ?? []
  if (versions.length === 0 && !error) return null

  return (
    <section className="zrv-hr-offer-acceptance" aria-label="Sent offer versions">
      <b>{versions[0] ? `Sent versions · ${versions[0].offerNumber}` : 'Sent offer'}</b>
      {versions.length > 0 && (
        <ul>
          {versions.map((version) => (
            <li key={version.versionNo}>
              Version {version.versionNo} · Sent {enDate(businessToday(new Date(version.sentAt)))} ·
              Accept by {enDate(version.acceptByDate)}{' '}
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
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
