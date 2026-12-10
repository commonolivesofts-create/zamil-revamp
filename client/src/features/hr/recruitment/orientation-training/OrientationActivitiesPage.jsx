import { useCallback, useEffect, useState } from 'react'
import { Wf2Page } from '@/features/workflow-manager-v2/components/Wf2Ui.jsx'
import { hrRecruitmentServices } from '../shared/hrRecruitmentService.js'
import { businessToday, enDate } from '../shared/hrFormat.js'
import '@/styles/hr-orientation-activities.css'

const service = hrRecruitmentServices.orientations
const TABS = Object.freeze([
  ['PENDING', 'To do'],
  ['DONE', 'Done'],
])
const OUTCOME_LABEL = Object.freeze({
  COMPLETED: 'Completed',
  NOT_COMPLETED: 'Not completed',
  PENDING: 'Pending',
})
const shortTime = (value) => (value ? String(value).slice(0, 5) : '')

/**
 * "My orientation activities": a department head marks each activity assigned to them on an
 * approved orientation schedule as Completed or Not completed (with a reason). The API checks
 * the assignment per activity; the list is empty for anyone with nothing assigned.
 */
export default function OrientationActivitiesPage() {
  const [tab, setTab] = useState('PENDING')
  const [state, setState] = useState({ status: 'loading', items: [] })
  const [reload, setReload] = useState(0)

  useEffect(() => {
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

  const refresh = useCallback(() => setReload((value) => value + 1), [])
  const chooseTab = (value) => {
    if (value === tab) return
    setState({ status: 'loading', items: [] })
    setTab(value)
  }

  return (
    <Wf2Page
      eyebrow="Human resources · Orientation"
      title="Orientation activities"
      description="Activities assigned to you on approved orientation schedules. Record whether each one took place."
    >
      <div className="zrv-oa-tabs" role="tablist" aria-label="Activity state">
        {TABS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className="zrv-oa-tab"
            onClick={() => chooseTab(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {state.status === 'loading' && (
        <p className="zrv-oa-state" role="status">
          Loading activities…
        </p>
      )}
      {state.status === 'error' && (
        <div className="zrv-admin-state zrv-admin-state--error" role="alert">
          <p>{state.error?.message || 'Could not load your activities.'}</p>
          <button type="button" className="btn-secondary" onClick={refresh}>
            Try again
          </button>
        </div>
      )}
      {state.status === 'ready' && state.items.length === 0 && (
        <p className="zrv-oa-state">
          {tab === 'PENDING'
            ? 'You have no orientation activities to sign off.'
            : 'No signed-off activities yet.'}
        </p>
      )}
      {state.status === 'ready' && state.items.length > 0 && (
        <ul className="zrv-oa-list">
          {state.items.map((item) => (
            <ActivityCard
              key={`${item.headerId}:${item.lineId}`}
              item={item}
              editable={tab === 'PENDING'}
              onDone={refresh}
            />
          ))}
        </ul>
      )}
    </Wf2Page>
  )
}

function ActivityCard({ item, editable, onDone }) {
  const [remarks, setRemarks] = useState(item.activityRemarks ?? '')
  const [saving, setSaving] = useState('')
  const [error, setError] = useState('')
  const notStarted = Boolean(item.fromDate && item.fromDate > businessToday())
  const reasonId = `oa-reason-${item.headerId}-${item.lineId}`

  const record = async (outcome) => {
    if (saving) return
    if (outcome === 'NOT_COMPLETED' && !remarks.trim()) {
      setError('Give a reason when the activity did not take place.')
      return
    }
    setError('')
    setSaving(outcome)
    try {
      await service.recordActivityOutcome(item.headerId, item.lineId, {
        outcome,
        remarks: remarks.trim(),
      })
      onDone()
    } catch (problem) {
      setError(problem?.message || 'Could not save the outcome. Try again.')
      setSaving('')
    }
  }

  const when = [
    item.fromDate && enDate(item.fromDate),
    item.toDate && item.toDate !== item.fromDate && `to ${enDate(item.toDate)}`,
    item.timeFrom && `${shortTime(item.timeFrom)}–${shortTime(item.timeTo)}`,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <li className="zrv-oa-card">
      <div className="zrv-oa-card__main">
        <h2 className="zrv-oa-card__title">{item.activity}</h2>
        <p className="zrv-oa-card__who">
          {item.empname} · #{item.empNo}
          {item.position ? ` · ${item.position}` : ''}
        </p>
        <p className="zrv-oa-card__meta">
          {when || 'No date set'}
          {item.reference ? ` · ${item.reference}` : ''}
        </p>
        {item.remarks && <p className="zrv-oa-card__meta">Note: {item.remarks}</p>}
      </div>

      {editable ? (
        <div className="zrv-oa-card__act">
          <label htmlFor={reasonId} className="zrv-oa-card__label">
            Remarks (required if not completed)
          </label>
          <textarea
            id={reasonId}
            rows={2}
            maxLength={1000}
            value={remarks}
            onChange={(event) => setRemarks(event.target.value)}
            disabled={Boolean(saving)}
          />
          {notStarted && <p className="zrv-oa-card__meta">Starts on {enDate(item.fromDate)}.</p>}
          {error && (
            <p className="zrv-oa-card__error" role="alert">
              {error}
            </p>
          )}
          <div className="zrv-oa-card__buttons">
            <button
              type="button"
              className="btn-primary"
              onClick={() => record('COMPLETED')}
              disabled={Boolean(saving) || notStarted}
            >
              {saving === 'COMPLETED' ? 'Saving…' : 'Completed'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => record('NOT_COMPLETED')}
              disabled={Boolean(saving) || notStarted}
            >
              {saving === 'NOT_COMPLETED' ? 'Saving…' : 'Not completed'}
            </button>
          </div>
        </div>
      ) : (
        <div className="zrv-oa-card__act">
          <span
            className={`zrv-oa-badge zrv-oa-badge--${String(item.activityStatus).toLowerCase()}`}
          >
            {OUTCOME_LABEL[item.activityStatus] ?? item.activityStatus}
          </span>
          {item.activityRemarks && <p className="zrv-oa-card__meta">{item.activityRemarks}</p>}
        </div>
      )}
    </li>
  )
}
