import { useDeferredValue, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { fieldProps } from '@/features/security-administration/adminForms.js'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import { initials } from '@/features/hr/recruitment/shared/hrFormat.js'
import { NewFormDialog } from '@/features/hr/recruitment/shared/components/RecruitmentDialogs.jsx'
import {
  ChoiceCards,
  HrField,
  Review,
} from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { EmployeePicker } from '@/features/hr/recruitment/shared/components/EmployeePicker.jsx'
import {
  Orbit,
  RecruitmentShell,
  StepHead,
  Tilt,
} from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import { lockedStepsOf } from '@/features/hr/employee-services/shared/stepGating.js'
import ThPage from '../components/ThPage.jsx'
import { useTrainingHub } from '../TrainingHubContext.js'
import { TH_PATHS } from '../trainingHubPaths.js'
import { trainingHubService } from '../trainingHubService.js'
import {
  DELIVERY_MODE_LABEL,
  SESSION_TYPE_LABEL,
  TH_BREADCRUMB,
  fmtRange,
  fmtSar,
  todayIso,
} from '../thFormat.js'
import {
  DEFAULT_MIN_REASON,
  MAX_REASON,
  peopleSearch,
  reasonProblem,
  useLookups,
  useSubmitRequest,
} from './requester/requesterShared.js'
import { bandLabel } from './catalog/sessionModel.js'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import { emptyCopy } from '@/components/feedback/emptyStateCopy.js'

const TITLE = 'New training request'
const PAGE = 20
const STEP_TEXT = Object.freeze({
  who: ['For whom', 'Choose the employee'],
  session: ['Session', 'Pick eligible training'],
  reason: ['Reason', 'Explain the need'],
  review: ['Review & submit', 'Send for approval'],
})

/** Catalog eligibility issues: blocks first, then warnings. */
const issuesOf = (eligibility) => [
  ...(eligibility?.errors ?? []).map((issue) => ({ ...issue, block: true })),
  ...(eligibility?.warnings ?? []).map((issue) => ({ ...issue, block: false })),
]

export default function ThNewRequestPage() {
  return (
    <ThPage title={TITLE} bare>
      <NewRequest />
    </ThPage>
  )
}

function NewRequest() {
  const { me } = useTrainingHub()
  const { can } = usePermissions()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const anyone = can('TRAINING_HUB.REQUESTS:MANAGE')
  const canOthers = me.hasTeam || anyone
  const keys = canOthers ? ['who', 'session', 'reason', 'review'] : ['session', 'reason', 'review']
  const at = (key) => keys.indexOf(key)

  const self = useMemo(
    () => ({
      personId: me.personId,
      name: me.fullName,
      employeeNumber: me.personNumber ?? '',
      position: me.positionName ?? me.jobName ?? '',
    }),
    [me.personId, me.fullName, me.personNumber, me.positionName, me.jobName],
  )
  const [step, setStep] = useState(0)
  const [whoMode, setWhoMode] = useState('me')
  const [picked, setPicked] = useState(null)
  const [sessionId, setSessionId] = useState(() => Number(params.get('session')) || null)
  const [onlyEligible, setOnlyEligible] = useState(true)
  const [q, setQ] = useState('')
  const [shownCount, setShownCount] = useState(PAGE)
  const [reason, setReason] = useState('')
  const [touched, setTouched] = useState(false)
  const [errors, setErrors] = useState({})
  const [focusError, setFocusError] = useState(0)
  const [leaving, setLeaving] = useState(null)
  const action = useAdminAction()
  const submit = useSubmitRequest(action)
  const today = todayIso()
  const query = useDeferredValue(q.trim().toLocaleLowerCase())

  const person = whoMode === 'me' ? self : picked
  const personId = person?.personId ?? null
  const isSelf = personId === me.personId

  const lookups = useLookups()
  const team = useResource(me.hasTeam ? 'training-hub:team' : null, (signal) =>
    trainingHubService.team(signal),
  )
  const catalog = useResource(
    personId ? `training-hub:catalog:${today}:${personId}` : null,
    (signal) => trainingHubService.catalog({ from: today, personId }, signal),
  )
  const chosen = catalog.data?.find((s) => s.id === sessionId) ?? null
  // The catalog says which sessions are open to the person; the eligibility check is the
  // authoritative answer for the chosen one (the server repeats it on submit).
  const eligibility = useResource(
    personId && chosen ? `training-hub:eligibility:${chosen.id}:${personId}` : null,
    (signal) => trainingHubService.eligibility(chosen.id, personId, signal),
  )
  const check = eligibility.data ?? null
  const eligible = Boolean(check?.ok)
  const min = check?.minReason ?? chosen?.eligibility?.minReason ?? DEFAULT_MIN_REASON
  const length = reason.trim().length
  const reasonError = reasonProblem(reason, min, touched)

  const searchTeam = useMemo(() => peopleSearch(team.data ?? []), [team.data])
  const searchAnyone = useMemo(() => peopleSearch(lookups.data?.people ?? []), [lookups.data])

  // `?person=` (Team skills → Nominate) pre-selects that employee once the people lists load.
  // Adjusted during render, not in an effect, so the first painted step already shows them.
  const wanted = Number(params.get('person')) || null
  const [prefilled, setPrefilled] = useState(() => !wanted || !canOthers || wanted === me.personId)
  if (!prefilled) {
    const teamHit = team.data?.find((p) => p.personId === wanted)
    const anyHit = anyone ? lookups.data?.people?.find((p) => p.personId === wanted) : null
    const hit = teamHit ?? anyHit
    const settled = (!me.hasTeam || team.data) && (!anyone || lookups.data)
    if (hit || settled) {
      setPrefilled(true)
      if (hit) {
        setWhoMode(teamHit ? 'team' : 'any')
        setPicked({
          employeeId: hit.personId,
          personId: hit.personId,
          name: hit.fullName,
          employeeNumber: hit.personNumber ?? '',
          position: hit.positionName ?? hit.jobName ?? '',
        })
      }
    }
  }

  const sessions = useMemo(() => {
    const rows = (catalog.data ?? []).filter(
      (s) =>
        (!onlyEligible || s.eligibility?.ok || s.id === sessionId) &&
        (!query ||
          `${s.title} ${s.skillName ?? ''} ${s.provider ?? ''} ${s.trainerName ?? ''}`
            .toLocaleLowerCase()
            .includes(query)),
    )
    return rows
  }, [catalog.data, onlyEligible, query, sessionId])
  const eligibleCount = (catalog.data ?? []).filter((s) => s.eligibility?.ok).length

  const clear = (...names) =>
    setErrors((current) =>
      Object.fromEntries(Object.entries(current).filter(([name]) => !names.includes(name))),
    )
  const chooseMode = (mode) => {
    if (!mode) return
    setWhoMode(mode)
    setPicked(null)
    clear('person')
  }
  const choosePerson = (item) => {
    setPicked(item)
    clear('person')
  }
  const chooseSession = (id) => {
    setSessionId(id)
    clear('session')
  }

  const problemsOf = (key) => {
    if (key === 'who') return person ? {} : { person: 'Choose the employee this request is for.' }
    if (key === 'session') {
      if (!chosen) return { session: 'Choose a training session to continue.' }
      if (!chosen.eligibility?.ok)
        return { session: `${person?.name ?? 'The employee'} cannot request this session.` }
      return {}
    }
    if (key === 'reason') {
      const problem = reasonProblem(reason, min, true)
      return problem ? { reason: problem } : {}
    }
    if (key === 'review') {
      if (eligibility.status === 'loading') return { review: 'Wait for the eligibility check.' }
      if (!eligible) return { review: 'This request does not meet the eligibility rules.' }
    }
    return {}
  }
  const continueStep = () => {
    const found = problemsOf(keys[step])
    setErrors(found)
    if (keys[step] === 'reason') setTouched(true)
    if (!Object.keys(found).length) return true
    setFocusError((value) => value + 1)
    return false
  }
  const final = () => {
    setTouched(true)
    for (const key of keys) {
      const found = problemsOf(key)
      if (Object.keys(found).length) {
        setErrors(found)
        setStep(at(key))
        setFocusError((value) => value + 1)
        return
      }
    }
    submit({ personId, sessionId: chosen.id, reason })
  }

  const doneSteps = keys.map((key) => {
    if (key === 'who') return Boolean(person)
    if (key === 'session') return Boolean(chosen?.eligibility?.ok)
    if (key === 'reason') return length >= min && length <= MAX_REASON
    return false
  })
  const ready = doneSteps.slice(0, -1).every(Boolean) && eligible
  const dirty = Boolean(
    reason.trim() ||
    (sessionId && !params.get('session')) ||
    (picked && picked.personId !== wanted),
  )
  const leave = (path) => (dirty && !action.pending ? setLeaving(path) : navigate(path))
  const progress = doneSteps.filter(Boolean).length + (ready ? 1 : 0)

  return (
    <>
      <RecruitmentShell
        current="th-request"
        flow={false}
        compact
        approval={false}
        breadcrumb={TH_BREADCRUMB}
        title={TITLE}
        subtitle={
          canOthers
            ? 'Request training for yourself or nominate an employee. Approval runs in Workflow Manager V2.'
            : 'Request training for yourself. Approval runs in Workflow Manager V2.'
        }
        tools={[
          { icon: 'clipboard-list', label: 'My requests', onClick: () => leave(TH_PATHS.requests) },
          { icon: 'book-open', label: 'Training catalog', onClick: () => leave(TH_PATHS.catalog) },
          { icon: 'house', label: 'Training Hub', onClick: () => leave(TH_PATHS.dashboard) },
        ]}
        primary={{ label: 'Submit request', icon: 'send', onClick: final, disabled: !ready }}
        pending={action.pending}
        pendingMessage="Submitting your training request"
        feedback={action.feedback}
        onDismissFeedback={() => action.setFeedback(null)}
        focusError={focusError}
        steps={keys.map((key, index) => [
          STEP_TEXT[key][0],
          doneSteps[index] ? 'Done' : STEP_TEXT[key][1],
        ])}
        step={step}
        onStep={setStep}
        doneSteps={doneSteps}
        lockedSteps={lockedStepsOf(doneSteps)}
        onContinue={continueStep}
        finalLabel="Submit request"
        onFinal={final}
        side={
          <RequestCard
            person={person}
            isSelf={isSelf}
            session={chosen}
            check={check}
            checking={eligibility.status === 'loading'}
            progress={progress}
            total={keys.length}
          />
        }
      >
        {keys[step] === 'who' && (
          <>
            <StepHead
              title="Who is this training for?"
              desc="Nominations go through the same approval as your own requests."
            />
            <ChoiceCards
              label="Request for"
              value={whoMode}
              onChange={chooseMode}
              options={[
                {
                  value: 'me',
                  icon: 'user-round',
                  title: 'Myself',
                  desc: [me.fullName, self.position].filter(Boolean).join(' · '),
                },
                ...(me.hasTeam
                  ? [
                      {
                        value: 'team',
                        icon: 'users',
                        title: 'A team member',
                        desc: team.data
                          ? `${team.data.length} people report to you`
                          : 'People who report to you',
                      },
                    ]
                  : []),
                ...(anyone
                  ? [
                      {
                        value: 'any',
                        icon: 'building-2',
                        title: 'Any employee',
                        desc: 'HR: nominate anyone in the directory',
                      },
                    ]
                  : []),
              ]}
            />
            {whoMode !== 'me' && (
              <div className="zrv-hr-grid zrv-hr-mt">
                <EmployeePicker
                  id="th-new-person"
                  label={whoMode === 'team' ? 'Team member' : 'Employee'}
                  required
                  value={picked}
                  error={errors.person}
                  cacheKey={`th-people-${whoMode}`}
                  placeholder="Type a name or employee number…"
                  loading={
                    whoMode === 'team' ? team.status === 'loading' : lookups.status === 'loading'
                  }
                  searchService={whoMode === 'team' ? searchTeam : searchAnyone}
                  onPick={choosePerson}
                />
              </div>
            )}
            {whoMode === 'me' && errors.person && (
              <p className="zrv-auth-field-error" role="alert">
                {errors.person}
              </p>
            )}
          </>
        )}

        {keys[step] === 'session' && (
          <>
            <StepHead
              title="Choose a training session"
              desc={`Upcoming sessions${isSelf ? '' : ` for ${person?.name ?? 'the employee'}`}. Only eligible sessions can be requested.`}
            />
            <div className="th-rq-finder">
              <HrField id="th-new-search" label="Search sessions">
                <input
                  {...fieldProps('th-new-search', {})}
                  type="search"
                  className="ux-input zrv-hr-input"
                  placeholder="Title, skill, provider or trainer"
                  value={q}
                  onChange={(event) => {
                    setQ(event.target.value)
                    setShownCount(PAGE)
                  }}
                />
              </HrField>
              <div className="th-rq-segment" role="group" aria-label="Show sessions">
                {[
                  [true, `Eligible${catalog.data ? ` (${eligibleCount})` : ''}`],
                  [false, `All${catalog.data ? ` (${catalog.data.length})` : ''}`],
                ].map(([value, label]) => (
                  <button
                    key={String(value)}
                    type="button"
                    aria-pressed={onlyEligible === value}
                    onClick={() => {
                      setOnlyEligible(value)
                      setShownCount(PAGE)
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {catalog.status === 'loading' && !catalog.data ? (
              <div className="th-rq-sessions" aria-busy="true" aria-label="Loading sessions">
                {[0, 1, 2].map((n) => (
                  <i key={n} className="zrv-ir-skel th-rq-session-skel" aria-hidden="true" />
                ))}
              </div>
            ) : catalog.status === 'error' ? (
              <div className="zrv-admin-state zrv-admin-state--error" role="alert">
                <p>The training sessions could not be loaded.</p>
                <button type="button" className="btn-secondary" onClick={catalog.reload}>
                  Retry
                </button>
              </div>
            ) : sessions.length ? (
              <>
                <div
                  className={`zrv-hr-radios th-rq-sessions${errors.session ? ' zrv-hr-is-bad' : ''}`}
                  role="radiogroup"
                  aria-label="Training sessions"
                  aria-invalid={errors.session ? true : undefined}
                  aria-describedby={errors.session ? 'th-new-session-error' : undefined}
                >
                  {sessions.slice(0, shownCount).map((s) => (
                    <SessionOption
                      key={s.id}
                      session={s}
                      checked={s.id === sessionId}
                      onPick={chooseSession}
                    />
                  ))}
                </div>
                {sessions.length > shownCount && (
                  <button
                    type="button"
                    className="btn-secondary zrv-hr-btn th-rq-more"
                    onClick={() => setShownCount((value) => value + PAGE)}
                  >
                    Show {Math.min(PAGE, sessions.length - shownCount)} more of{' '}
                    {sessions.length - shownCount}
                  </button>
                )}
              </>
            ) : (
              <EmptyState
                variant="compact"
                {...emptyCopy(
                  query
                    ? 'No session matches this search.'
                    : onlyEligible && catalog.data?.length
                      ? 'No eligible sessions right now. Show all sessions to see why each one is closed.'
                      : 'No upcoming sessions are scheduled.',
                )}
              />
            )}
            {errors.session && (
              <small id="th-new-session-error" className="zrv-auth-field-error" role="alert">
                {errors.session}
              </small>
            )}
          </>
        )}

        {keys[step] === 'reason' && (
          <>
            <StepHead
              title="Why is this training needed?"
              desc="Approvers read this first. Say what the employee will learn and how it will be used in the role."
            />
            <EligibilityBox check={check} status={eligibility.status} />
            <div className="zrv-hr-grid zrv-hr-mt">
              <HrField
                id="th-new-reason"
                label="Business reason"
                required
                wide
                error={errors.reason || reasonError || undefined}
                hint={`At least ${min} characters${chosen?.costSar ? ' · paid session' : ''}.`}
              >
                <textarea
                  {...fieldProps('th-new-reason', { error: errors.reason || reasonError })}
                  className="ux-textarea zrv-hr-input"
                  rows={6}
                  maxLength={MAX_REASON}
                  value={reason}
                  placeholder="For example: needed to run the new filling line safely; the team lead will use it to train two operators."
                  onBlur={() => setTouched(true)}
                  onChange={(event) => {
                    setReason(event.target.value)
                    clear('reason')
                  }}
                />
              </HrField>
            </div>
          </>
        )}

        {keys[step] === 'review' && chosen && (
          <>
            <StepHead
              title="Review and submit"
              desc="Check the request, then send it for approval."
            />
            <EligibilityBox check={check} status={eligibility.status} />
            <Review
              rows={[
                [
                  'For',
                  person
                    ? `${person.name}${isSelf ? ' (you)' : ''}${person.position ? ` · ${person.position}` : ''}`
                    : '',
                  !person,
                ],
                ['Session', chosen.title, false],
                ['Skill', chosen.skillName, !chosen.skillName],
                ['Training dates', fmtRange(chosen.startDate, chosen.endDate), false],
                [
                  'Delivery',
                  [
                    SESSION_TYPE_LABEL[chosen.sessionType],
                    DELIVERY_MODE_LABEL[chosen.deliveryMode],
                    chosen.location,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                  false,
                ],
                ['Cost', fmtSar(chosen.costSar), false],
                ['Business reason', reason.trim(), !reason.trim()],
              ]}
            />
            {errors.review && (
              <p className="zrv-auth-field-error" role="alert">
                {errors.review}
              </p>
            )}
            <p className="zrv-admin-hint zrv-hr-mt">
              Submitting sends the request to Workflow Manager V2. You can follow its approval on My
              requests and withdraw it until the training starts.
            </p>
          </>
        )}
      </RecruitmentShell>
      {leaving && (
        <NewFormDialog
          onConfirm={() => {
            const path = leaving
            setLeaving(null)
            navigate(path)
          }}
          onClose={() => setLeaving(null)}
        />
      )}
    </>
  )
}

/** One session as an HR radio card: facts, seats and why it is closed (if it is). */
function SessionOption({ session: s, checked, onPick }) {
  const ok = Boolean(s.eligibility?.ok)
  const issues = issuesOf(s.eligibility)
  return (
    <label
      className={`zrv-hr-radio th-rq-session${checked ? ' zrv-hr-is-on' : ''}${ok ? '' : ' th-rq-session--closed'}`}
    >
      <input
        type="radio"
        name="th-new-session"
        value={s.id}
        checked={checked}
        disabled={!ok}
        onChange={() => onPick(s.id)}
      />
      <span className="zrv-hr-bubble">
        <OrvexaIcon name={ok ? 'graduation-cap' : 'lock'} size={18} />
      </span>
      <span className="zrv-hr-radio__t">
        <b>{s.title}</b>
        <small>
          {[s.skillName, s.provider, s.trainerName && `Trainer: ${s.trainerName}`]
            .filter(Boolean)
            .join(' · ')}
        </small>
        <span className="th-rq-session__facts">
          <span>
            <OrvexaIcon name="calendar-days" size={13} />
            {fmtRange(s.startDate, s.endDate)}
            {s.startTime ? ` · ${s.startTime}–${s.endTime}` : ''}
          </span>
          <span>
            <OrvexaIcon name="map-pin" size={13} />
            {[DELIVERY_MODE_LABEL[s.deliveryMode], s.location].filter(Boolean).join(' · ') || '—'}
          </span>
          <span>
            <OrvexaIcon name="banknote" size={13} />
            {fmtSar(s.costSar)}
          </span>
          <span>
            <OrvexaIcon name="users" size={13} />
            {s.seatsLeft ? `${s.seatsLeft} of ${s.capacity} seats left` : 'Full · waitlist'}
          </span>
          <span>
            <OrvexaIcon name="gauge" size={13} />
            Level {bandLabel(s)}
          </span>
        </span>
        {s.description && <span className="th-rq-session__about">{s.description}</span>}
        {issues.length > 0 && (
          <ul className="th-rq-issues">
            {issues.map((issue) => (
              <li
                key={`${issue.code}-${issue.message}`}
                className={`th-rq-issue th-rq-issue--${issue.block ? 'block' : 'warn'}`}
              >
                <OrvexaIcon name={issue.block ? 'circle-x' : 'triangle-alert'} size={13} />
                {issue.message}
              </li>
            ))}
          </ul>
        )}
      </span>
    </label>
  )
}

/** The eligibility check of the chosen session for the chosen employee. */
function EligibilityBox({ check, status }) {
  if (status === 'loading')
    return (
      <p className="th-rq-eligibility" role="status">
        <OrvexaIcon name="hourglass" size={15} /> Checking eligibility…
      </p>
    )
  if (status === 'error')
    return (
      <p className="th-rq-eligibility th-rq-eligibility--block" role="alert">
        <OrvexaIcon name="circle-x" size={15} /> Eligibility could not be checked. Try again in a
        moment.
      </p>
    )
  if (!check) return null
  const issues = issuesOf(check)
  return (
    <div
      className={`th-rq-eligibility${check.ok ? ' th-rq-eligibility--ok' : ' th-rq-eligibility--block'}`}
      role={check.ok ? 'status' : 'alert'}
    >
      <b>
        <OrvexaIcon name={check.ok ? 'circle-check' : 'circle-x'} size={15} />
        {check.ok ? 'Eligible for this session' : 'Not eligible for this session'}
      </b>
      {issues.length > 0 && (
        <ul className="th-rq-issues">
          {issues.map((issue) => (
            <li
              key={`${issue.code}-${issue.message}`}
              className={`th-rq-issue th-rq-issue--${issue.block ? 'block' : 'warn'}`}
            >
              <OrvexaIcon name={issue.block ? 'circle-x' : 'triangle-alert'} size={13} />
              {issue.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Side column: the live request card and the completion ring. */
function RequestCard({ person, isSelf, session, check, checking, progress, total }) {
  return (
    <>
      <Tilt aria-label="Training request card">
        <div className="zrv-hr-dark__top">
          <span className="zrv-hr-mono">TR · Draft</span>
          <span className="zrv-hr-dark__status">
            {checking ? 'Checking…' : check ? (check.ok ? 'Eligible' : 'Not eligible') : 'Not sent'}
          </span>
        </div>
        <div className="zrv-hr-dark__who">
          <span className="zrv-hr-dark__av" aria-hidden="true">
            {initials(person?.name)}
          </span>
          <div>
            <h3 className={`zrv-hr-dark__title${person ? '' : ' zrv-hr-is-empty'}`}>
              {person ? `${person.name}${isSelf ? ' (you)' : ''}` : 'Employee'}
            </h3>
            <div className={`zrv-hr-dark__sub${person?.position ? '' : ' zrv-hr-is-empty'}`}>
              {person?.position || 'Position'}
            </div>
          </div>
        </div>
        <div className="zrv-hr-dark__badges">
          <span className={session ? 'zrv-hr-is-solid' : undefined}>
            {session ? session.title : 'Choose a session'}
          </span>
          {session?.skillName && <span>{session.skillName}</span>}
        </div>
        <div className="zrv-hr-dark__grid">
          <div>
            <small>Dates</small>
            <b>{session ? fmtRange(session.startDate, session.endDate) : '—'}</b>
          </div>
          <div>
            <small>Cost</small>
            <b>{session ? fmtSar(session.costSar) : '—'}</b>
          </div>
          <div>
            <small>Type</small>
            <b>{session ? (SESSION_TYPE_LABEL[session.sessionType] ?? '—') : '—'}</b>
          </div>
          <div>
            <small>Seats left</small>
            <b>
              {session ? (session.seatsLeft ?? 0) : '—'}
              {session?.capacity ? <em>/{session.capacity}</em> : null}
            </b>
          </div>
        </div>
      </Tilt>
      <Orbit
        done={progress}
        total={total}
        hint={
          !person
            ? 'Choose the employee.'
            : !session
              ? 'Choose a training session.'
              : check && !check.ok
                ? 'This session is not open to the employee.'
                : progress < total
                  ? 'Add the business reason.'
                  : 'Ready to submit.'
        }
      />
    </>
  )
}
