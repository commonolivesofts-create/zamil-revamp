import { useEffect, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import useLinkToken from '@/features/auth/useLinkToken.js'
import { apiClient } from '@/services/api/apiClient.js'
import '@/styles/auth.css'

// Candidate's accept page, opened from the employment offer e-mail (/offer/accept#token=…).
// No sign-in: the one-time token from the fragment is the only credential and is sent in the
// request body, never in a URL.
const BASE = '/public/employment-offers'

const STATE_TEXT = Object.freeze({
  ACCEPTED:
    'Thank you. Your acceptance has been recorded. Human Resources will contact you about your joining date.',
  EXPIRED: 'This offer has passed its accept-by date. Please contact Human Resources.',
  SUPERSEDED:
    'This offer has been replaced by a newer one. Please use the link in the latest e-mail.',
})

export default function OfferAcceptPage() {
  const { token, hadFragment } = useLinkToken()
  const [offer, setOffer] = useState(null)
  const [status, setStatus] = useState(token ? 'loading' : 'invalid')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!token) return undefined
    let active = true
    apiClient.post(`${BASE}/view`, { token }).then(
      (result) => {
        if (!active) return
        setOffer(result.data)
        setStatus('ready')
      },
      () => {
        if (active) setStatus('invalid')
      },
    )
    return () => {
      active = false
    }
  }, [token])

  async function accept() {
    setStatus('accepting')
    setError('')
    try {
      const result = await apiClient.post(`${BASE}/accept`, { token })
      setOffer(result.data)
      setStatus('ready')
    } catch (failure) {
      setError(failure?.message || 'Your acceptance could not be recorded. Please try again.')
      setStatus('ready')
    }
  }

  let body
  if (status === 'loading') body = <p role="status">Loading your offer…</p>
  else if (status === 'invalid' || !offer)
    body = (
      <p className="zrv-auth-feedback zrv-auth-feedback--error" role="alert">
        {hadFragment || token
          ? 'This offer link is not valid. Please use the link from your offer e-mail or contact Human Resources.'
          : 'Open this page from the link in your offer e-mail.'}
      </p>
    )
  else
    body = (
      <>
        <dl className="mt-4 text-left">
          <dt>Offer</dt>
          <dd>{offer.offerNumber}</dd>
          <dt>Candidate</dt>
          <dd>{offer.candidateName}</dd>
          <dt>Position</dt>
          <dd>{offer.position}</dd>
          <dt>Accept by</dt>
          <dd>{offer.acceptByDate}</dd>
        </dl>
        {offer.state === 'OPEN' ? (
          <button
            type="button"
            className="btn-primary mt-4 w-full zrv-auth-submit"
            onClick={accept}
            disabled={status === 'accepting'}
          >
            <OrvexaIcon name="check" className="size-4" />{' '}
            {status === 'accepting' ? 'Recording…' : 'Accept offer'}
          </button>
        ) : (
          <p
            className={`zrv-auth-feedback ${offer.state === 'ACCEPTED' ? 'zrv-auth-feedback--success' : 'zrv-auth-feedback--error'}`}
            role="status"
          >
            {STATE_TEXT[offer.state]}
          </p>
        )}
        {error && (
          <p className="zrv-auth-feedback zrv-auth-feedback--error" role="alert">
            {error}
          </p>
        )}
      </>
    )

  return (
    <main className="system-state zrv-auth-page">
      <section className="system-card !max-w-[520px]" aria-labelledby="offer-accept-title">
        <span
          className="mx-auto flex size-14 items-center justify-center rounded-2xl"
          style={{
            background: 'color-mix(in srgb,var(--primary) 11%,transparent)',
            color: 'var(--primary-text)',
          }}
        >
          <OrvexaIcon name="file-check" className="size-6" />
        </span>
        <h1 id="offer-accept-title">Employment offer</h1>
        <p>Review your offer and confirm your acceptance.</p>
        {body}
      </section>
    </main>
  )
}
