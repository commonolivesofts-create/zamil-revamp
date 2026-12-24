import { useId, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Feedback, ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { useTrainingHub } from '../../TrainingHubContext.js'
import { fmtDate, todayIso } from '../../thFormat.js'
import { trainingHubService } from '../../trainingHubService.js'
import PersonSelect from './PersonSelect.jsx'
import { StatusPill, ThState } from './deliveryKit.jsx'
import { initialsOf } from './initials.js'

/**
 * Add and cancel approval delegations. `forOthers` (TRAINING_HUB.DELEGATIONS:MANAGE) lists every
 * delegation and lets the caller choose the approver who is away; otherwise the caller delegates
 * their own approvals.
 * @param {{ forOthers?: boolean, onChanged?: () => void }} props
 */
export default function DelegationPanel({ forOthers = false, onChanged }) {
  const { me } = useTrainingHub()
  const uid = useId()
  const list = useResource(`training-hub:delegations:${forOthers ? 'all' : 'mine'}`, (signal) =>
    trainingHubService.delegations(forOthers, signal),
  )
  const action = useAdminAction()
  const [from, setFrom] = useState(forOthers ? null : me.personId)
  const [to, setTo] = useState(null)
  const [start, setStart] = useState(todayIso)
  const [end, setEnd] = useState(todayIso)
  const [reason, setReason] = useState('')
  const today = todayIso()
  const rangeError =
    start && end && end < start ? 'The end date must be on or after the start.' : ''

  const add = async (event) => {
    event.preventDefault()
    if (rangeError) return
    const outcome = await action.run(
      () =>
        trainingHubService.createDelegation({
          fromPersonId: from ?? undefined,
          toPersonId: to,
          startDate: start,
          endDate: end,
          reason: reason.trim(),
        }),
      { success: 'Delegation saved.' },
    )
    if (outcome.status === 'success') {
      setTo(null)
      setReason('')
    }
    if (outcome.status === 'success' || outcome.status === 'unknown') {
      list.reload()
      onChanged?.()
    }
  }

  const cancel = async (delegation) => {
    const outcome = await action.run(() => trainingHubService.endDelegation(delegation.id), {
      success: 'Delegation cancelled.',
    })
    if (outcome.status === 'success' || outcome.status === 'unknown') {
      list.reload()
      onChanged?.()
    }
  }

  return (
    <div className="th-ds-work">
      <form className="th-ds-form" onSubmit={add} noValidate>
        <div className="zrv-hr-grid zrv-hr-is-4">
          {forOthers && (
            <HrField id={`${uid}-from`} label="Approver who is away" required>
              <PersonSelect id={`${uid}-from`} value={from} onChange={setFrom} />
            </HrField>
          )}
          <HrField id={`${uid}-to`} label="Delegate to" required>
            <PersonSelect
              id={`${uid}-to`}
              value={to}
              onChange={setTo}
              exclude={from ? [from] : []}
            />
          </HrField>
          <HrField id={`${uid}-start`} label="From" required>
            <input
              id={`${uid}-start`}
              type="date"
              className="ux-input zrv-hr-input"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </HrField>
          <HrField id={`${uid}-end`} label="To" required error={rangeError}>
            <input
              id={`${uid}-end`}
              type="date"
              className="ux-input zrv-hr-input"
              min={start || undefined}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </HrField>
          <HrField id={`${uid}-reason`} label="Reason" wide lengthUnit="chars">
            <input
              id={`${uid}-reason`}
              className="ux-input zrv-hr-input"
              value={reason}
              maxLength={300}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Annual leave, business trip…"
            />
          </HrField>
        </div>
        <div className="th-ds-actions">
          <button
            type="submit"
            className="btn-primary zrv-hr-btn"
            disabled={action.pending || !to || !from || !start || !end || Boolean(rangeError)}
          >
            <OrvexaIcon name="plus" size={16} /> {action.pending ? 'Saving…' : 'Add delegation'}
          </button>
        </div>
      </form>
      <Feedback feedback={action.feedback} onDismiss={() => action.setFeedback(null)} />
      <ResourceState
        resource={list}
        label="delegations"
        loadingVariant="list"
        isEmpty={() => false}
      >
        {(rows) =>
          rows.length ? (
            <ul className="th-ds-delegations" aria-label="Delegations">
              {rows.map((d) => (
                <li key={d.id}>
                  <span className="th-ds-person__av" aria-hidden="true">
                    {initialsOf(d.toName)}
                  </span>
                  <span className="th-ds-cell">
                    <b>
                      {d.fromName} <span className="th-ds-muted">→</span> {d.toName}
                    </b>
                    <small>
                      {fmtDate(d.startDate)} – {fmtDate(d.endDate)}
                      {d.reason ? ` · ${d.reason}` : ''}
                    </small>
                  </span>
                  {d.active ? (
                    <StatusPill tone="ok">Active</StatusPill>
                  ) : d.startDate > today ? (
                    <StatusPill tone="warn">Scheduled</StatusPill>
                  ) : (
                    <StatusPill tone="muted">Ended</StatusPill>
                  )}
                  {(d.active || d.startDate > today) && (
                    <button
                      type="button"
                      className="btn-secondary zrv-hr-btn"
                      disabled={action.pending}
                      onClick={() => cancel(d)}
                    >
                      Cancel
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <ThState icon="user-check" title="No delegations">
              Add one above when an approver will be away; requests then reach the delegate.
            </ThState>
          )
        }
      </ResourceState>
    </div>
  )
}
