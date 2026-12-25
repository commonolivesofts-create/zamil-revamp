import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import ProfileAvatar from '@/components/profile/ProfileAvatar.jsx'
import { birthdayWishesService } from '@/features/hr/employee-services/birthday-wishes/birthdayWishesService.js'
import {
  AnniversaryMedalArt,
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
    return ['colleague', 'personal', 'multiple', 'birthday', 'anniversary'].includes(preview)
      ? preview
      : ''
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

const MOCK_ANNIVERSARY_ZAID = Object.freeze({
  ...MOCK_ZAID,
  celebrationType: 'WORK_ANNIVERSARY',
  anniversaryYears: 10,
  gender: 'Male',
  pronoun: 'his',
  objectPronoun: 'him',
})

const PREVIEW_TYPES = Object.freeze({
  colleague: [MOCK_ZAID],
  multiple: [MOCK_ZAID, MOCK_ANNIVERSARY_ZAID, MOCK_COLLEAGUE_2, MOCK_COLLEAGUE_3],
  anniversary: [MOCK_ANNIVERSARY_ZAID],
})

function todayKey() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Birthday keeps the original key; anniversary and other kinds get their own key so
// dismissing one celebration kind never hides another kind on the same day.
function skipStorageKey(empNo, kind = 'birthday') {
  const suffix = kind && kind !== 'birthday' ? `:${kind}` : ''
  return `${SKIP_KEY}:${empNo ?? ''}${suffix}`
}

function wasSkippedToday(empNo, kind = 'birthday') {
  try {
    return window.localStorage.getItem(skipStorageKey(empNo, kind)) === todayKey()
  } catch {
    return false
  }
}

function markSkippedToday(empNo, kind = 'birthday') {
  try {
    window.localStorage.setItem(skipStorageKey(empNo, kind), todayKey())
  } catch {
    // ignore
  }
}

function ordinalSuffix(value) {
  const mod100 = value % 100
  if (mod100 >= 11 && mod100 <= 13) return 'th'
  const mod10 = value % 10
  if (mod10 === 1) return 'st'
  if (mod10 === 2) return 'nd'
  if (mod10 === 3) return 'rd'
  return 'th'
}

// "EXAMPLE, ZAID" or "Example, Zaid" -> "Zaid". Falls back to the first word.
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
    name = name.toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
  }
  return name
}

function celebrationKindOf(person) {
  const raw = String(
    person?.celebrationType || person?.celebrationKind || person?.occasion || 'birthday',
  ).toLowerCase()
  return raw.includes('anniversary') ? 'anniversary' : 'birthday'
}

function celebrationDetailsFor(person) {
  const record = person || {}
  const shortName = firstNameOf(record.fullName)
  const gender = String(record.gender ?? '')
    .trim()
    .toLowerCase()
  const pronoun =
    record.pronoun || (gender === 'female' ? 'her' : gender === 'male' ? 'his' : 'their')
  const objectPronoun =
    record.objectPronoun || (gender === 'female' ? 'her' : gender === 'male' ? 'him' : 'them')
  const jobTitle = record.jobTitle || record.designation || 'Designation'
  const department = record.department || 'Department'
  const kind = celebrationKindOf(record)
  const rawYears = Number(record.anniversaryYears ?? record.yearsOfService ?? record.years ?? 0)
  const years = Number.isFinite(rawYears) && rawYears > 0 ? rawYears : 0
  const yearsLabel = years ? `${years} year${years === 1 ? '' : 's'}` : ''
  const ordinalLabel = years ? `${years}${ordinalSuffix(years)}` : ''

  if (kind === 'anniversary') {
    return {
      shortName,
      pronoun,
      objectPronoun,
      jobTitle,
      department,
      kind,
      years,
      yearsLabel,
      typeLabel: years ? `${ordinalLabel} work anniversary` : 'Work anniversary',
      title: years
        ? `Today is ${shortName}'s ${ordinalLabel} Work Anniversary!`
        : `Today is ${shortName}'s Work Anniversary!`,
      message: years
        ? `Let's congratulate ${objectPronoun} on completing ${years} wonderful year${years === 1 ? '' : 's'} at Zamil Plastic.`
        : `Let's congratulate ${objectPronoun} on this work anniversary at Zamil Plastic.`,
    }
  }

  return {
    shortName,
    pronoun,
    objectPronoun,
    jobTitle,
    department,
    kind: 'birthday',
    years: 0,
    yearsLabel: '',
    typeLabel: 'Birthday',
    title: `Today is ${shortName}'s Birthday!`,
    message: `Let's make ${pronoun} day special by sending ${objectPronoun} a warm birthday wish.`,
  }
}

function wishGreeting(person) {
  const name = firstNameOf(person?.fullName)
  if (celebrationKindOf(person) === 'anniversary') {
    return `Happy Work Anniversary, ${name}! Wishing you continued success and a wonderful year ahead.`
  }
  return `Happy Birthday, ${name}! Wishing you happiness, good health, success and a wonderful year ahead.`
}

function slideTitleId(person, index) {
  return `colleague-celebration-title-${person?.employeeNumber || `slide-${index}`}`
}

function colleagueKey(person, index) {
  return person?.employeeNumber || `${person?.fullName || 'colleague'}-${index}`
}

function ColleagueArtwork({ kind = 'birthday', years = 0 }) {
  const isAnniversary = kind === 'anniversary'
  return (
    <div
      className={`colleague-celebration__art colleague-celebration__art--${kind}`}
      aria-hidden="true"
    >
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
      {isAnniversary ? (
        <>
          <span className="colleague-anniversary-ribbon colleague-anniversary-ribbon--left" />
          <span className="colleague-anniversary-ribbon colleague-anniversary-ribbon--right" />
          <div className="colleague-celebration__medal">
            <AnniversaryMedalArt years={years} />
          </div>
        </>
      ) : (
        <>
          <div className="colleague-celebration__cake">
            <CakeArt />
          </div>
          <div className="colleague-celebration__gift">
            <GiftBoxArt />
          </div>
        </>
      )}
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
  )
}

function ColleagueSlide({ person, index, total, isActive }) {
  const details = celebrationDetailsFor(person)
  return (
    <div
      className={`colleague-celebration__body colleague-celebration__slide${isActive ? ' is-active' : ''}`}
      role="group"
      aria-roledescription="slide"
      aria-label={`${index + 1} of ${total}: ${details.typeLabel} for ${person.fullName}`}
      aria-hidden={isActive ? undefined : true}
      inert={!isActive}
      data-celebration-type={details.kind}
    >
      <ColleagueArtwork kind={details.kind} years={details.years} />

      <div className="colleague-celebration__content">
        <div className="colleague-celebration__person">
          <span className="colleague-celebration__avatar">
            <ProfileAvatar profile={person} />
          </span>
          <div className="colleague-celebration__identity">
            <h3 className="colleague-celebration__name">{person.fullName}</h3>
            <p className="colleague-celebration__role">{details.jobTitle}</p>
            <p className="colleague-celebration__dept">{details.department}</p>
            {details.kind === 'anniversary' && details.years > 0 && (
              <p className="colleague-celebration__tenure">
                {details.years} {details.years === 1 ? 'Year' : 'Years'} of Service
              </p>
            )}
          </div>
        </div>

        <div className="colleague-celebration__greeting">
          <h2 id={slideTitleId(person, index)} className="colleague-celebration__title">
            {details.title}
          </h2>
          <p className="colleague-celebration__wish">{details.message}</p>
        </div>
      </div>
    </div>
  )
}

function ColleagueCelebrationCard({
  people,
  index,
  onNavigate,
  onSelect,
  onWish,
  onSkip,
  onClose,
}) {
  const touchStartRef = useRef(null)
  const total = people.length
  const current = people[index] || null
  if (!current) return null
  const multiple = total > 1
  const currentDetails = celebrationDetailsFor(current)

  const handleTouchStart = (event) => {
    if (!multiple || event.touches.length !== 1) {
      touchStartRef.current = null
      return
    }
    touchStartRef.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
    }
  }

  const handleTouchEnd = (event) => {
    const start = touchStartRef.current
    touchStartRef.current = null
    if (!start || !multiple) return
    const touch = event.changedTouches?.[0]
    if (!touch) return
    const deltaX = touch.clientX - start.x
    const deltaY = touch.clientY - start.y
    if (Math.abs(deltaX) < 42) return
    if (Math.abs(deltaX) <= Math.abs(deltaY) * 1.2) return
    onNavigate(deltaX < 0 ? 1 : -1)
  }

  const handleTouchCancel = () => {
    touchStartRef.current = null
  }

  return (
    <div
      className="colleague-celebration"
      role="dialog"
      aria-modal="true"
      aria-labelledby={slideTitleId(current, index)}
    >
      <header className="colleague-celebration__head">
        <span className="colleague-celebration__kicker">
          <SparkleIcon />{' '}
          {currentDetails.kind === 'anniversary'
            ? 'TODAY AT ZAMIL PLASTIC'
            : 'CELEBRATING OUR COLLEAGUES'}{' '}
          <SparkleIcon />
        </span>
        <button
          type="button"
          className="colleague-celebration__close"
          onClick={onClose}
          aria-label="Close celebration"
        >
          <OrvexaIcon name="x" size={16} />
        </button>
      </header>

      <div className="colleague-celebration__sr-only" aria-live="polite">
        {multiple ? `Slide ${index + 1} of ${total}: ${current.fullName}` : ''}
      </div>

      <div
        className="colleague-celebration__carousel-area"
        role="region"
        aria-roledescription="carousel"
        aria-label="Celebrating our colleagues"
      >
        <div className="colleague-celebration__carousel">
          {multiple && (
            <button
              type="button"
              className="colleague-celebration__nav colleague-celebration__nav--prev"
              onClick={() => onNavigate(-1)}
              aria-label="Previous celebration"
            >
              <OrvexaIcon name="chevron-left" size={16} />
            </button>
          )}

          <div
            className="colleague-celebration__viewport"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchCancel}
          >
            <div
              className="colleague-celebration__track"
              style={{ transform: `translate3d(-${index * 100}%, 0, 0)` }}
            >
              {people.map((person, slideIndex) => (
                <ColleagueSlide
                  key={colleagueKey(person, slideIndex)}
                  person={person}
                  index={slideIndex}
                  total={total}
                  isActive={slideIndex === index}
                />
              ))}
            </div>
          </div>

          {multiple && (
            <button
              type="button"
              className="colleague-celebration__nav colleague-celebration__nav--next"
              onClick={() => onNavigate(1)}
              aria-label="Next celebration"
            >
              <OrvexaIcon name="chevron-right" size={16} />
            </button>
          )}
        </div>

        {multiple && (
          <div
            className="colleague-celebration__pagination"
            role="group"
            aria-label="Celebration pagination"
          >
            {people.map((person, slideIndex) => (
              <button
                key={colleagueKey(person, slideIndex)}
                type="button"
                className={`colleague-celebration__dot${slideIndex === index ? ' is-active' : ''}`}
                onClick={() => onSelect(slideIndex)}
                aria-label={`Show celebration for ${person.fullName}`}
                aria-current={slideIndex === index ? 'true' : undefined}
              />
            ))}
          </div>
        )}
      </div>

      <footer className="colleague-celebration__actions">
        <button type="button" className="colleague-btn colleague-btn--ghost" onClick={onSkip}>
          Skip
        </button>
        <button type="button" className="colleague-btn colleague-btn--primary" onClick={onWish}>
          <OrvexaIcon name="heart" size={16} />{' '}
          {currentDetails.kind === 'anniversary'
            ? 'Send Anniversary Wish'
            : `Wish ${currentDetails.shortName} Now`}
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
  const isAnniversary = celebrationKindOf(person) === 'anniversary'
  const wishWord = isAnniversary ? 'Anniversary' : 'Birthday'

  return (
    <div
      className="colleague-wish-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="colleague-wish-title"
    >
      <header className="colleague-wish-modal__head">
        <span className="colleague-celebration__kicker">
          <SparkleIcon /> {isAnniversary ? 'ANNIVERSARY WISH' : 'BIRTHDAY WISH'}
        </span>
        <button
          type="button"
          className="colleague-celebration__close"
          onClick={onCancel}
          aria-label={`Close ${wishWord.toLowerCase()} wish form`}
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
              Preview: {wishWord} wish submitted successfully.
            </p>
          )}
          <p>
            Your {wishWord.toLowerCase()} wish for {shortName} has been sent.
          </p>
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
              <button
                type="button"
                className="colleague-btn colleague-btn--primary"
                onClick={onDone}
              >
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
            {isAnniversary ? 'Send an Anniversary Wish' : 'Send a Birthday Wish'}
          </h2>

          <label
            htmlFor={isAnniversary ? 'anniversary-wish-message' : 'birthday-wish-message'}
            className="colleague-wish-modal__label"
          >
            Your message
          </label>
          <textarea
            id={isAnniversary ? 'anniversary-wish-message' : 'birthday-wish-message'}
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
      .getTodayCelebrations(viewerNumber, { signal: controller.signal })
      .then((list) => {
        if (cancelled) return
        const colleagues = (Array.isArray(list) ? list : []).filter(
          (person) => person?.employeeNumber && person.employeeNumber !== viewerNumber,
        )
        if (colleagues.length > 0) {
          setPeople(colleagues)
          setIndex(0)
          // Dismissal only suppresses the automatic pop-up for that celebration kind. The
          // list stays loaded so the employee can reopen it from the dashboard.
          const hasUnseenKind = colleagues.some(
            (person) => !wasSkippedToday(viewerNumber, celebrationKindOf(person)),
          )
          if (hasUnseenKind) setOpen(true)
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
    if (!preview) {
      const kinds = new Set(people.map((person) => celebrationKindOf(person)))
      if (kinds.size === 0) kinds.add('birthday')
      kinds.forEach((kind) => markSkippedToday(viewerNumber, kind))
    }
  }, [preview, viewerNumber, people])

  const navigateSlide = useCallback(
    (delta) => {
      setIndex((value) => {
        const total = people.length
        if (total <= 1) return value
        return (value + delta + total) % total
      })
    },
    [people.length],
  )

  const selectSlide = useCallback(
    (nextIndex) => {
      const total = people.length
      if (total <= 1 || !Number.isInteger(nextIndex)) return
      setIndex(((nextIndex % total) + total) % total)
    },
    [people.length],
  )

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
        const isAnniversary = celebrationKindOf(current) === 'anniversary'
        await birthdayWishesService.sendWish({
          senderEmployeeNumber: viewerNumber,
          birthdayEmployeeNumber: current.employeeNumber,
          recipientEmployeeNumber: current.employeeNumber,
          celebrationType: isAnniversary ? 'WORK_ANNIVERSARY' : 'BIRTHDAY',
          message: trimmed,
        })
        setWishSentSuccess(true)
      }
    } catch (failure) {
      setError(failure?.message || 'Could not send the wish. Please try again.')
    } finally {
      setSending(false)
    }
  }, [current, sending, message, preview, viewerNumber])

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
      if (event.key === 'Escape') {
        event.preventDefault()
        if (wishOpen) {
          handleCancelWish()
        } else {
          handleSkip()
        }
        return
      }
      if (wishOpen || people.length <= 1) return
      const target = event.target
      const tagName = target && target.tagName ? target.tagName : ''
      if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') return
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        navigateSlide(-1)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        navigateSlide(1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, current, wishOpen, people.length, handleCancelWish, handleSkip, navigateSlide])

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
        aria-label="Reopen today's celebration"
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
            people={people}
            index={index}
            onNavigate={navigateSlide}
            onSelect={selectSlide}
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
