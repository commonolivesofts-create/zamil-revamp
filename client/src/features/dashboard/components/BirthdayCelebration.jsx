import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import ProfileAvatar from '@/components/profile/ProfileAvatar.jsx'
import { birthdayWishesService } from '@/features/hr/employee-services/birthday-wishes/birthdayWishesService.js'
import {
  CakeArt,
  FireworksArt,
  GiftBoxArt,
  SparkleIcon,
} from '@/features/dashboard/components/CelebrationArtwork.jsx'
import '@/styles/birthday-celebration.css'

const SKIP_KEY = 'zrv-birthday-celebration-skipped'
const WISH_MAX_LENGTH = 2000

// ---- Development-only preview mode ----
function getPreviewType() {
  if (typeof import.meta !== 'undefined' && import.meta.env?.DEV !== true) return ''
  if (typeof window === 'undefined') return ''
  try {
    const params = new URLSearchParams(window.location.search)
    const preview = params.get('birthdayPreview')
    return ['colleague', 'personal', 'multiple', 'birthday', 'anniversary'].includes(preview) ? preview : ''
  } catch {
    return ''
  }
}

// Temporary mock colleagues for development preview only (never used in production).
const MOCK_ZAID = Object.freeze({
  employeeNumber: '2172',
  fullName: 'Sayyed, Zaid',
  emailAddress: 'zaid.sayyed@example.com',
  department: 'IT Department',
  jobTitle: 'IT Supervisor',
  avatarUrl: '',
  pronoun: 'his',
  objectPronoun: 'him',
})

const MOCK_COLLEAGUE_2 = Object.freeze({
  employeeNumber: '2173',
  fullName: 'Aisha Al-Saadi',
  emailAddress: 'aisha.alsadi@example.com',
  department: 'HR Department',
  jobTitle: 'HR Specialist',
  avatarUrl: '',
  pronoun: 'her',
  objectPronoun: 'her',
})

const MOCK_COLLEAGUE_3 = Object.freeze({
  employeeNumber: '2174',
  fullName: 'Omar Bin Rashid',
  emailAddress: 'omar.rashid@example.com',
  department: 'Finance Department',
  jobTitle: 'Finance Analyst',
  avatarUrl: '',
  pronoun: 'his',
  objectPronoun: 'him',
})

const PREVIEW_TYPES = Object.freeze({
  colleague: [MOCK_ZAID],
  multiple: [MOCK_ZAID, MOCK_COLLEAGUE_2, MOCK_COLLEAGUE_3],
})

function todayKey() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function skipStorageKey(empNo) {
  return `${SKIP_KEY}:${empNo ?? ''}`
}

function wasSkippedToday(empNo) {
  try {
    return window.localStorage.getItem(skipStorageKey(empNo)) === todayKey()
  } catch {
    return false
  }
}

function markSkippedToday(empNo) {
  try {
    window.localStorage.setItem(skipStorageKey(empNo), todayKey())
  } catch {
    // ignore
  }
}

// "SAYYED, ZAID" or "Sayyed, Zaid" -> "Zaid". Falls back to the first word.
function firstNameOf(fullName) {
  const text = String(fullName || '').trim()
  if (!text) return 'our colleague'
  let name = text
  if (text.includes(',')) {
    const after = text.split(',')[1]?.trim()
    if (after) name = after
  } else {
    name = text.split(/\s+/)[0] || text
  }
  if (name === name.toUpperCase() && name.length > 1) {
    name = name
      .toLowerCase()
      .replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
  }
  return name
}

function wishGreeting(person) {
  const name = firstNameOf(person?.fullName)
  return `Happy Birthday, ${name}! Wishing you happiness, good health, success and a wonderful year ahead.`
}

function ColleagueCelebrationCard({
  person,
  index,
  total,
  onWish,
  onSkip,
  onClose,
}) {
  const shortName = firstNameOf(person.fullName)
  const pronoun = person.pronoun || 'their'
  const objectPronoun = person.objectPronoun || 'them'
  const jobTitle = person.jobTitle || person.designation || 'Designation'
  const department = person.department || 'Department'

  return (
    <div
      className="colleague-celebration"
      role="dialog"
      aria-modal="true"
      aria-labelledby="colleague-celebration-title"
    >
      <header className="colleague-celebration__head">
        <span className="colleague-celebration__kicker">
          <SparkleIcon /> CELEBRATING OUR COLLEAGUES <SparkleIcon />
        </span>
        <button
          type="button"
          className="colleague-celebration__close"
          onClick={onClose}
          aria-label="Close birthday celebration"
        >
          <OrvexaIcon name="x" size={16} />
        </button>
      </header>

      <div className="colleague-celebration__body">
        <div className="colleague-celebration__art" aria-hidden="true">
          <FireworksArt className="colleague-celebration__fireworks" />
          <div className="colleague-celebration__confetti">
            {Array.from({ length: 10 }, (_, i) => (
              <span
                key={i}
                className="colleague-confetti-piece"
                style={{
                  left: `${8 + i * 8.6}%`,
                  animationDelay: `${(i * 0.57) % 4.6}s`,
                  animationDuration: `${4.8 + (i % 3) * 0.9}s`,
                  '--confetti-drift': `${(i % 2 ? 1 : -1) * (10 + i * 2)}px`,
                  background: i % 3 === 0 ? '#195541' : i % 3 === 1 ? '#c9a34d' : '#e8d49a',
                }}
              />
            ))}
          </div>
          <div className="colleague-celebration__cake">
            <CakeArt />
          </div>
          <div className="colleague-celebration__gift">
            <GiftBoxArt />
          </div>
          <span className="colleague-sparkle colleague-sparkle--1">
            <SparkleIcon />
          </span>
          <span className="colleague-sparkle colleague-sparkle--2">
            <SparkleIcon />
          </span>
          <span className="colleague-sparkle colleague-sparkle--3">
            <SparkleIcon />
          </span>
          <span className="colleague-sparkle colleague-sparkle--4">
            <SparkleIcon />
          </span>
        </div>

        <div className="colleague-celebration__content">
          {total > 1 && (
            <span className="colleague-celebration__counter" aria-live="polite">
              Celebration {index + 1} of {total}
            </span>
          )}

          <div className="colleague-celebration__person">
            <span className="colleague-celebration__avatar">
              <ProfileAvatar profile={person} />
            </span>
            <div className="colleague-celebration__identity">
              <h3 className="colleague-celebration__name">{person.fullName}</h3>
              <p className="colleague-celebration__role">{jobTitle}</p>
              <p className="colleague-celebration__dept">{department}</p>
            </div>
          </div>

          <div className="colleague-celebration__greeting">
            <h2 id="colleague-celebration-title" className="colleague-celebration__title">
              Today is {shortName}'s Birthday!
            </h2>
            <p className="colleague-celebration__wish">
              Let's make {pronoun} day special by sending {objectPronoun} a warm birthday wish.
            </p>
          </div>
        </div>
      </div>

      <footer className="colleague-celebration__actions">
        <button type="button" className="colleague-btn colleague-btn--ghost" onClick={onSkip}>
          Skip
        </button>
        <button type="button" className="colleague-btn colleague-btn--primary" onClick={onWish}>
          <OrvexaIcon name="heart" size={16} /> Wish {shortName} Now
        </button>
      </footer>
    </div>
  )
}

export function WishComposer({
  person,
  preview,
  message,
  onMessageChange,
  sending,
  error,
  success,
  hasNext,
  onCancel,
  onSend,
  onNext,
  onDone,
}) {
  const shortName = firstNameOf(person.fullName)
  const jobTitle = person.jobTitle || person.designation || 'Designation'
  const department = person.department || 'Department'

  return (
    <div
      className="colleague-wish-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="colleague-wish-title"
    >
      <header className="colleague-wish-modal__head">
        <span className="colleague-celebration__kicker">
          <SparkleIcon /> BIRTHDAY WISH
        </span>
        <button
          type="button"
          className="colleague-celebration__close"
          onClick={onCancel}
          aria-label="Close birthday wish form"
        >
          <OrvexaIcon name="x" size={16} />
        </button>
      </header>

      {success ? (
        <div className="colleague-wish-success" role="status">
          <span className="colleague-wish-success__icon" aria-hidden="true">
            <OrvexaIcon name="check" size={26} />
          </span>
          <h2 id="colleague-wish-title">Wish Sent!</h2>
          {preview && (
            <p className="colleague-wish-success__preview">
              Preview: Birthday wish submitted successfully.
            </p>
          )}
          <p>Your birthday wish for {shortName} has been sent.</p>
          <div className="colleague-wish-modal__actions">
            {hasNext ? (
              <button
                type="button"
                className="colleague-btn colleague-btn--primary"
                onClick={onNext}
              >
                Next Celebration <OrvexaIcon name="arrow-right" size={15} />
              </button>
            ) : (
              <button type="button" className="colleague-btn colleague-btn--primary" onClick={onDone}>
                Done
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="colleague-wish-modal__recipient">
            <span className="colleague-celebration__avatar colleague-celebration__avatar--sm">
              <ProfileAvatar profile={person} />
            </span>
            <div>
              <strong>{person.fullName}</strong>
              <span>
                {jobTitle} · {department}
              </span>
            </div>
          </div>

          <h2 id="colleague-wish-title" className="colleague-wish-modal__title">
            Send a Birthday Wish
          </h2>

          <label htmlFor="birthday-wish-message" className="colleague-wish-modal__label">
            Your message
          </label>
          <textarea
            id="birthday-wish-message"
            className="colleague-wish-modal__textarea"
            rows={4}
            maxLength={WISH_MAX_LENGTH}
            value={message}
            onChange={(event) => onMessageChange(event.target.value)}
            data-autofocus
            placeholder="Write something warm and personal..."
          />
          <div className="colleague-wish-modal__meta">
            <span className="colleague-wish-modal__count" aria-live="polite">
              {message.length} / {WISH_MAX_LENGTH}
            </span>
          </div>

          {error && (
            <p className="colleague-wish-modal__error" role="alert">
              {error}
            </p>
          )}

          <div className="colleague-wish-modal__actions">
            <button
              type="button"
              className="colleague-btn colleague-btn--ghost"
              onClick={onCancel}
              disabled={sending}
            >
              Cancel
            </button>
            <button
              type="button"
              className="colleague-btn colleague-btn--primary"
              onClick={onSend}
              disabled={sending || !message.trim()}
            >
              {sending ? 'Sending…' : 'Send Wish'}
              {!sending && <OrvexaIcon name="send" size={15} />}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

export default function BirthdayCelebration({ profile }) {
  const previewType = useMemo(() => getPreviewType(), [])
  const preview = Boolean(previewType)
  const employeeNumber = profile?.employeeNumber || ''
  const viewerNumber = employeeNumber || '9001'
  const messageInputRef = useRef(null)

  const [people, setPeople] = useState([])
  const [index, setIndex] = useState(0)
  const [open, setOpen] = useState(false)
  const [wishOpen, setWishOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [wishSentSuccess, setWishSentSuccess] = useState(false)

  const current = people[index] || null

  // Reset state on account switch and load the colleagues to celebrate.
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search)
        if (params.get('zrvResetSkip') === '1') {
          const keysToRemove = []
          for (let i = 0; i < window.localStorage.length; i += 1) {
            const key = window.localStorage.key(i)
            if (key && (key === SKIP_KEY || key.startsWith(`${SKIP_KEY}:`))) {
              keysToRemove.push(key)
            }
          }
          keysToRemove.forEach((key) => window.localStorage.removeItem(key))
        }
      } catch {
        // ignore unavailable storage
      }
    }

    // Preview mode: mock data only. No API calls, no daily dismissal check.
    if (previewType) {
      const list = PREVIEW_TYPES[previewType]
      if (!list) return undefined
      const timer = setTimeout(() => {
        const colleagues = list.filter((person) => person.employeeNumber !== viewerNumber)
        if (colleagues.length > 0) {
          setPeople(colleagues)
          setIndex(0)
          setOpen(true)
        }
      }, 0)
      return () => clearTimeout(timer)
    }

    if (!viewerNumber) return undefined

    const controller = new AbortController()
    let cancelled = false

    birthdayWishesService
      .getTodayBirthdays(viewerNumber, { signal: controller.signal })
      .then((list) => {
        if (cancelled) return
        const colleagues = (Array.isArray(list) ? list : []).filter(
          (person) => person?.employeeNumber && person.employeeNumber !== viewerNumber,
        )
        if (colleagues.length > 0) {
          setPeople(colleagues)
          setIndex(0)
          // Dismissal only suppresses the automatic pop-up. The list stays loaded so the
          // employee can reopen the announcement from the dashboard.
          if (!wasSkippedToday(viewerNumber)) setOpen(true)
        }
      })
      .catch(() => {
        // silent: celebration is non-critical
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [viewerNumber, previewType])

  const closeAll = useCallback(() => {
    setOpen(false)
    setWishOpen(false)
    setMessage('')
    setError('')
    setWishSentSuccess(false)
    if (!preview) markSkippedToday(viewerNumber)
  }, [preview, viewerNumber])

  const goNext = useCallback(() => {
    setWishOpen(false)
    setMessage('')
    setError('')
    setWishSentSuccess(false)
    if (index + 1 < people.length) {
      setIndex((value) => value + 1)
    } else {
      closeAll()
    }
  }, [index, people.length, closeAll])

  const handleSkip = useCallback(() => {
    goNext()
  }, [goNext])

  const handleWish = useCallback(() => {
    if (!current) return
    setMessage(wishGreeting(current))
    setError('')
    setWishSentSuccess(false)
    setWishOpen(true)
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        messageInputRef.current?.focus()
      })
    }
  }, [current])

  const handleSend = useCallback(async () => {
    if (!current || sending) return
    const trimmed = message.trim()
    if (!trimmed) {
      setError('Please write a wish message.')
      return
    }
    setSending(true)
    setError('')
    try {
      if (preview) {
        // Simulated success: no API call, no email.
        await new Promise((resolve) => setTimeout(resolve, 600))
        setWishSentSuccess(true)
      } else {
        await birthdayWishesService.sendWish({
          senderEmployeeNumber: viewerNumber,
          birthdayEmployeeNumber: current.employeeNumber,
          message: trimmed,
        })
        goNext()
      }
    } catch (failure) {
      setError(failure?.message || 'Could not send the wish. Please try again.')
    } finally {
      setSending(false)
    }
  }, [current, sending, message, preview, viewerNumber, goNext])

  const handleCancelWish = useCallback(() => {
    if (sending) return
    setWishOpen(false)
    setError('')
  }, [sending])

  const reopen = useCallback(() => {
    if (people.length === 0) return
    setIndex(0)
    setWishOpen(false)
    setMessage('')
    setError('')
    setWishSentSuccess(false)
    setOpen(true)
  }, [people.length])

  useEffect(() => {
    if (!open || !current) return undefined
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      if (wishOpen) {
        handleCancelWish()
      } else {
        handleSkip()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, current, wishOpen, handleCancelWish, handleSkip])

  if (previewType === 'personal') {
    return null
  }

  if (!open || !current) {
    if (people.length === 0) return null
    return createPortal(
      <button
        type="button"
        className="colleague-reopen-btn"
        onClick={reopen}
        aria-label="Reopen today's birthday celebration"
      >
        <SparkleIcon />
        <span>Today's celebration</span>
      </button>,
      document.body,
    )
  }

  const hasNext = index + 1 < people.length

  return createPortal(
    <>
      <div
        className="birthday-celebration-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !wishOpen) handleSkip()
        }}
      >
        {wishOpen ? (
          <WishComposer
            person={current}
            preview={preview}
            message={message}
            onMessageChange={(value) => {
              setMessage(value)
              if (error) setError('')
            }}
            sending={sending}
            error={error}
            success={wishSentSuccess}
            hasNext={hasNext}
            onCancel={handleCancelWish}
            onSend={handleSend}
            onNext={goNext}
            onDone={closeAll}
          />
        ) : (
          <ColleagueCelebrationCard
            person={current}
            index={index}
            total={people.length}
            onWish={handleWish}
            onSkip={handleSkip}
            onClose={closeAll}
          />
        )}
      </div>
    </>,
    document.body,
  )
}
