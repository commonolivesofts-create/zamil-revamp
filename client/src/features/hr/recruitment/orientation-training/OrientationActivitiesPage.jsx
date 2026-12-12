import { useCallback, useEffect, useState } from 'react'
import { Wf2Page } from '@/features/workflow-manager-v2/components/Wf2Ui.jsx'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { SECURITY_ACTIONS } from '@/features/security-administration/securityActions.js'
import { HR_RECRUITMENT_ACTIONS } from '../shared/hrRecruitmentActions.js'
import { hrRecruitmentServices } from '../shared/hrRecruitmentService.js'
import { businessToday, enDate, initials } from '../shared/hrFormat.js'
import { SearchableLookup } from '../shared/components/RecruitmentInputs.jsx'
import OrientationActivityPermissions from './OrientationActivityPermissions.jsx'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-orientation-activities.css'

const service = hrRecruitmentServices.orientations
const TABS = Object.freeze([
  ['PENDING', 'To do', 'circle-dashed'],
  ['DONE', 'Done', 'circle-check'],
])
const OUTCOME_LABEL = Object.freeze({
  COMPLETED: 'Completed',
  NOT_COMPLETED: 'Not completed',
  PENDING: 'Pending',
})
const STATUS_ICON = Object.freeze({
  COMPLETED: 'circle-check',
  NOT_COMPLETED: 'circle-x',
  PENDING: 'circle-dashed',
  UPCOMING: 'calendar-clock',
})
const shortTime = (value) => (/^\d{2}:\d{2}/.test(value ?? '') ? value.slice(0, 5) : '')

const scheduleDates = (item) => {
  const from = item.fromDate ? enDate(item.fromDate) : ''
  const to = item.toDate && item.toDate !== item.fromDate ? enDate(item.toDate) : ''
  if (from && to) return `${from} – ${to}`
  return from || to || 'Date not set'
}

const scheduleTime = (item) => {
  const from = shortTime(item.timeFrom)
  const to = shortTime(item.timeTo)
  if (from && to) return `${from} – ${to}`
  return from || to || 'Time not set'
}

const recordedOn = (value) => {
  if (typeof value !== 'string') return ''
  const date = enDate(value.slice(0, 10))
  const time = value.slice(11, 16)
  return [date, /^\d{2}:\d{2}$/.test(time) ? time : ''].filter(Boolean).join(' · ')
}

/**
 * "My orientation activities": a department head marks each activity assigned to them on an
 * approved orientation schedule as Completed or Not completed (with a reason). The API checks
 * the assignment per activity; the list is empty for anyone with nothing assigned.
 */
export default function OrientationActivitiesPage() {
  const permissions = usePermissions()
  const canComplete = permissions.can(HR_RECRUITMENT_ACTIONS.ORIENTATION_ACTIVITY_COMPLETE)
  const canSchedule = permissions.can(HR_RECRUITMENT_ACTIONS.ORIENTATION_ACTIVITY_SCHEDULE)
  const canAssign = permissions.can(HR_RECRUITMENT_ACTIONS.ORIENTATION_ACTIVITY_ASSIGN)
  const adminMfaOk = !permissions.adminMfaRequired || permissions.mfaVerified
  const canManagePermissions =
    adminMfaOk &&
    (permissions.can(SECURITY_ACTIONS.PERMISSION_CATALOG_VIEW) ||
      (permissions.can(SECURITY_ACTIONS.ROLES_VIEW) &&
        permissions.can(SECURITY_ACTIONS.ROLE_PERMISSIONS_VIEW)) ||
      (permissions.can(SECURITY_ACTIONS.USER_ACCOUNTS_VIEW) &&
        permissions.can(SECURITY_ACTIONS.USER_PERMISSION_OVERRIDES_VIEW)))
  const tabs = canManagePermissions
    ? [...TABS, ['PERMISSIONS', 'Permissions', 'shield-check']]
    : TABS

  const [tab, setTab] = useState('PENDING')
  const [state, setState] = useState({ status: 'loading', items: [] })
  const [reload, setReload] = useState(0)
  const [trainersState, setTrainersState] = useState({ status: 'idle', items: [], error: '' })

  useEffect(() => {
    if (tab !== 'PENDING' && tab !== 'DONE') return undefined
    const controller = new AbortController()
    service
      .myActivities(tab, { signal: controller.signal })
      .then((items) => {
        if (!controller.signal.aborted) setState({ status: 'ready', items })
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ status: 'error', items: [], error })
      })
    return () => controller.abort()
  }, [tab, reload])

  const loadTrainers = useCallback(async (force = false) => {
    setTrainersState((current) => {
      if (!force && (current.status === 'loading' || current.status === 'ready')) return current
      return { status: 'loading', items: current.items, error: '' }
    })
    try {
      const items = await service.activityTrainers()
      setTrainersState({ status: 'ready', items, error: '' })
    } catch (problem) {
      setTrainersState({
        status: 'error',
        items: [],
        error: problem?.message || 'Could not load trainers. Try again.',
      })
    }
  }, [])

  const refresh = useCallback(() => {
    setState({ status: 'loading', items: [] })
    setReload((value) => value + 1)
  }, [])
  const chooseTab = (value) => {
    if (value === tab) return
    if (value === 'PENDING' || value === 'DONE') {
      setState({ status: 'loading', items: [] })
    }
    setTab(value)
  }

  return (
    <Wf2Page
      eyebrow="Human resources · Orientation"
      title="Orientation activities"
      description="Activities assigned to you on approved orientation schedules. Record whether each one took place."
      actions={
        <div className="zrv-oa-tabs" role="group" aria-label="Show activity outcomes">
          {tabs.map(([value, label, icon]) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              className="zrv-oa-tab"
              onClick={() => chooseTab(value)}
            >
              <OrvexaIcon name={icon} size={16} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      }
    >
      <div className="zrv-oa-content">
        {tab === 'PERMISSIONS' && canManagePermissions ? (
          <OrientationActivityPermissions permissions={permissions} />
        ) : (
          <>
            {state.status === 'ready' && state.items.length > 0 && (
              <p className="zrv-oa-count" aria-live="polite">
                Showing <strong>{state.items.length}</strong>{' '}
                {tab === 'PENDING'
                  ? state.items.length === 1
                    ? 'activity'
                    : 'activities'
                  : state.items.length === 1
                    ? 'outcome'
                    : 'outcomes'}{' '}
                in this view
              </p>
            )}

            <div className="zrv-oa-results" aria-busy={state.status === 'loading'}>
              {state.status === 'loading' && <ActivityLoading />}
              {state.status === 'error' && (
                <div className="zrv-oa-state zrv-oa-state--error" role="alert">
                  <span className="zrv-oa-state__icon" aria-hidden="true">
                    <OrvexaIcon name="triangle-alert" size={22} />
                  </span>
                  <div className="zrv-oa-state__copy">
                    <h3>Activities could not be loaded</h3>
                    <p>{state.error?.message || 'Check your connection and try again.'}</p>
                  </div>
                  <button type="button" className="btn-secondary" onClick={refresh}>
                    Try again
                  </button>
                </div>
              )}
              {state.status === 'ready' && state.items.length === 0 && (
                <div className="zrv-oa-state zrv-oa-state--empty">
                  <span className="zrv-oa-state__icon" aria-hidden="true">
                    <OrvexaIcon
                      name={tab === 'PENDING' ? 'clipboard-check' : 'circle-check'}
                      size={24}
                    />
                  </span>
                  <div className="zrv-oa-state__copy">
                    <h3>
                      {tab === 'PENDING' ? "You're all caught up" : 'No outcomes recorded yet'}
                    </h3>
                    <p>
                      {tab === 'PENDING'
                        ? 'There are no orientation activities waiting for your sign-off.'
                        : 'Activities you sign off will appear here for reference.'}
                    </p>
                  </div>
                </div>
              )}
              {state.status === 'ready' && state.items.length > 0 && (
                <ul
                  className="zrv-oa-list"
                  aria-label={tab === 'PENDING' ? 'Activities to do' : 'Recorded outcomes'}
                >
                  {state.items.map((item) => (
                    <ActivityCard
                      key={`${item.headerId}:${item.lineId}`}
                      item={item}
                      editable={tab === 'PENDING'}
                      canComplete={canComplete}
                      canSchedule={canSchedule}
                      canAssign={canAssign}
                      trainersState={trainersState}
                      onNeedTrainers={loadTrainers}
                      onDone={refresh}
                    />
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </Wf2Page>
  )
}

function ActivityLoading() {
  return (
    <div className="zrv-oa-loading" role="status">
      <span className="sr-only">Loading orientation activities…</span>
      {[0, 1].map((item) => (
        <div className="zrv-oa-skeleton" aria-hidden="true" key={item}>
          <div className="zrv-oa-skeleton__main">
            <span />
            <span />
            <span />
          </div>
          <div className="zrv-oa-skeleton__action">
            <span />
            <span />
          </div>
        </div>
      ))}
    </div>
  )
}

function ActivityCard({
  item,
  editable,
  canComplete,
  canSchedule,
  canAssign,
  trainersState,
  onNeedTrainers,
  onDone,
}) {
  const today = businessToday()
  const initialFromDate = item.fromDate && item.fromDate >= today ? item.fromDate : today
  const initialToDate =
    item.toDate && item.toDate >= initialFromDate ? item.toDate : initialFromDate
  const [remarks, setRemarks] = useState(item.activityRemarks ?? '')
  const [saving, setSaving] = useState('')
  const [validationError, setValidationError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [mode, setMode] = useState('outcome')
  const [nextFromDate, setNextFromDate] = useState(initialFromDate)
  const [nextToDate, setNextToDate] = useState(initialToDate)
  const [postponeNote, setPostponeNote] = useState('')
  const [dateError, setDateError] = useState('')
  const [delegateEmpNo, setDelegateEmpNo] = useState('')
  const [delegateNote, setDelegateNote] = useState('')
  const [delegateError, setDelegateError] = useState('')
  const notStarted = Boolean(item.fromDate && item.fromDate > today)
  const reasonId = `oa-reason-${item.headerId}-${item.lineId}`
  const remarksHelpId = `${reasonId}-help`
  const validationErrorId = `${reasonId}-error`
  const fromDateId = `${reasonId}-from-date`
  const toDateId = `${reasonId}-to-date`
  const postponeNoteId = `${reasonId}-postpone-note`
  const dateErrorId = `${reasonId}-date-error`
  const trainerSelectId = `${reasonId}-trainer`
  const delegateNoteId = `${reasonId}-delegate-note`
  const delegateErrorId = `${reasonId}-delegate-error`
  const actionTime = recordedOn(item.actedAt)
  const status = editable
    ? notStarted
      ? 'UPCOMING'
      : 'PENDING'
    : String(item.activityStatus ?? 'PENDING')

  const record = async (outcome) => {
    if (saving) return
    setSaveError('')
    if (outcome === 'NOT_COMPLETED' && !remarks.trim()) {
      setValidationError('Give a reason when the activity did not take place.')
      return
    }
    setValidationError('')
    setSaving(outcome)
    try {
      await service.recordActivityOutcome(item.headerId, item.lineId, {
        outcome,
        remarks: remarks.trim(),
      })
      onDone()
    } catch (problem) {
      setSaveError(problem?.message || 'Could not save the outcome. Try again.')
      setSaving('')
    }
  }

  const openReschedule = () => {
    setNextFromDate(initialFromDate)
    setNextToDate(initialToDate)
    setPostponeNote('')
    setDateError('')
    setSaveError('')
    setMode('reschedule')
  }

  const reschedule = async () => {
    if (saving) return
    setSaveError('')
    if (!nextFromDate) {
      setDateError('Choose a new date for this activity.')
      return
    }
    if (nextFromDate < today) {
      setDateError('New date must be today or a future date.')
      return
    }
    if (nextToDate && nextToDate < nextFromDate) {
      setDateError('To date must be on or after From date.')
      return
    }
    setDateError('')
    setSaving('RESCHEDULE')
    try {
      await service.rescheduleActivity(item.headerId, item.lineId, {
        fromDate: nextFromDate,
        toDate: nextToDate || nextFromDate,
        remarks: postponeNote.trim(),
      })
      onDone()
    } catch (problem) {
      setSaveError(problem?.message || 'Could not postpone the activity. Try again.')
      setSaving('')
    }
  }

  const openDelegate = () => {
    setDelegateEmpNo('')
    setDelegateNote('')
    setDelegateError('')
    setSaveError('')
    setMode('delegate')
    onNeedTrainers()
  }

  const candidateTrainers = trainersState.items.filter(
    (trainer) => String(trainer.empNo) !== String(item.departmentHeadEmpNo ?? ''),
  )

  const delegate = async () => {
    if (saving) return
    setSaveError('')
    if (!delegateEmpNo) {
      setDelegateError('Choose another trainer to delegate this activity to.')
      return
    }
    setDelegateError('')
    setSaving('DELEGATE')
    try {
      await service.delegateActivity(item.headerId, item.lineId, {
        trainerEmpNo: delegateEmpNo,
        remarks: delegateNote.trim(),
      })
      onDone()
    } catch (problem) {
      setSaveError(problem?.message || 'Could not delegate the activity. Try again.')
      setSaving('')
    }
  }

  const statusLabel = status === 'UPCOMING' ? 'Upcoming' : (OUTCOME_LABEL[status] ?? status)

  return (
    <li className="zrv-oa-card">
      <article className="zrv-oa-card__layout" aria-labelledby={`${reasonId}-activity`}>
        <div className="zrv-oa-card__main">
          <header className="zrv-oa-card__head">
            <span className="zrv-oa-card__activity-icon" aria-hidden="true">
              <OrvexaIcon name="building-2" size={19} />
            </span>
            <h3 className="zrv-oa-card__title" id={`${reasonId}-activity`}>
              {item.activity || 'Department activity'}
            </h3>
            <span className={`zrv-oa-badge zrv-oa-badge--${status.toLowerCase()}`}>
              <OrvexaIcon name={STATUS_ICON[status] ?? 'circle-dashed'} size={14} />
              {statusLabel}
            </span>
          </header>

          <div className="zrv-oa-person">
            <span className="zrv-oa-person__avatar" aria-hidden="true">
              {item.empname ? initials(item.empname) : <OrvexaIcon name="user-round" size={18} />}
            </span>
            <div className="zrv-oa-person__identity">
              <strong>{item.empname || 'New hire'}</strong>
              <span>
                Employee {item.empNo ? `#${item.empNo}` : 'number unavailable'}
                {item.position ? ` · ${item.position}` : ''}
              </span>
            </div>
          </div>

          <dl className="zrv-oa-facts">
            {item.reference && (
              <div>
                <dt>Orientation reference</dt>
                <dd>
                  <OrvexaIcon name="id-card" size={15} />
                  <span>{item.reference}</span>
                </dd>
              </div>
            )}
            <div>
              <dt>Schedule dates</dt>
              <dd>
                <OrvexaIcon name="calendar-days" size={15} />
                <span>{scheduleDates(item)}</span>
              </dd>
            </div>
            <div>
              <dt>Session time</dt>
              <dd>
                <OrvexaIcon name="clock-3" size={15} />
                <span>{scheduleTime(item)}</span>
              </dd>
            </div>
          </dl>

          {item.remarks && (
            <div className="zrv-oa-note">
              <OrvexaIcon name="message-square" size={16} />
              <p>
                <strong>Schedule note</strong>
                <span>{item.remarks}</span>
              </p>
            </div>
          )}
        </div>

        <section
          className={`zrv-oa-card__action${editable ? '' : ' zrv-oa-card__action--recorded'}`}
          aria-label={editable ? 'Record activity outcome' : 'Recorded activity outcome'}
        >
          {editable ? (
            mode === 'reschedule' ? (
              <>
                <div className="zrv-oa-action__head">
                  <OrvexaIcon name="calendar-clock" size={18} />
                  <h4>Postpone / Reschedule</h4>
                </div>
                <p className="zrv-oa-action__help">
                  Select a new date (today or later) for this activity.
                </p>
                <div className="zrv-oa-reschedule__dates">
                  <label htmlFor={fromDateId} className="zrv-oa-reschedule__field">
                    <span>New from date</span>
                    <input
                      id={fromDateId}
                      type="date"
                      min={today}
                      value={nextFromDate}
                      onChange={(event) => {
                        const value = event.target.value
                        setNextFromDate(value)
                        if (!nextToDate || nextToDate < value) setNextToDate(value)
                        setDateError('')
                      }}
                      disabled={Boolean(saving)}
                      aria-invalid={dateError ? 'true' : undefined}
                      aria-describedby={dateError ? dateErrorId : undefined}
                    />
                  </label>
                  <label htmlFor={toDateId} className="zrv-oa-reschedule__field">
                    <span>New to date</span>
                    <input
                      id={toDateId}
                      type="date"
                      min={nextFromDate || today}
                      value={nextToDate}
                      onChange={(event) => {
                        setNextToDate(event.target.value)
                        setDateError('')
                      }}
                      disabled={Boolean(saving)}
                      aria-invalid={dateError ? 'true' : undefined}
                      aria-describedby={dateError ? dateErrorId : undefined}
                    />
                  </label>
                </div>
                <label htmlFor={postponeNoteId} className="zrv-oa-card__label">
                  Reschedule note
                  <span>Optional · {postponeNote.length}/1000</span>
                </label>
                <textarea
                  id={postponeNoteId}
                  rows={2}
                  maxLength={1000}
                  placeholder="Optional reason for postponing this activity."
                  value={postponeNote}
                  onChange={(event) => setPostponeNote(event.target.value)}
                  disabled={Boolean(saving)}
                />
                {dateError && (
                  <p id={dateErrorId} className="zrv-oa-card__error" role="alert">
                    {dateError}
                  </p>
                )}
                {saveError && (
                  <p className="zrv-oa-card__error" role="alert">
                    {saveError}
                  </p>
                )}
                <div className="zrv-oa-card__buttons">
                  <button
                    type="button"
                    className="btn-primary zrv-oa-button"
                    onClick={reschedule}
                    disabled={Boolean(saving)}
                  >
                    {saving === 'RESCHEDULE' ? 'Saving…' : 'Save new date'}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary zrv-oa-button"
                    onClick={() => {
                      setMode('outcome')
                      setDateError('')
                      setSaveError('')
                    }}
                    disabled={Boolean(saving)}
                  >
                    Cancel
                  </button>
                </div>
              </>
            ) : mode === 'delegate' ? (
              <>
                <div className="zrv-oa-action__head">
                  <OrvexaIcon name="user-check" size={18} />
                  <h4>Delegate trainer</h4>
                </div>
                <p className="zrv-oa-action__help">
                  Assign this activity to another trainer if you are unavailable.
                </p>
                {trainersState.status === 'error' ? (
                  <div className="zrv-oa-delegate__error">
                    <p className="zrv-oa-card__error" role="alert">
                      {trainersState.error}
                    </p>
                    <button
                      type="button"
                      className="btn-secondary zrv-oa-button"
                      onClick={() => onNeedTrainers(true)}
                      disabled={Boolean(saving)}
                    >
                      Reload trainers
                    </button>
                  </div>
                ) : (
                  <div className="zrv-oa-delegate__picker">
                    <label htmlFor={trainerSelectId} className="zrv-oa-card__label">
                      New trainer
                      <span>
                        {trainersState.status === 'loading'
                          ? 'Loading…'
                          : `${candidateTrainers.length} available`}
                      </span>
                    </label>
                    <SearchableLookup
                      id={trainerSelectId}
                      value={delegateEmpNo}
                      options={candidateTrainers.map((trainer) => ({
                        code: trainer.empNo,
                        name: trainer.fullName,
                        description: trainer.empNo,
                      }))}
                      error={delegateError}
                      loading={trainersState.status === 'loading'}
                      loadingLabel="Loading trainers…"
                      describedBy={delegateError ? delegateErrorId : undefined}
                      placeholder="Search or choose a trainer…"
                      noResults="No matching trainers"
                      disabled={Boolean(saving)}
                      onChange={(option) => {
                        setDelegateEmpNo(option.code)
                        setDelegateError('')
                      }}
                      onClear={() => {
                        setDelegateEmpNo('')
                        setDelegateError('')
                      }}
                    />
                  </div>
                )}
                <label htmlFor={delegateNoteId} className="zrv-oa-card__label">
                  Delegation note
                  <span>Optional · {delegateNote.length}/1000</span>
                </label>
                <textarea
                  id={delegateNoteId}
                  rows={2}
                  maxLength={1000}
                  placeholder="Optional reason for delegating this activity."
                  value={delegateNote}
                  onChange={(event) => setDelegateNote(event.target.value)}
                  disabled={Boolean(saving)}
                />
                {delegateError && (
                  <p id={delegateErrorId} className="zrv-oa-card__error" role="alert">
                    {delegateError}
                  </p>
                )}
                {saveError && (
                  <p className="zrv-oa-card__error" role="alert">
                    {saveError}
                  </p>
                )}
                <div className="zrv-oa-card__buttons">
                  <button
                    type="button"
                    className="btn-primary zrv-oa-button"
                    onClick={delegate}
                    disabled={
                      Boolean(saving) ||
                      trainersState.status === 'loading' ||
                      trainersState.status === 'error'
                    }
                  >
                    {saving === 'DELEGATE' ? 'Delegating…' : 'Delegate activity'}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary zrv-oa-button"
                    onClick={() => {
                      setMode('outcome')
                      setDelegateError('')
                      setSaveError('')
                    }}
                    disabled={Boolean(saving)}
                  >
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <>
                {canComplete ? (
                  <>
                    <div className="zrv-oa-action__head">
                      <OrvexaIcon name="clipboard-check" size={18} />
                      <h4>Record outcome</h4>
                    </div>
                    <p className="zrv-oa-action__help">
                      Confirm whether this department session took place.
                    </p>
                    {notStarted && (
                      <p className="zrv-oa-upcoming" role="note">
                        Available from {enDate(item.fromDate)}. You can record the outcome on or
                        after this date.
                      </p>
                    )}
                    <label htmlFor={reasonId} className="zrv-oa-card__label">
                      Outcome remarks
                      <span id={remarksHelpId}>
                        Required if not completed · {remarks.length}/1000
                      </span>
                    </label>
                    <textarea
                      id={reasonId}
                      rows={3}
                      maxLength={1000}
                      placeholder="Add a reason if the session did not take place."
                      value={remarks}
                      onChange={(event) => {
                        setRemarks(event.target.value)
                        setValidationError('')
                      }}
                      disabled={Boolean(saving) || notStarted}
                      aria-invalid={validationError ? 'true' : undefined}
                      aria-describedby={
                        validationError ? `${remarksHelpId} ${validationErrorId}` : remarksHelpId
                      }
                    />
                    {validationError && (
                      <p id={validationErrorId} className="zrv-oa-card__error" role="alert">
                        {validationError}
                      </p>
                    )}
                    {saveError && (
                      <p className="zrv-oa-card__error" role="alert">
                        {saveError}
                      </p>
                    )}
                    <div className="zrv-oa-card__buttons">
                      <button
                        type="button"
                        className="btn-primary zrv-oa-button"
                        onClick={() => record('COMPLETED')}
                        disabled={Boolean(saving) || notStarted}
                      >
                        {saving === 'COMPLETED' ? 'Saving…' : 'Mark completed'}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary zrv-oa-button zrv-oa-button--not-completed"
                        onClick={() => record('NOT_COMPLETED')}
                        disabled={Boolean(saving) || notStarted}
                      >
                        {saving === 'NOT_COMPLETED' ? 'Saving…' : 'Not completed'}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="zrv-oa-action__readonly">
                    <div className="zrv-oa-action__head">
                      <OrvexaIcon name="lock" size={18} />
                      <h4>{canSchedule || canAssign ? 'Manage activity' : 'Read-only access'}</h4>
                    </div>
                    <p className="zrv-oa-action__help">
                      {canSchedule || canAssign
                        ? 'You can reschedule or delegate this activity, but recording outcomes requires the Complete permission.'
                        : 'You do not have permission to record outcomes, reschedule, or delegate activities.'}
                    </p>
                  </div>
                )}
                {(canSchedule || canAssign) && (
                  <div className="zrv-oa-card__secondary-actions">
                    {canSchedule && (
                      <button
                        type="button"
                        className="btn-secondary zrv-oa-button zrv-oa-button--reschedule"
                        onClick={openReschedule}
                        disabled={Boolean(saving)}
                      >
                        <OrvexaIcon name="calendar-clock" size={15} />
                        Postpone / Reschedule
                      </button>
                    )}
                    {canAssign && (
                      <button
                        type="button"
                        className="btn-secondary zrv-oa-button zrv-oa-button--delegate"
                        onClick={openDelegate}
                        disabled={Boolean(saving)}
                      >
                        <OrvexaIcon name="user-check" size={15} />
                        Delegate trainer
                      </button>
                    )}
                  </div>
                )}
              </>
            )
          ) : (
            <>
              <div className="zrv-oa-action__head">
                <OrvexaIcon name={STATUS_ICON[status] ?? 'clipboard-list'} size={18} />
                <h4>Outcome recorded</h4>
              </div>
              {actionTime && <p className="zrv-oa-recorded">Recorded {actionTime}</p>}
              {item.activityRemarks ? (
                <div className="zrv-oa-outcome-note">
                  <span>{status === 'NOT_COMPLETED' ? 'Reason' : 'Outcome note'}</span>
                  <p>{item.activityRemarks}</p>
                </div>
              ) : (
                <p className="zrv-oa-action__help">No outcome remarks were entered.</p>
              )}
            </>
          )}
        </section>
      </article>
    </li>
  )
}
