// New / edit session form and the cancel-session confirmation, in the HR form style
// (HrField inputs in the zrv-hr grid), opened from the Sessions report.
import { useId, useState } from 'react'
import {
  ConfirmDialog,
  Dialog,
  DialogActions,
  Feedback,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction } from '@/features/security-administration/useAdminData.js'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { DELIVERY_MODE_LABEL } from '../../thFormat.js'
import { trainingHubService } from '../../trainingHubService.js'
import PersonSelect from '../delivery/PersonSelect.jsx'
import { HrLayer } from './SessionBits.jsx'

const LEVELS = Object.freeze([0, 1, 2, 3, 4])
const MIN_CANCEL_REASON = 5
const NEW_SESSION = Object.freeze({
  title: '',
  skillId: 0,
  sessionType: 'INTERNAL',
  trainerPersonId: null,
  provider: '',
  startDate: '',
  endDate: '',
  startTime: '09:00',
  endTime: '13:00',
  capacity: 12,
  externalSeats: 0,
  bandFrom: 0,
  bandTo: 2,
  costSar: 0,
  location: '',
  deliveryMode: 'IN_PERSON',
  description: '',
})

const toInput = (s) =>
  s
    ? Object.fromEntries(Object.keys(NEW_SESSION).map((key) => [key, s[key] ?? NEW_SESSION[key]]))
    : { ...NEW_SESSION }

/** Field problems of a session draft, { field: message }. */
function problemsOf(v) {
  const found = {}
  if (v.title.trim().length < 3) found.title = 'Enter a session title (at least 3 characters).'
  if (!v.skillId) found.skillId = 'Choose the skill this session builds.'
  if (v.sessionType === 'EXTERNAL' && !String(v.provider ?? '').trim())
    found.provider = 'Enter the external provider.'
  if (!v.location.trim()) found.location = 'Enter a room, site or meeting link.'
  if (!v.startDate) found.startDate = 'Choose the start date.'
  if (!v.endDate) found.endDate = 'Choose the end date.'
  else if (v.startDate && v.endDate < v.startDate)
    found.endDate = 'The end date cannot be before the start date.'
  if (!v.startTime) found.startTime = 'Choose the start time.'
  if (!v.endTime) found.endTime = 'Choose the end time.'
  else if (v.startTime && v.endTime <= v.startTime)
    found.endTime = 'The end time must be after the start time.'
  if (!(v.capacity >= 1)) found.capacity = 'Allow at least one seat.'
  if (v.externalSeats < 0 || v.externalSeats >= v.capacity)
    found.externalSeats = 'Keep at least one seat for the hub.'
  if (v.bandTo < v.bandFrom) found.bandTo = 'The band must end at or above where it starts.'
  return found
}

/**
 * Create (session null) or edit a session. Publishing a new one notifies matching employees.
 * @param {{ session: object | null, lookups: object | null, onClose: () => void,
 *   onDone: () => void }} props
 */
export function SessionFormDialog({ session, lookups, onClose, onDone }) {
  const uid = useId()
  const action = useAdminAction()
  const [v, setV] = useState(() => toInput(session))
  const [errors, setErrors] = useState({})
  const f = (name) => `${uid}-${name}`
  const external = v.sessionType === 'EXTERNAL'
  const set = (patch) => {
    setV((cur) => ({ ...cur, ...patch }))
    setErrors((cur) => {
      const next = { ...cur }
      for (const key of Object.keys(patch)) delete next[key]
      return next
    })
  }
  const text = (key) => (e) => set({ [key]: e.target.value })
  const num = (key) => (e) => set({ [key]: Number(e.target.value) || 0 })
  const skills = lookups?.skills ?? []

  const submit = async (event) => {
    event.preventDefault()
    const found = problemsOf(v)
    setErrors(found)
    const first = Object.keys(found)[0]
    if (first) {
      document.getElementById(f(first))?.focus()
      return
    }
    const body = { ...v, title: v.title.trim(), location: v.location.trim() }
    const outcome = await action.run(
      () =>
        session
          ? trainingHubService.updateSession(session.id, body)
          : trainingHubService.createSession(body),
      {
        success: (r) =>
          session
            ? 'Session updated.'
            : `Session published · ${r?.notified ?? 0} matching employees notified.`,
      },
    )
    if (outcome.status === 'success') onDone()
  }

  return (
    <HrLayer>
      <Dialog
        wide
        className="th-hrc-form-dialog"
        title={session ? 'Edit session' : 'New session'}
        description={
          session
            ? `${session.title} · changes are shown to everyone who booked it.`
            : 'Publish a session to the training catalog. Employees whose gaps it closes are notified.'
        }
        onClose={onClose}
        busy={action.pending}
      >
        <form className="th-hrc-form" onSubmit={submit} noValidate>
          <fieldset className="th-hrc-formsec" disabled={action.pending}>
            <legend>Session</legend>
            <div className="zrv-hr-grid zrv-hr-is-2">
              <HrField id={f('title')} label="Title" required wide error={errors.title}>
                <input
                  id={f('title')}
                  value={v.title}
                  maxLength={200}
                  onChange={text('title')}
                  aria-required="true"
                  data-autofocus
                />
              </HrField>
              <HrField id={f('skillId')} label="Skill it builds" required error={errors.skillId}>
                <select
                  id={f('skillId')}
                  value={v.skillId}
                  onChange={num('skillId')}
                  aria-required="true"
                >
                  <option value={0}>Choose a skill…</option>
                  {(lookups?.categories ?? []).map((c) => (
                    <optgroup key={c.id} label={c.name}>
                      {skills
                        .filter((x) => x.categoryId === c.id && (x.active || x.id === v.skillId))
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </HrField>
              <HrField id={f('sessionType')} label="Type">
                <select id={f('sessionType')} value={v.sessionType} onChange={text('sessionType')}>
                  <option value="INTERNAL">Internal</option>
                  <option value="EXTERNAL">External</option>
                </select>
              </HrField>
              {external ? (
                <HrField id={f('provider')} label="Provider" required error={errors.provider}>
                  <input
                    id={f('provider')}
                    value={v.provider ?? ''}
                    maxLength={200}
                    onChange={text('provider')}
                    aria-required="true"
                  />
                </HrField>
              ) : (
                <HrField id={f('trainerPersonId')} label="Internal trainer">
                  <PersonSelect
                    id={f('trainerPersonId')}
                    value={v.trainerPersonId}
                    onChange={(trainerPersonId) => set({ trainerPersonId })}
                    placeholder="Choose a trainer…"
                  />
                </HrField>
              )}
              <HrField id={f('deliveryMode')} label="Delivery">
                <select
                  id={f('deliveryMode')}
                  value={v.deliveryMode}
                  onChange={text('deliveryMode')}
                >
                  {Object.entries(DELIVERY_MODE_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </HrField>
              <HrField
                id={f('location')}
                label="Location or link"
                required
                wide
                error={errors.location}
              >
                <input
                  id={f('location')}
                  value={v.location}
                  maxLength={300}
                  onChange={text('location')}
                  aria-required="true"
                />
              </HrField>
            </div>
          </fieldset>

          <fieldset className="th-hrc-formsec" disabled={action.pending}>
            <legend>Schedule</legend>
            <div className="zrv-hr-grid zrv-hr-is-4">
              <HrField id={f('startDate')} label="Start date" required error={errors.startDate}>
                <input
                  id={f('startDate')}
                  type="date"
                  value={v.startDate}
                  aria-required="true"
                  onChange={(e) =>
                    set({ startDate: e.target.value, endDate: v.endDate || e.target.value })
                  }
                />
              </HrField>
              <HrField id={f('endDate')} label="End date" required error={errors.endDate}>
                <input
                  id={f('endDate')}
                  type="date"
                  value={v.endDate}
                  min={v.startDate || undefined}
                  aria-required="true"
                  onChange={text('endDate')}
                />
              </HrField>
              <HrField id={f('startTime')} label="Start time" required error={errors.startTime}>
                <input
                  id={f('startTime')}
                  type="time"
                  value={v.startTime}
                  aria-required="true"
                  onChange={text('startTime')}
                />
              </HrField>
              <HrField id={f('endTime')} label="End time" required error={errors.endTime}>
                <input
                  id={f('endTime')}
                  type="time"
                  value={v.endTime}
                  aria-required="true"
                  onChange={text('endTime')}
                />
              </HrField>
            </div>
          </fieldset>

          <fieldset className="th-hrc-formsec" disabled={action.pending}>
            <legend>Seats, level and cost</legend>
            <div className="zrv-hr-grid zrv-hr-is-4">
              <HrField id={f('capacity')} label="Capacity" required error={errors.capacity}>
                <input
                  id={f('capacity')}
                  type="number"
                  min={1}
                  max={999}
                  value={v.capacity}
                  aria-required="true"
                  onChange={num('capacity')}
                />
              </HrField>
              <HrField
                id={f('externalSeats')}
                label="Seats held outside"
                hint="For example other departments."
                error={errors.externalSeats}
              >
                <input
                  id={f('externalSeats')}
                  type="number"
                  min={0}
                  max={999}
                  value={v.externalSeats}
                  onChange={num('externalSeats')}
                />
              </HrField>
              <HrField id={f('bandFrom')} label="Level band from">
                <select id={f('bandFrom')} value={v.bandFrom} onChange={num('bandFrom')}>
                  {LEVELS.map((l) => (
                    <option key={l} value={l}>
                      L{l}
                    </option>
                  ))}
                </select>
              </HrField>
              <HrField id={f('bandTo')} label="Level band to" error={errors.bandTo}>
                <select id={f('bandTo')} value={v.bandTo} onChange={num('bandTo')}>
                  {LEVELS.map((l) => (
                    <option key={l} value={l}>
                      L{l}
                    </option>
                  ))}
                </select>
              </HrField>
              <HrField id={f('costSar')} label="Cost per seat (SAR)" hint="0 for no cost.">
                <input
                  id={f('costSar')}
                  type="number"
                  min={0}
                  max={1000000}
                  value={v.costSar}
                  onChange={num('costSar')}
                />
              </HrField>
              <HrField id={f('description')} label="Description" wide>
                <textarea
                  id={f('description')}
                  rows={3}
                  maxLength={2000}
                  value={v.description ?? ''}
                  onChange={text('description')}
                />
              </HrField>
            </div>
          </fieldset>

          <Feedback feedback={action.feedback?.kind === 'success' ? null : action.feedback} />
          <DialogActions
            submit
            onCancel={onClose}
            pending={action.pending}
            confirmLabel={session ? 'Save changes' : 'Publish session'}
            pendingLabel={session ? 'Saving…' : 'Publishing…'}
          />
        </form>
      </Dialog>
    </HrLayer>
  )
}

/** Cancels a scheduled session: open requests are withdrawn and the learners notified. */
export function CancelSessionDialog({ session, onClose, onDone }) {
  const uid = useId()
  const action = useAdminAction()
  const [comment, setComment] = useState('')
  const length = comment.trim().length
  return (
    <HrLayer>
      <ConfirmDialog
        danger
        title={`Cancel ${session.title}?`}
        description="Open requests are withdrawn and every learner is notified. This cannot be undone."
        confirmLabel="Cancel session"
        pending={action.pending}
        feedback={action.feedback}
        confirmDisabled={length < MIN_CANCEL_REASON}
        onClose={onClose}
        onConfirm={async () => {
          const outcome = await action.run(
            () => trainingHubService.cancelSession(session.id, comment.trim()),
            {
              success: (r) =>
                `Session cancelled · ${r?.withdrawn ?? 0} request(s) withdrawn and notified.`,
            },
          )
          if (outcome.status === 'success') onDone()
        }}
      >
        <HrField
          id={`${uid}-reason`}
          label="Reason"
          required
          hint={`Learners see this. At least ${MIN_CANCEL_REASON} characters (${length}/${MIN_CANCEL_REASON}).`}
        >
          <textarea
            id={`${uid}-reason`}
            rows={3}
            value={comment}
            maxLength={1000}
            aria-required="true"
            onChange={(e) => setComment(e.target.value)}
            data-autofocus
          />
        </HrField>
      </ConfirmDialog>
    </HrLayer>
  )
}
