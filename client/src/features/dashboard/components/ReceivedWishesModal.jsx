import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { initialsOf } from '@/features/dashboard/profileModel.js'
import '@/styles/received-wishes-modal.css'

function wishTitle(celebration) {
  const birthday = Boolean(celebration?.birthday)
  const anniversary = Boolean(celebration?.anniversary)
  if (birthday && anniversary) return 'Birthday & Anniversary Wishes'
  if (anniversary) return 'Work Anniversary Wishes'
  return 'Birthday Wishes'
}

function formatWishDate(value) {
  try {
    const date = value instanceof Date ? value : new Date(value)
    if (Number.isNaN(date.getTime())) return String(value ?? '')
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  } catch {
    return String(value ?? '')
  }
}

function isAnniversaryWish(wish, celebration) {
  const raw = wish?.wishType || wish?.celebrationType
  if (raw) return String(raw).toUpperCase().includes('ANNIVERSARY')
  return Boolean(celebration?.anniversary) && !celebration?.birthday
}

function WishAvatar({ wish }) {
  const [failed, setFailed] = useState(false)
  const src = wish?.senderEmployeeNumber
    ? `/api/v1/hr/birthday-wishes/avatar/${encodeURIComponent(wish.senderEmployeeNumber)}`
    : ''

  if (!src || failed) {
    return (
      <span className="rw-avatar rw-avatar--initials" aria-hidden="true">
        {initialsOf(wish?.senderFullName || '?')}
      </span>
    )
  }

  return (
    <img
      className="rw-avatar"
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}

export default function ReceivedWishesModal({
  open,
  onClose,
  recipientName,
  celebration,
  wishes = [],
  onMarkAllRead,
}) {
  const [marking, setMarking] = useState(false)
  const [toast, setToast] = useState('')
  const listRef = useRef(null)
  const closeRef = useRef(null)
  const savedScrollRef = useRef(0)

  const count = Array.isArray(wishes) ? wishes.length : 0
  const unreadCount = Array.isArray(wishes)
    ? wishes.filter((wish) => !wish?.readAt).length
    : 0
  const title = wishTitle(celebration)
  const onlyAnniversary = Boolean(celebration?.anniversary) && !celebration?.birthday
  const bothKinds = Boolean(celebration?.birthday && celebration?.anniversary)
  const headerIcon = onlyAnniversary ? 'award' : bothKinds ? 'sparkles' : 'cake'

  useEffect(() => {
    if (!open) return undefined
    document.body.classList.add('rw-modal-open')
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    closeRef.current?.focus()
    return () => {
      document.body.classList.remove('rw-modal-open')
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  useEffect(() => {
    const node = listRef.current
    if (!node) return
    savedScrollRef.current = node.scrollTop
  }, [wishes])

  useEffect(() => {
    const node = listRef.current
    if (node) node.scrollTop = savedScrollRef.current
  }, [wishes])

  if (!open) return null

  async function handleMarkAllRead() {
    if (marking || unreadCount === 0 || typeof onMarkAllRead !== 'function') return
    setMarking(true)
    try {
      await onMarkAllRead()
      setToast('All wishes marked as read')
    } catch {
      setToast('Could not mark wishes as read')
    } finally {
      setMarking(false)
      window.setTimeout(() => setToast(''), 2200)
    }
  }

  return createPortal(
    <div
      className="received-wishes-backdrop rw-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="received-wishes-modal rw-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="received-wishes-title"
      >
        <header className="rw-header">
          <button
            type="button"
            className="rw-close"
            onClick={onClose}
            aria-label="Close received wishes"
            ref={closeRef}
          >
            <OrvexaIcon name="x" size={16} />
          </button>

          <div className="rw-header__icon" aria-hidden="true">
            <OrvexaIcon name={headerIcon} size={24} />
          </div>
          <h1 id="received-wishes-title" className="rw-title">
            {title}
          </h1>
          <p className="rw-recipient">for {String(recipientName || '').toUpperCase()}</p>
        </header>

        <div className="rw-summary" aria-live="polite">
          <span className="rw-summary__item">
            <OrvexaIcon name="mail" size={16} />
            <span>
              Received wishes: <strong>{count}</strong>
            </span>
          </span>
          <span className="rw-summary__item rw-summary__item--unread">
            <span className="rw-dot" aria-hidden="true" />
            <span>
              Unread: <strong>{unreadCount}</strong>
            </span>
          </span>
        </div>

        <div className="rw-list" ref={listRef}>
          {count === 0 ? (
            <p className="rw-empty">No wishes received yet.</p>
          ) : (
            wishes.map((wish, index) => {
              const anniversary = isAnniversaryWish(wish, celebration)
              const isUnread = !wish?.readAt
              return (
                <article
                  key={wish.wishId || `${wish.senderFullName}-${wish.sentAt}-${index}`}
                  className={`rw-card${isUnread ? ' is-unread' : ''}${
                    anniversary ? ' is-anniversary' : ''
                  }`}
                >
                  <WishAvatar wish={wish} />
                  <div className="rw-card__body">
                    <div className="rw-card__top">
                      <h3 className="rw-card__name">
                        {String(wish.senderFullName || 'Unknown').toUpperCase()}
                      </h3>
                      {bothKinds && (
                        <span
                          className={`rw-kind${anniversary ? ' is-anniversary' : ''}`}
                        >
                          {anniversary ? 'Work Anniversary' : 'Birthday'}
                        </span>
                      )}
                    </div>
                    <p className="rw-card__message">{wish.message}</p>
                    <div className="rw-card__date">
                      <OrvexaIcon name="calendar" size={12} />
                      <span>{formatWishDate(wish.sentAt)}</span>
                    </div>
                  </div>
                  {isUnread && (
                    <span className="rw-dot rw-dot--card" aria-label="Unread" />
                  )}
                </article>
              )
            })
          )}
        </div>

        <footer className="rw-footer">
          <button
            type="button"
            className="rw-btn rw-btn--secondary"
            onClick={handleMarkAllRead}
            disabled={marking || unreadCount === 0}
          >
            {marking ? 'Marking...' : 'Mark all as read'}
          </button>
          <button type="button" className="rw-btn rw-btn--primary" onClick={onClose}>
            Done
          </button>
        </footer>

        {toast && (
          <div className="rw-toast" role="status" aria-live="polite">
            {toast}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}