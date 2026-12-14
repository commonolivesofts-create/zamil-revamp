import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import useAuth from '@/features/auth/useAuth.js'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { recordFeedback } from '@/components/feedback/actionFeedback.js'
import { fieldProps } from '@/features/security-administration/adminForms.js'
import { COMMON_TEXT } from '../shared/text/commonText.js'
import { ORIENTATION_TEXT as T } from '../shared/text/orientationText.js'
import { hrRecruitmentServices } from '../shared/hrRecruitmentService.js'
import { businessToday, enDate, initials, isIsoDate } from '../shared/hrFormat.js'
import { useRecruitmentForm } from '../shared/useRecruitmentForm.js'
import OrientationPrintSheet from './OrientationPrintSheet.jsx'
import { useRecruitmentSteps } from '../shared/useRecruitmentSteps.js'
import { reviewCompletion } from '../shared/recruitmentSteps.js'
import { RecruitmentLoader } from '../shared/components/RecruitmentLoader.jsx'
import { NewFormDialog } from '../shared/components/RecruitmentDialogs.jsx'
import {
  Orbit,
  Pill,
  RecruitmentShell,
  StepHead,
  Tilt,
} from '../shared/components/RecruitmentShell.jsx'
import { HrField, Review, SearchableLookup } from '../shared/components/RecruitmentInputs.jsx'
import { EmployeeLookup } from '../shared/components/EmployeeLookup.jsx'
import {
  blankOrientation,
  inheritOrientationDates,
  orientationFormFromRecord,
  orientationLineKey,
  orientationReviewSections,
  orientationStepErrors,
  orientationValidationFields,
} from './orientationForm.js'
import {
  ORIENTATION_FLAGS,
  isOrientationEditable,
  lineMinutes,
  orientationDays,
  orientationPeriod,
  orientationStatus,
  reversedLines,
  statusTone,
} from './orientationLegacy.js'

const BASE = '/hr/recruitment/orientation'
const service = hrRecruitmentServices.orientations
// Formatters are created once; the schedule formats a date per row on every render.
const SHORT_DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})
const WEEKDAY_FORMAT = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' })
const MONTH_FORMAT = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
const shortDate = (iso) =>
  isIsoDate(iso) ? SHORT_DATE_FORMAT.format(new Date(`${iso}T00:00:00Z`)) : ''
// The server searches from two characters on; a single character narrows the list the form
// already loaded, matching the server's name / employee-number contains rule.
const filterEmployees = (employees, query) => {
  const term = query.trim().toUpperCase()
  if (!term) return employees
  return employees.filter(
    (employee) =>
      employee.name.toUpperCase().includes(term) || employee.employeeNumber.includes(term),
  )
}
const weekday = (iso) => WEEKDAY_FORMAT.format(new Date(`${iso}T00:00:00Z`))
const month = (iso) => MONTH_FORMAT.format(new Date(`${iso}T00:00:00Z`))
const shortTime = (value) => (/^\d{2}:\d{2}/.test(value ?? '') ? value.slice(0, 5) : '')
const timeRange = (line) => {
  const from = shortTime(line.timeFrom)
  const to = shortTime(line.timeTo)
  return from && to ? `${from}–${to}` : from || to
}
const addDays = (iso, count) => {
  if (!isIsoDate(iso)) return ''
  const date = new Date(`${iso}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + count)
  return date.toISOString().slice(0, 10)
}
const spanDays = (from, to) =>
  from && to && to >= from
    ? Math.floor((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1
    : 0
const isWeekend = (iso) => [5, 6].includes(new Date(`${iso}T00:00:00Z`).getUTCDay())
const emptyLine = (department, lineId = undefined) => ({
  ...(lineId ? { lineId } : {}),
  department,
  departmentHead: '',
  fromDate: '',
  toDate: '',
  timeFrom: '',
  timeTo: '',
  remarks: '',
})
// A row is planned when it has a department head, both dates and both times.
const isPlanned = (line) =>
  Boolean(line.departmentHead && line.fromDate && line.toDate && line.timeFrom && line.timeTo)
const hoursOf = (minutes) => `${(minutes / 60).toFixed(1)} h`
// The variant of the open record: ?flag=Y|N (legacy form/{id}/{flag}).
const flagFrom = (search) => {
  const flag = new URLSearchParams(search).get('flag')
  return ORIENTATION_FLAGS.includes(flag) ? flag : undefined
}
// A new schedule started from an accepted employment offer: ?offerId=&empNo= (offer drawer).
const DIGITS = /^\d{1,15}$/
const offerStartFrom = (search) => {
  const params = new URLSearchParams(search)
  const offerId = params.get('offerId') ?? ''
  const empNo = params.get('empNo') ?? ''
  return DIGITS.test(offerId) && DIGITS.test(empNo) ? { offerId, empNo } : null
}

export default function OrientationPage() {
  const { search } = useLocation()
  const flag = flagFrom(search)
  return (
    <RecruitmentLoader
      current="orientation"
      title={T.title}
      param="scheduleId"
      load={(id, options) => service.getById(id, { ...options, flag })}
      loadLookups={(signal) => service.getLookups({ signal })}
    >
      {({ lookups, record, editorKey }) => (
        <OrientationEditor key={editorKey} lookups={lookups} record={record} />
      )}
    </RecruitmentLoader>
  )
}

function OrientationEditor({ lookups, record: savedRecord }) {
  const navigate = useNavigate()
  const { search } = useLocation()
  const { user } = useAuth()
  const permissions = usePermissions()
  const [offerStart] = useState(() => (savedRecord ? null : offerStartFrom(search)))
  const editor = useRecruitmentForm({
    basePath: BASE,
    idKey: 'scheduleId',
    record: savedRecord,
    initialForm: savedRecord
      ? orientationFormFromRecord(savedRecord)
      : blankOrientation(offerStart?.offerId ?? ''),
    validationFields: ({ lines }) => orientationValidationFields(lines),
  })
  const { form, record, step, setStep, patch } = editor
  const employee = form.employee
  const [saving, setSaving] = useState(false)
  const [dialog, setDialog] = useState(null)
  const [setupLoading, setSetupLoading] = useState(false)
  const [setupError, setSetupError] = useState('')
  const setupRequest = useRef(0)
  const managers = lookups.managers ?? []
  const lines = form.lines
  // Legacy copies From into the read-only To.
  const toDate = form.fromOrient
  const planned = lines.filter(isPlanned).length
  const minutes = lines.reduce((sum, line) => sum + lineMinutes(line), 0)
  const status = orientationStatus(record?.status ?? 'Draft')
  const canSave = permissions.can(`HR.ORIENTATION_TRAININGS:${record ? 'UPDATE' : 'CREATE'}`)
  const canSubmit = Boolean(
    record &&
    record.flag === 'N' &&
    canSave &&
    !editor.pending &&
    ['Draft', 'Rejected'].includes(status),
  )
  const isResubmit = record?.approval?.cycles?.at(-1)?.status === 'REJECTED'
  const locked = !canSave || (Boolean(record) && !isOrientationEditable(record.status))
  const today = businessToday()
  const stepErrors = orientationStepErrors(form, { setupLoading, setupError, today })
  Object.entries(editor.fieldErrors).forEach(([key, message]) => {
    stepErrors[key === 'employee' || key === 'fromOrient' ? 0 : 1][key] = message
  })
  const navigation = useRecruitmentSteps({
    step,
    setStep,
    errorsByStep: stepErrors,
    reject: editor.reject,
    readOnly: locked,
  })
  const doneSteps = navigation.doneSteps
  const errors = { ...navigation.errors, ...editor.fieldErrors }
  const allErrors = { ...Object.assign({}, ...stepErrors), ...editor.fieldErrors }
  const reviewSections = orientationReviewSections(form, record, allErrors)
  const reviewProgress = reviewCompletion(reviewSections)
  const saveLabel = saving ? 'Saving…' : record ? 'Save changes' : 'Save draft'
  useEffect(
    () => () => {
      setupRequest.current += 1
    },
    [],
  )
  const orientationStart = isIsoDate(form.fromOrient)
    ? form.fromOrient
    : isIsoDate(employee?.startDate)
      ? employee.startDate
      : ''
  const lineDates = lines.flatMap((line) => [line.fromDate, line.toDate]).filter(isIsoDate)
  const firstLineDate = lineDates.reduce(
    (first, date) => (!first || date < first ? date : first),
    '',
  )
  const lastLineDate = lineDates.reduce((last, date) => (date > last ? date : last), '')
  // Include every entered session even when it falls before the orientation
  // start or more than two weeks later. The grid already scrolls horizontally.
  const timelineStart = [orientationStart, firstLineDate].filter(Boolean).sort()[0] ?? ''
  const timelineDays = (() => {
    if (!timelineStart) return []
    const minimumEnd = addDays(timelineStart, 6)
    const last = lastLineDate && lastLineDate > minimumEnd ? lastLineDate : minimumEnd
    const count = Math.max(7, spanDays(timelineStart, last))
    return Array.from({ length: count }, (_, index) => addDays(timelineStart, index))
  })()

  const updateLine = (index, changes) =>
    patch((current) => ({
      lines: current.lines.map((line, row) => (row === index ? { ...line, ...changes } : line)),
    }))
  // Legacy getEmlpoyee(): fill the employee fields and regenerate the training rows of the
  // employee's type.
  const pickEmployee = async (picked) => {
    if (
      employee?.employeeNumber === picked.employeeNumber &&
      lines.length &&
      !setupError &&
      !setupLoading
    )
      return
    const requestId = ++setupRequest.current
    patch({ employee: picked, flag: '', lines: [] })
    setSetupError('')
    setSetupLoading(true)
    try {
      const setup = await service.employeeSetup(picked.employeeNumber)
      if (requestId !== setupRequest.current) return
      patch((current) => {
        // From an offer: start on the EBS joining date, or today when that has passed.
        const joining = setup.employee?.startDate
        const fromOrient =
          current.offerId && !current.fromOrient
            ? isIsoDate(joining) && joining >= businessToday()
              ? joining
              : businessToday()
            : current.fromOrient
        return {
          employee: setup.employee,
          flag: setup.flag,
          fromOrient,
          lines: setup.departments.map((department) => ({
            ...emptyLine(department),
            fromDate: fromOrient,
            toDate: fromOrient,
          })),
        }
      })
    } catch (error) {
      if (requestId !== setupRequest.current) return
      setSetupError(error?.message || T.errors.setup)
      editor.showProblem(error?.message || T.errors.setup)
    } finally {
      if (requestId === setupRequest.current) setSetupLoading(false)
    }
  }
  // Prefill once from the offer drawer: the employee the offer was matched to in EBS.
  const offerPrefilled = useRef(false)
  useEffect(() => {
    if (!offerStart || offerPrefilled.current) return
    offerPrefilled.current = true
    void pickEmployee({ employeeNumber: offerStart.empNo })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerStart])
  // Leaving with unsaved answers asks first (New form and Report); the report
  // opens on this schedule's table (Shared or Plant).
  const leave = (path) => (editor.dirty && !locked ? setDialog({ path }) : navigate(path))
  const requestSave = () => {
    if (locked || saving || editor.pending || !navigation.validateAll()) return
    save()
  }
  const save = async () => {
    setSaving(true)
    const isUpdate = Boolean(editor.recordId)
    try {
      const outcome = await editor.perform(
        async ({ saved }) => {
          const result = await service.save(
            editor.recordId,
            { employee, fromOrient: form.fromOrient, lines, offerId: form.offerId },
            { flag: record?.flag },
          )
          saved(result)
          return result
        },
        {
          success: (result) =>
            recordFeedback('Orientation training', result.scheduleNumber, {
              updated: isUpdate,
              draft: true,
            }),
        },
      )
      if (outcome.status === 'success')
        editor.resetToSaved(outcome.value, orientationFormFromRecord(outcome.value))
    } finally {
      setSaving(false)
    }
  }

  const submitForApproval = async () => {
    if (saving || editor.pending) return
    if (!canSave) return editor.showProblem(COMMON_TEXT.readOnly)
    if (!navigation.validateAll()) return
    setSaving(true)
    try {
      const outcome = await editor.perform(
        async ({ saved }) => {
          let current = record
          if (!current || editor.dirty) {
            current = await service.save(
              editor.recordId,
              { employee, fromOrient: form.fromOrient, lines, offerId: form.offerId },
              { flag: record?.flag },
            )
            saved(current)
          }
          const result = await service.submitForApproval(current.scheduleId, {
            flag: current.flag,
          })
          saved(result.record)
          return result
        },
        {
          success: (result) =>
            `${result.record.scheduleNumber} was ${result.eventCode === 'RESUBMIT' ? 'resubmitted' : 'submitted'} for approval.`,
        },
      )
      if (outcome.status === 'success')
        editor.resetToSaved(outcome.value.record, orientationFormFromRecord(outcome.value.record))
    } finally {
      setSaving(false)
    }
  }

  // The primary button saves, so the toolbar has no second Save.
  const tools = [
    {
      icon: 'printer',
      label: COMMON_TEXT.print,
      onClick: () => window.print(),
      visible: Boolean(record) && !saving && !editor.pending,
    },
    {
      icon: 'chart-column',
      label: COMMON_TEXT.report,
      onClick: () => leave(`${BASE}/report?flag=${savedRecord?.flag || 'N'}`),
    },
    {
      icon: 'file-plus',
      label: T.report.newSchedule,
      onClick: () => leave(BASE),
    },
    {
      icon: 'house',
      label: COMMON_TEXT.home,
      onClick: () => navigate('/dashboard'),
    },
  ]
  const employeeFields = [
    [T.labels.type, employee?.employmentType],
    [T.labels.startDate, employee && enDate(employee.startDate)],
    [T.labels.section, employee?.section],
    [T.labels.division, employee?.divisionName || employee?.division],
    [T.labels.position, employee?.position],
    [T.labels.status, T.status[status] ?? status],
  ]

  return (
    <>
      <RecruitmentShell
        current="orientation"
        approvalReady={Boolean(editor.record) && !editor.dirty}
        title={T.title}
        demo={false}
        flowStatus={record ? `${record.scheduleNumber} · ${T.status[status] ?? status}` : null}
        tools={tools}
        primary={{ label: saveLabel, icon: 'save', onClick: requestSave }}
        secondaryAction={
          canSubmit
            ? {
                icon: 'send',
                label: saving
                  ? 'Submitting...'
                  : isResubmit
                    ? T.submitted.resubmitAction
                    : T.submitted.action,
                onClick: submitForApproval,
                disabled: saving || editor.pending || setupLoading,
              }
            : null
        }
        feedback={editor.feedback}
        feedbackMode="toast"
        pendingMessage={saving || editor.pending ? 'Saving orientation training' : null}
        onDismissFeedback={editor.dismiss}
        locked={locked}
        pending={editor.pending || setupLoading}
        focusError={editor.focusError}
        banner={
          <>
            {!locked && (
              <p className="zrv-hr-draft-note">
                <OrvexaIcon name="info" size={17} />
                <span>
                  <strong>{record ? 'Save changes' : 'Save draft'}</strong> stores this training as
                  Draft. Approval submission is a separate action. Session fields are optional.
                </span>
              </p>
            )}
            <PrintSheet employee={employee} record={record} form={form} status={status} />
          </>
        }
        steps={T.tabNames.map((name, index) => [
          name,
          index === 1 && lines.length
            ? T.tabHints.planned(planned, lines.length)
            : doneSteps[index]
              ? T.tabHints.done
              : T.tabHints.open,
        ])}
        step={step}
        onStep={setStep}
        doneSteps={doneSteps}
        lockedSteps={navigation.lockedSteps}
        onContinue={navigation.validateStep}
        finalLabel={saveLabel}
        onFinal={requestSave}
        side={
          <>
            <Tilt aria-label={T.card.label}>
              <div className="zrv-hr-dark__top">
                {/* a new schedule has no number yet; the status pill says Draft */}
                <span className="zrv-hr-mono">{record?.scheduleNumber}</span>
                <Pill tone={statusTone(status)}>{T.status[status] ?? status}</Pill>
              </div>
              <div className="zrv-hr-dark__who">
                <span className="zrv-hr-dark__av" aria-hidden="true">
                  {initials(employee?.name)}
                </span>
                <div>
                  <h3 className={`zrv-hr-dark__title${employee ? '' : ' zrv-hr-is-empty'}`}>
                    {employee?.name || T.card.newJoiner}
                  </h3>
                  <div className={`zrv-hr-dark__sub${employee ? '' : ' zrv-hr-is-empty'}`}>
                    {employee ? `${employee.position} · ${employee.section}` : T.card.subtitle}
                  </div>
                </div>
              </div>
              <div className="zrv-hr-dark__badges">
                {employee && (
                  <>
                    <span className="zrv-hr-is-solid">
                      {employee.divisionName || employee.division}
                    </span>
                    <span>{employee.employmentType}</span>
                    <span>{T.card.joins(shortDate(employee.startDate))}</span>
                  </>
                )}
              </div>
              <div className="zrv-hr-dark__grid">
                <div>
                  <small>{T.card.orientation}</small>
                  <b>{form.fromOrient ? shortDate(form.fromOrient) : COMMON_TEXT.dash}</b>
                </div>
                <div>
                  <small>{T.card.time}</small>
                  <b>{hoursOf(minutes)}</b>
                </div>
                <div>
                  <small>{T.card.sessions}</small>
                  <b>
                    {planned}
                    <em>/{lines.length}</em>
                  </b>
                  <div className="zrv-hr-bar">
                    <i
                      style={{
                        transform: `scaleX(${lines.length ? planned / lines.length : 0})`,
                      }}
                    />
                  </div>
                </div>
                <div>
                  <small>{T.card.issues}</small>
                  <b>
                    {reversedLines(lines).length
                      ? T.card.check
                      : lines.length
                        ? T.card.none
                        : COMMON_TEXT.dash}
                  </b>
                </div>
              </div>
            </Tilt>
            <Orbit
              done={reviewProgress.complete}
              total={reviewProgress.total}
              hint={
                errors.lines ||
                (lines.length ? T.orbit.progress(planned, lines.length) : T.orbit.pickEmployee)
              }
            />
          </>
        }
      >
        {step === 0 && (
          <>
            <StepHead {...T.heads[0]} />
            {form.offerId && (
              <p className="zrv-hr-note" role="note">
                Started from employment offer #{form.offerId}. Review the prefilled details and
                complete the schedule.
              </p>
            )}
            <EmployeeLookup
              id="ori-name"
              label={T.labels.name}
              required
              value={employee}
              onPick={pickEmployee}
              error={setupError || errors.employee}
              cacheKey="orientation-training-employees"
              searchService={(query, options) =>
                query.length > 1
                  ? service.searchEmployees(query, options)
                  : { items: filterEmployees(lookups.employees, query) }
              }
            />
            {setupLoading && (
              <p className="zrv-admin-hint" role="status">
                Loading employee details and training rows…
              </p>
            )}
            <div className="zrv-hr-grid zrv-hr-is-4 zrv-hr-mt">
              {employeeFields.map(([label, value]) => {
                const id = `ori-${label.replace(/\W+/g, '-').toLowerCase()}`
                return (
                  <HrField key={label} id={id} label={label}>
                    <input
                      id={id}
                      className="ux-input zrv-hr-input"
                      readOnly
                      value={value || ''}
                      placeholder={T.placeholders.fromEmployee}
                    />
                  </HrField>
                )
              })}
            </div>
            <h3 className="zrv-hr-subh">{T.window}</h3>
            <div className="zrv-hr-grid zrv-hr-is-4">
              <HrField id="ori-from" label={T.labels.from} required error={errors.fromOrient}>
                <input
                  {...fieldProps('ori-from', { error: errors.fromOrient })}
                  type="date"
                  className="ux-input zrv-hr-input"
                  value={form.fromOrient}
                  min={today}
                  onChange={(event) => {
                    const fromOrient = event.target.value
                    patch((current) => ({
                      fromOrient,
                      lines: inheritOrientationDates(current.lines, fromOrient, current.fromOrient),
                    }))
                  }}
                />
              </HrField>
              <HrField id="ori-to" label={T.labels.to} hint={T.hints.to}>
                <input
                  id="ori-to"
                  className="ux-input zrv-hr-input"
                  readOnly
                  value={toDate ? enDate(toDate) : ''}
                  placeholder={COMMON_TEXT.dash}
                />
              </HrField>
              <HrField id="ori-by" label={T.labels.scheduledBy}>
                <input
                  id="ori-by"
                  className="ux-input zrv-hr-input"
                  readOnly
                  value={record ? record.scheduledByName : (user?.fullName?.trim() ?? '')}
                  placeholder={T.ticket.pending}
                />
              </HrField>
            </div>
          </>
        )}
        {step === 1 && (
          <>
            <StepHead
              {...T.heads[1]}
              desc={
                locked
                  ? 'Saved department sessions for this schedule.'
                  : 'Department head, dates, times and remarks are optional. Complete the details available now.'
              }
            />
            {!employee && <p className="zrv-hr-note">{T.pickFirst}</p>}
            {lines.length === 0 && employee && (
              <p className="zrv-hr-note">
                {locked
                  ? 'No department sessions were saved for this schedule.'
                  : setupError || 'Select an employee to build the department training plan.'}
              </p>
            )}
            {lines.length > 0 && (
              <div className="zrv-hr-training-plan">
                <div className="zrv-hr-training-plan__summary">
                  <div className="zrv-hr-training-plan__summary-icon" aria-hidden="true">
                    <OrvexaIcon name="calendar-check" size={18} />
                  </div>
                  <div className="zrv-hr-training-plan__summary-copy">
                    <b>Department training plan</b>
                    <span>
                      {planned === lines.length
                        ? 'All sessions are ready'
                        : `${lines.length - planned} of ${lines.length} sessions need details`}
                    </span>
                  </div>
                  <div
                    className="zrv-hr-training-plan__progress"
                    aria-label={`${planned} of ${lines.length} sessions planned`}
                  >
                    <span>
                      <i style={{ width: `${(planned / lines.length) * 100}%` }} />
                    </span>
                    <b>
                      {planned}/{lines.length}
                    </b>
                  </div>
                </div>
                <div className="zrv-hr-training-plan__list">
                  {lines.map((line, index) => {
                    const titleId = `ori-line-${index}-title`
                    const days = orientationDays(line.fromDate, line.toDate)
                    const period = orientationPeriod(line.timeFrom, line.timeTo)
                    const complete = isPlanned(line)
                    return (
                      <article
                        key={`${line.department}-${index}`}
                        style={{ '--i': index }}
                        className={`zrv-hr-training-card${complete ? ' zrv-hr-is-done' : ''}`}
                      >
                        <header className="zrv-hr-training-card__head">
                          <span className="zrv-hr-training-card__number" aria-hidden="true">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <div className="zrv-hr-training-card__title">
                            <b id={titleId}>{line.department}</b>
                            <small>Department orientation session</small>
                          </div>
                          <div
                            className="zrv-hr-training-card__metrics"
                            aria-label="Session duration"
                          >
                            <span>
                              <OrvexaIcon name="calendar-days" size={13} />
                              {days === '' ? 'No dates' : `${days} ${days === 1 ? 'day' : 'days'}`}
                            </span>
                            <span>
                              <OrvexaIcon name="clock" size={13} />
                              {period || 'No time'}
                            </span>
                          </div>
                          <span
                            className={`zrv-hr-training-card__status${complete ? ' zrv-hr-is-ready' : ''}`}
                          >
                            <OrvexaIcon name={complete ? 'check' : 'circle-dashed'} size={13} />
                            {complete ? 'Planned' : 'Needs details'}
                          </span>
                        </header>
                        <div
                          className="zrv-hr-training-card__body"
                          role="group"
                          aria-labelledby={titleId}
                        >
                          <div className="zrv-hr-training-card__field zrv-hr-is-head">
                            <HrField
                              id={`ori-head-${index}`}
                              label={T.labels.head}
                              error={errors[orientationLineKey(index, 'departmentHead')]}
                            >
                              <SearchableLookup
                                id={`ori-head-${index}`}
                                value={line.departmentHead}
                                customValue={line.departmentHead}
                                options={managers.map((head) => ({
                                  code: head.name,
                                  name: head.name,
                                  description: head.employeeNumber,
                                }))}
                                error={errors[orientationLineKey(index, 'departmentHead')]}
                                placeholder={T.placeholders.head}
                                onChange={(option) =>
                                  updateLine(index, {
                                    departmentHead: option.code,
                                    departmentHeadEmpNo: option.description || '',
                                  })
                                }
                                onClear={() =>
                                  updateLine(index, { departmentHead: '', departmentHeadEmpNo: '' })
                                }
                              />
                            </HrField>
                          </div>
                          {[
                            ['fromDate', T.labels.sessionFrom, 'date'],
                            ['toDate', T.labels.sessionTo, 'date'],
                            ['timeFrom', T.labels.timeFrom, 'time'],
                            ['timeTo', T.labels.timeTo, 'time'],
                            ['remarks', T.labels.remark, 'text'],
                          ].map(([field, label, type]) => {
                            const id = `ori-${field}-${index}`
                            const error = errors[orientationLineKey(index, field)]
                            return (
                              <div
                                key={field}
                                className={`zrv-hr-training-card__field zrv-hr-is-${field}`}
                              >
                                <HrField id={id} label={label} error={error}>
                                  <input
                                    {...fieldProps(id, { error })}
                                    className="ux-input zrv-hr-input"
                                    type={type}
                                    value={line[field] || ''}
                                    step={type === 'time' ? '1' : undefined}
                                    min={
                                      field === 'fromDate'
                                        ? today
                                        : field === 'toDate'
                                          ? line.fromDate && line.fromDate >= today
                                            ? line.fromDate
                                            : today
                                          : undefined
                                    }
                                    maxLength={type === 'text' ? 1000 : undefined}
                                    placeholder={
                                      field === 'remarks' ? T.placeholders.remark : undefined
                                    }
                                    onChange={(event) =>
                                      updateLine(index, { [field]: event.target.value })
                                    }
                                  />
                                </HrField>
                              </div>
                            )
                          })}
                        </div>
                        {errors[orientationLineKey(index, 'department')] && (
                          <p className="zrv-auth-field-error" role="alert">
                            {errors[orientationLineKey(index, 'department')]}
                          </p>
                        )}
                      </article>
                    )
                  })}
                </div>
              </div>
            )}
            {errors.lines && (
              <p className="zrv-auth-field-error" role="alert">
                {errors.lines}
              </p>
            )}
          </>
        )}
        {step === 2 && (
          <>
            <StepHead {...T.heads[2]} />
            {timelineDays.length ? (
              <div
                className="zrv-hr-timeline"
                style={{ '--cols': timelineDays.length }}
                role="group"
                aria-label={T.timeline.label}
              >
                <span className="zrv-hr-timeline__corner" style={{ gridRow: 1, gridColumn: 1 }}>
                  Training session
                </span>
                {timelineDays.map((day, column) => (
                  <span
                    key={day}
                    style={{ gridColumn: column + 2 }}
                    className={`zrv-hr-timeline__day${isWeekend(day) ? ' zrv-hr-is-weekend' : ''}${employee && day === employee.startDate ? ' zrv-hr-is-start' : ''}`}
                    title={enDate(day)}
                  >
                    <b>{Number(day.slice(8))}</b>
                    <small>
                      {weekday(day)} · {month(day)}
                    </small>
                  </span>
                ))}
                {lines.map((line, row) => {
                  const start = timelineDays.indexOf(line.fromDate)
                  const end = timelineDays.indexOf(line.toDate)
                  const sessionTime = timeRange(line)
                  const sessionDays =
                    isIsoDate(line.fromDate) &&
                    isIsoDate(line.toDate) &&
                    line.toDate >= line.fromDate
                      ? spanDays(line.fromDate, line.toDate)
                      : 0
                  const visible = line.fromDate && line.toDate && start >= 0 && end >= start
                  return [
                    <span
                      key={`label-${row}`}
                      className="zrv-hr-timeline__label"
                      style={{ gridRow: row + 2 }}
                    >
                      <span className="zrv-hr-timeline__label-text">{line.department}</span>
                      {sessionTime && (
                        <small className="zrv-hr-timeline__label-time">
                          <OrvexaIcon name="clock" size={12} />
                          {sessionTime}
                        </small>
                      )}
                    </span>,
                    ...timelineDays.map((day, column) => (
                      <span
                        key={`${row}-${day}`}
                        className={`zrv-hr-timeline__cell${isWeekend(day) ? ' zrv-hr-is-weekend' : ''}`}
                        style={{ gridRow: row + 2, gridColumn: column + 2 }}
                      />
                    )),
                    visible && (
                      <span
                        key={`bar-${row}`}
                        className="zrv-hr-timeline__bar"
                        style={{
                          gridRow: row + 2,
                          gridColumn: `${start + 2} / ${end + 3}`,
                        }}
                        title={`${line.department}: ${enDate(line.fromDate)}${line.toDate !== line.fromDate ? ` to ${enDate(line.toDate)}` : ''}${sessionTime ? `, ${sessionTime}` : ''}`}
                        aria-label={`${line.department} scheduled from ${enDate(line.fromDate)} to ${enDate(line.toDate)}${sessionTime ? `, ${sessionTime}` : ''}`}
                      >
                        <span>{sessionDays === 1 ? '1 day' : `${sessionDays} days`}</span>
                      </span>
                    ),
                  ]
                })}
              </div>
            ) : (
              <div className="zrv-hr-timeline__empty">{T.timeline.empty}</div>
            )}
            <div className="zrv-hr-sep" />
            {lines.length ? (
              <ul className="zrv-hr-issues">
                {lines
                  .filter((line) => !isPlanned(line))
                  .map((line) => (
                    <li key={line.department} className="zrv-hr-is-warn">
                      <OrvexaIcon name="clock" size={14} />
                      {T.notPlanned(line.department)}
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="zrv-hr-note">{T.nothingYet}</p>
            )}
          </>
        )}
        {step === 3 && (
          <>
            <StepHead {...T.heads[3]} />
            <Review
              sections={reviewSections}
              {...reviewProgress}
              formTitle="Orientation Training"
              reference={record?.scheduleNumber}
              approvalStatus={T.status[status] ?? status}
            />
          </>
        )}
      </RecruitmentShell>
      {dialog?.path && (
        <NewFormDialog
          onConfirm={() => {
            const { path } = dialog
            setDialog(null)
            navigate(path)
          }}
          onClose={() => setDialog(null)}
        />
      )}
      <div className="zrv-hr--orientation zrv-hr--print-cover" aria-hidden="true">
        <OrientationPrintSheet
          employee={employee}
          record={record}
          form={form}
          status={status}
          scheduledBy={record?.scheduledByName || user?.fullName?.trim() || ''}
        />
      </div>
    </>
  )
}

// The legacy printout (Newhiretrain/pdf, nhtpdf.php): the schedule on one page whichever step is
// open. Hidden on screen.
function PrintSheet({ employee, record, form, status }) {
  const P = T.print
  return (
    <section className="zrv-hr-ori-print" aria-hidden="true">
      <h2>{P.title}</h2>
      <table>
        <tbody>
          <tr>
            <th>{P.division}</th>
            <td>{employee?.section ?? ''}</td>
            <th>{P.name}</th>
            <td>{employee?.name ?? ''}</td>
          </tr>
          <tr>
            <th>{P.reference}</th>
            <td>{record?.scheduleNumber ?? ''}</td>
            <th>{P.startDate}</th>
            <td>{employee?.startDate ? enDate(employee.startDate) : ''}</td>
          </tr>
          <tr>
            <th>{P.from}</th>
            <td>{form.fromOrient ? enDate(form.fromOrient) : ''}</td>
            <th>{P.to}</th>
            <td>{form.fromOrient ? enDate(form.fromOrient) : ''}</td>
          </tr>
        </tbody>
      </table>
      <table>
        <thead>
          <tr>
            {P.columns.map((column) => (
              <th key={column}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {form.lines.map((line, index) => (
            <tr key={`${line.department}-${index}`}>
              <td>{line.department}</td>
              <td>{line.departmentHead}</td>
              <td>{orientationPeriod(line.timeFrom, line.timeTo)}</td>
              <td>{line.timeFrom}</td>
              <td>{line.timeTo}</td>
              <td>{line.remarks}</td>
              <td />
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <b>{P.scheduledBy}</b> {record?.scheduledByName ?? ''}
      </p>
      <div className="zrv-hr-ori-print__signs">
        {P.signs.map((sign) => (
          <p key={sign}>
            <span>{T.status[status] ?? status}</span>
            <b>{sign}</b>
          </p>
        ))}
      </div>
    </section>
  )
}
