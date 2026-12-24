// Manage Sub Shifts (CI3 /shift-details/create?shift_uuid=): pick a shift, then edit its seven
// weekday rows (punch in, punch out, gross time), saved in one transaction. Routes
// /hr/attendance/shift-details/manage (no shift yet) and /hr/attendance/shift-details/:uuid.
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { toast } from '@/components/feedback/toastStore.js'
import usePermissions from '@/features/access/usePermissions.js'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import AttPage from '../components/AttPage.jsx'
import { AttNotice, StatusBadge } from '../components/AttSetupUi.jsx'
import { fieldErrorsOf } from '../attSetup.js'
import { display, formatIsoDate } from '../attFormat.js'
import { ATT_PATHS } from '../attendancePaths.js'
import { attendanceSetupService } from '../attendanceSetupService.js'
import '@/styles/hr-insight-report.css'
import '@/styles/report-table.css'
import '@/styles/attendance-ops.css'

const HHMM = /^(?:[01]\d|2[0-3]):[0-5]\d$/
const FIELDS = [
  ['punchIn', 'Punch In'],
  ['punchOut', 'Punch Out'],
  ['grossTime', 'Gross Time'],
]
const FIX_ERRORS = 'Please correct the highlighted errors and try again.'

/** CI3 validatePayload, same order and texts (the server checks again). */
function weekErrors(days) {
  const errors = {}
  days.forEach((day, index) => {
    const add = (field, message) => {
      errors[`${index}.${field}`] ??= message
    }
    if (day.punchIn && !HHMM.test(day.punchIn)) add('punchIn', 'Punch In must be in HH:MM format.')
    else if (!day.punchIn && day.punchOut)
      add('punchIn', 'Punch In is required when Punch Out is entered.')
    if (day.punchOut && !HHMM.test(day.punchOut))
      add('punchOut', 'Punch Out must be in HH:MM format.')
    else if (day.punchIn && !day.punchOut)
      add('punchOut', 'Punch Out is required when Punch In is entered.')
    if (day.grossTime && !HHMM.test(day.grossTime))
      add('grossTime', 'Gross Time must be in HH:MM format.')
  })
  return errors
}

function ShiftFacts({ shift }) {
  return (
    <dl className="att-facts" aria-label="Shift header details">
      {[
        ['Shift Name', display(shift.shiftName)],
        ['Status', <StatusBadge key="s" status={shift.status} />],
        ['Start Date', formatIsoDate(shift.startDate)],
        ['End Date', formatIsoDate(shift.endDate)],
        ['Check In', display(shift.checkIn)],
        ['Check Out', display(shift.checkOut)],
      ].map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function WeekEditor({ week, canManage }) {
  const [days, setDays] = useState(() =>
    week.days.map((d) => ({
      punchIn: d.punchIn ?? '',
      punchOut: d.punchOut ?? '',
      grossTime: d.grossTime ?? '',
    })),
  )
  const [existed, setExisted] = useState(week.hasExistingDetails)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [pending, setPending] = useState(false)
  const { shift } = week

  const set = (index, field, value) =>
    setDays((current) => current.map((day, i) => (i === index ? { ...day, [field]: value } : day)))

  const submit = async (event) => {
    event.preventDefault()
    if (pending) return
    const local = weekErrors(days)
    setErrors(local)
    if (Object.keys(local).length) {
      setFormError(FIX_ERRORS)
      const [index, field] = Object.keys(local)[0].split('.')
      document.getElementById(`att-day-${week.days[index].dayNo}-${field}`)?.focus()
      return
    }
    setFormError('')
    setPending(true)
    try {
      const result = await attendanceSetupService.saveShiftWeek(shift.uuid, days)
      toast.success(result?.message || 'Shift details saved successfully.')
      setExisted(true)
    } catch (error) {
      const mapped = Object.fromEntries(
        Object.entries(fieldErrorsOf(error)).map(([key, message]) => [
          key.replace(/^days\./, ''),
          message,
        ]),
      )
      setErrors(mapped)
      setFormError(
        Object.keys(mapped).length ? FIX_ERRORS : error?.message || 'Could not save the details.',
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <form className="zrv-hr-card att-week" onSubmit={submit} noValidate>
      <header className="att-panel__head">
        <h2>Shift Detail Rows</h2>
        <p className="att-muted">
          {existed
            ? 'Existing records found for this shift. Saving will update them.'
            : 'No detail rows found for this shift. Saving will create 7 rows.'}
        </p>
      </header>
      <table className="zrv-report-table att-week-table">
        <caption className="zrv-hr-sr">Weekday times for {shift.shiftName}</caption>
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Weekday</th>
            {FIELDS.map(([, label]) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {week.days.map((day, index) => (
            <tr key={day.dayNo}>
              <td>{day.dayNo}</td>
              <th scope="row">
                {day.weekdayName}
                {!days[index].punchIn && !days[index].punchOut && <small>Off</small>}
              </th>
              {FIELDS.map(([field, label]) => {
                const id = `att-day-${day.dayNo}-${field}`
                const error = errors[`${index}.${field}`]
                return (
                  <td key={field} data-label={label}>
                    <label htmlFor={id} className="zrv-hr-sr">
                      {day.weekdayName} {label}
                    </label>
                    <input
                      id={id}
                      type="time"
                      step={60}
                      className="ux-input zrv-hr-input"
                      value={days[index][field]}
                      disabled={pending || !canManage}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `${id}-error` : undefined}
                      onChange={(event) => set(index, field, event.target.value)}
                    />
                    {error && (
                      <small id={`${id}-error`} className="zrv-auth-field-error">
                        {error}
                      </small>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="att-week__foot">
        {formError && <AttNotice>{formError}</AttNotice>}
        <div className="zrv-dialog__actions">
          <Link className="btn-secondary" to={ATT_PATHS.subShifts}>
            Cancel
          </Link>
          {canManage && (
            <button
              type="submit"
              className="btn-primary"
              disabled={pending}
              aria-busy={pending || undefined}
            >
              <OrvexaIcon name="save" size={16} />
              {pending ? 'Saving…' : existed ? 'Update Shift Details' : 'Save Shift Details'}
            </button>
          )}
        </div>
      </div>
    </form>
  )
}

export default function AttShiftWeekPage() {
  const { uuid } = useParams()
  const navigate = useNavigate()
  const canManage = usePermissions().can('ATTENDANCE.SHIFTS:MANAGE')
  const choices = useResource('attendance:shift-choices', (signal) =>
    attendanceSetupService.shiftChoices(signal),
  )
  const week = useResource(uuid ? `attendance:shift-week:${uuid}` : null, (signal) =>
    attendanceSetupService.shiftWeek(uuid, signal),
  )
  const shifts = Array.isArray(choices.data) ? choices.data : []

  return (
    <AttPage
      title="Manage Sub Shifts"
      subtitle="Choose a shift, then set its times for each day of the week."
      actions={
        <Link className="zrv-ir-btn" to={ATT_PATHS.subShifts}>
          <OrvexaIcon name="arrow-left" size={16} />
          Sub Shifts
        </Link>
      }
    >
      <section className="zrv-hr-card att-shift-pick" aria-label="Shift">
        <div>
          <label htmlFor="att-shift-week-select">Shift name</label>
          <select
            id="att-shift-week-select"
            className="ux-select zrv-hr-input"
            value={uuid ?? ''}
            disabled={choices.status === 'loading'}
            onChange={(event) =>
              navigate(
                event.target.value
                  ? `${ATT_PATHS.subShifts}/${encodeURIComponent(event.target.value)}`
                  : ATT_PATHS.subShiftsManage,
              )
            }
          >
            <option value="">Select Shift</option>
            {shifts.map((shift) => (
              <option key={shift.uuid} value={shift.uuid}>
                {shift.name}
                {shift.status && shift.status !== 'ACTIVE' ? ` (${shift.status})` : ''}
              </option>
            ))}
          </select>
          {choices.status === 'error' && (
            <p className="att-shift-pick__error" role="alert">
              The shift list could not be loaded.
              <button type="button" className="zrv-ir-btn" onClick={choices.reload}>
                Retry
              </button>
            </p>
          )}
        </div>
        {uuid && week.status === 'ready' && week.data && <ShiftFacts shift={week.data.shift} />}
      </section>

      {!uuid ? (
        <section className="zrv-hr-card" aria-label="Shift detail rows">
          <EmptyState
            icon="calendar-days"
            title="Please select a shift first"
            text="If detail rows already exist, they will be loaded. Otherwise, empty Sunday to Saturday rows will be shown."
          />
        </section>
      ) : week.status === 'ready' && week.data ? (
        <WeekEditor key={week.data.shift.uuid} week={week.data} canManage={canManage} />
      ) : (
        <section className="zrv-hr-card" aria-label="Shift detail rows">
          <ResourceState
            resource={week}
            label="shift details"
            loadingVariant="table"
            skeletonColumns={5}
            skeletonRows={7}
            skeletonTableChrome={false}
            notFound={
              <EmptyState
                kind="missing"
                role={null}
                title="Shift not found"
                text="It may have been deleted. Choose another shift above."
              />
            }
          >
            {() => null}
          </ResourceState>
        </section>
      )}
    </AttPage>
  )
}
