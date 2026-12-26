import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import '@/styles/birthday-celebration.css'

export default function WishCelebrationOverlay({ wish, onViewWishes, inline = false }) {
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    if (!wish) return undefined
    const timer = setTimeout(() => setVisible(false), 7000)
    return () => clearTimeout(timer)
  }, [wish])

  if (!wish || !visible) return null

  const senderName = wish.senderFullName || wish.senderName || 'A colleague'
  const message = wish.message || ''
  const wishKind = String(wish.wishType || wish.celebrationType || '')
    .toUpperCase()
    .includes('ANNIVERSARY')
    ? 'anniversary'
    : 'birthday'
  const kindLabel = wishKind === 'anniversary' ? 'work anniversary' : 'birthday'

  const content = (
    <>
      <div className="wish-celebration__stage">
        <div className="wish-celebration__petals">
          {Array.from({ length: 20 }, (_, i) => (
            <span key={`petal-${i}`} className={`wish-petal wish-petal--${(i % 5) + 1}`} />
          ))}
        </div>
        <div className="wish-celebration__confetti">
          {Array.from({ length: 24 }, (_, i) => (
            <span key={`confetti-${i}`} className={`wish-confetti wish-confetti--${(i % 4) + 1}`} />
          ))}
        </div>
        <div className="wish-celebration__stars">
          {Array.from({ length: 12 }, (_, i) => (
            <span key={`star-${i}`} className={`wish-star wish-star--${(i % 3) + 1}`} />
          ))}
        </div>
        <div className="wish-celebration__fireworks">
          {Array.from({ length: 4 }, (_, i) => (
            <span key={`fw-${i}`} className={`wish-firework wish-firework--${i + 1}`} />
          ))}
        </div>
        <div className="wish-celebration__particles">
          {Array.from({ length: 18 }, (_, i) => (
            <span key={`part-${i}`} className={`wish-particle wish-particle--${(i % 3) + 1}`} />
          ))}
        </div>
      </div>

      <div className="wish-celebration__notice" role="status" aria-live="polite">
        <span className="wish-celebration__avatar">
          {String(senderName).trim().charAt(0).toUpperCase() || '?'}
        </span>
        <div className="wish-celebration__notice-body">
          <strong>
            {senderName} sent you a {kindLabel} wish!
          </strong>
          {message && <p>&ldquo;{message}&rdquo;</p>}
          <button type="button" onClick={onViewWishes} className="wish-celebration__view">
            View Wishes
          </button>
        </div>
      </div>
    </>
  )

  if (inline) {
    return (
      <div
        className={`wish-celebration wish-celebration--inline wish-celebration--${wishKind}`}
        aria-hidden="true"
      >
        {content}
      </div>
    )
  }

  return createPortal(
    <div className={`wish-celebration wish-celebration--${wishKind}`} aria-hidden="true">
      {content}
    </div>,
    document.body,
  )
}
