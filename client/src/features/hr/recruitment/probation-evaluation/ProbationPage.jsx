import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { recordFeedback } from '@/components/feedback/actionFeedback.js'
import { fieldProps } from '@/features/security-administration/adminForms.js'
import { hrRecruitmentServices } from '../shared/hrRecruitmentService.js'
import { enDate, initials } from '../shared/hrFormat.js'
import { useRecruitmentForm } from '../shared/useRecruitmentForm.js'
import { useRecruitmentSteps } from '../shared/useRecruitmentSteps.js'
import { reviewCompletion } from '../shared/recruitmentSteps.js'
import { RecruitmentLoader } from '../shared/components/RecruitmentLoader.jsx'
import { NewFormDialog } from '../shared/components/RecruitmentDialogs.jsx'
import {
  Orbit,
  Pill,
  RecruitmentShell,
  StepHead,
  Ticket,
  Tilt,
} from '../shared/components/RecruitmentShell.jsx'
import { HrField, Review, SearchableLookup } from '../shared/components/RecruitmentInputs.jsx'
import { EmployeeLookup } from '../shared/components/EmployeeLookup.jsx'
import { Gauge } from '../interview-assessment/Scores.jsx'
import {
  ALLOCATED_POINTS,
  RESULT_TEXT,
  RESULT_TONE,
  approvedBy,
  formResult,
  formTypeLabel,
  isEditable,
  totalRating,
} from './probationRules.js'
import {
  blankProbation,
  probationFormFromRecord,
  probationReviewSections,
  probationStepErrors,
  probationValidationFields,
} from './probationForm.js'
import ProbationPrintSheet from './ProbationPrintSheet.jsx'

// Legacy probation.php creates a draft; prf_uplines.php edits only comments and points.
const BASE = '/hr/recruitment/probation-evaluation'
const TITLE = 'Probation Evaluation'
const SUBTITLE = 'Performance Appraisal Form (PAF) for Probation Period'
const service = hrRecruitmentServices.probations
const STEP_NAMES = ['Employee & period', 'Evaluation criteria', 'Comments', 'Review']
const STATUS_TEXT = {
  DRAFT: 'Draft',
  INPROCESS: 'In process',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
}
const PROBATION_BANDS = [
  [0, 'NOT_ACCEPTABLE'],
  [71, 'ACCEPTABLE'],
]
const PROBATION_BAND_LABELS = {
  NOT_ACCEPTABLE: 'Not Acceptable',
  ACCEPTABLE: 'Acceptable',
  notRated: 'Not rated',
  soFar: ' · in progress',
}
const criteriaLines = (criteria) =>
  criteria.map((item) => ({ lineId: null, param: item.param, paramAr: item.paramAr, rating: '' }))
const STEP_OF = (key) =>
  key.startsWith('rating:') || key === 'lines' ? 1 : key === 'comment' || key === 'comments' ? 2 : 0

export default function ProbationPage() {
  return (
    <RecruitmentLoader
      current="probation"
      demo={false}
      title={TITLE}
      subtitle={SUBTITLE}
      param="evaluationId"
      load={service.getById}
      loadLookups={(signal) => service.getLookups({ signal })}
    >
      {({ lookups, record, editorKey }) => (
        <ProbationEditor key={editorKey} lookups={lookups} record={record} />
      )}
    </RecruitmentLoader>
  )
}

function ProbationEditor({ lookups, record: savedRecord }) {
  const navigate = useNavigate()
  const permissions = usePermissions()
  const editor = useRecruitmentForm({
    basePath: BASE,
    idKey: 'evaluationId',
    record: savedRecord,
    initialForm: savedRecord ? probationFormFromRecord(savedRecord) : blankProbation(),
    validationFields: ({ lines }) => probationValidationFields(lines),
  })
  const { form, record, set, patch, step, setStep } = editor
  const employee = form.employee
  const [employeeStatus, setEmployeeStatus] = useState(savedRecord ? 'ready' : 'idle')
  const [criteria, setCriteria] = useState({ status: savedRecord ? 'ready' : 'idle', items: [] })
  const employeeRequest = useRef(0)
  const criteriaRequest = useRef(0)
  const [newHire, setNewHire] = useState(null)
  const { search } = useLocation()
  const [prefillEmpNo] = useState(() => {
    if (savedRecord) return ''
    const value = new URLSearchParams(search).get('empNo') ?? ''
    return /^\d{1,15}$/.test(value) ? value : ''
  })
  const prefilled = useRef(false)
  const [saving, setSaving] = useState(false)
  const [dialog, setDialog] = useState(null)
  const saved = Boolean(record)
  const canSave = permissions.can(`HR.PROBATION_EVALUATIONS:${saved ? 'UPDATE' : 'CREATE'}`)
  const locked = !canSave || (saved && !isEditable(record.status))
  const canSubmit = Boolean(
    record && canSave && ['DRAFT', 'REJECTED'].includes(record.status) && !editor.pending,
  )
  const isResubmit = record?.approval?.cycles?.at(-1)?.status === 'REJECTED'
  const total = totalRating(form.lines)
  const result = formResult(form.lines)
  const rated = form.lines.filter((line) => line.rating !== '').length
  const stepErrors = probationStepErrors(form, {
    saved,
    employeeStatus,
    criteriaStatus: criteria.status,
  })
  Object.entries(editor.fieldErrors).forEach(([key, message]) => {
    stepErrors[STEP_OF(key)][key] = message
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
  const reviewSections = probationReviewSections(form, record, lookups.requestor, allErrors)
  const reviewProgress = reviewCompletion(reviewSections)
  const saveLabel = saving ? 'Saving...' : saved ? 'Save changes' : 'Save draft'
  const resultPill = result ? (
    <Pill tone={RESULT_TONE[result]}>{RESULT_TEXT[result]}</Pill>
  ) : (
    'Not rated yet'
  )
  useEffect(
    () => () => {
      employeeRequest.current += 1
      criteriaRequest.current += 1
    },
    [],
  )
  const setRating = (index, rating) =>
    patch((current) => ({
      lines: current.lines.map((line, row) => (row === index ? { ...line, rating } : line)),
    }))
  const searchEmployees = (query, options) => service.searchEmployees(query, options)
  // Joining date comes from the actual employee; it stays editable only before the first save.
  const selectEmployee = async (item) => {
    if (employee?.employeeNumber === item.employeeNumber && employeeStatus === 'ready') return
    const request = ++employeeRequest.current
    setEmployeeStatus('loading')
    setNewHire(null)
    patch({ employee: item, formDate: '' })
    try {
      const details = await service.employeeDetails(item.name)
      if (request !== employeeRequest.current) return
      patch({ employee: details, formDate: details.startDate || '' })
      setEmployeeStatus('ready')
      // New-hire journey: suggest the period (joining date → probation end from the offer) and
      // show the orientation outcomes. Optional: the form works the same without it.
      service
        .newHireContext(details.employeeNumber || item.employeeNumber)
        .then((context) => {
          if (request !== employeeRequest.current || !context) return
          setNewHire(context)
          patch((current) => ({
            fromDate: current.fromDate || context.joiningDate || '',
            toDate: current.toDate || context.dueDate || '',
          }))
        })
        .catch(() => {})
    } catch (error) {
      if (request !== employeeRequest.current) return
      setEmployeeStatus('error')
      editor.showProblem(
        error?.message ||
          'Could not load the selected employee details. Select the employee again to retry.',
      )
    }
  }
  // ?empNo= (offer journey, due list, orientation report): start with that new hire selected.
  useEffect(() => {
    if (!prefillEmpNo || prefilled.current) return
    prefilled.current = true
    service
      .newHireContext(prefillEmpNo)
      .then((context) => {
        if (context?.fullName)
          void selectEmployee({ employeeNumber: context.employeeNumber, name: context.fullName })
      })
      .catch((error) =>
        editor.showProblem(error?.message || 'Could not load the selected new hire.'),
      )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillEmpNo])
  // Legacy showDropInfo replaces criteria when the form type changes, never on a same-type reselect.
  const selectFormType = async (option) => {
    const formType = option.code
    if (form.formType === formType && criteria.status === 'ready' && form.lines.length) return
    const request = ++criteriaRequest.current
    patch({ formType, lines: [] })
    setCriteria({ status: 'loading', items: [] })
    try {
      const items = await service.criteria(formType)
      if (request !== criteriaRequest.current) return
      setCriteria({ status: 'ready', items })
      patch({ lines: criteriaLines(items) })
    } catch (error) {
      if (request !== criteriaRequest.current) return
      setCriteria({ status: 'error', items: [] })
      editor.showProblem(
        error?.message || 'Could not load the criteria. Select the form type again to retry.',
      )
    }
  }
  const save = async () => {
    if (locked || saving || editor.pending || !navigation.validateAll()) return
    setSaving(true)
    const isUpdate = Boolean(editor.recordId)
    try {
      const outcome = await editor.perform(
        async ({ saved: done }) => {
          const result = await service.save(editor.recordId, { ...form, employee })
          done(result)
          return result
        },
        {
          success: (result) =>
            recordFeedback('Probation evaluation', result.evaluationNumber, {
              updated: isUpdate,
              draft: true,
            }),
        },
      )
      if (outcome.status === 'success')
        editor.resetToSaved(outcome.value, probationFormFromRecord(outcome.value))
    } finally {
      setSaving(false)
    }
  }
  const submitForApproval = async () => {
    if (saving || editor.pending) return
    if (!canSave) return editor.showProblem('You do not have permission to update this evaluation.')
    if (!navigation.validateAll()) return
    setSaving(true)
    try {
      const outcome = await editor.perform(
        async ({ saved: confirmSaved }) => {
          let current = record
          if (!current || editor.dirty) {
            current = await service.save(editor.recordId, { ...form, employee })
            confirmSaved(current)
          }
          const result = await service.submitForApproval(current.evaluationId)
          confirmSaved(result.record)
          return result
        },
        {
          success: (result) =>
            `${result.record.evaluationNumber} was ${result.eventCode === 'RESUBMIT' ? 'resubmitted' : 'submitted'} for approval.`,
        },
      )
      if (outcome.status === 'success')
        editor.resetToSaved(outcome.value.record, probationFormFromRecord(outcome.value.record))
    } finally {
      setSaving(false)
    }
  }
  const leave = (path) => (editor.dirty && !locked ? setDialog({ path }) : navigate(path))
  const tools = [
    { icon: 'printer', label: 'Print', onClick: () => window.print(), visible: Boolean(record) && !editor.pending },
    { icon: 'chart-column', label: 'Report', onClick: () => leave(`${BASE}/report`) },
    { icon: 'file-plus', label: 'New evaluation', onClick: () => leave(BASE) },
    { icon: 'house', label: 'Home', onClick: () => navigate('/dashboard') },
  ].filter((tool) => tool.visible === undefined || tool.visible)
  const readOnly = (id, label, value) => (
    <HrField id={id} label={label}>
      <input id={id} className="ux-input zrv-hr-input" readOnly value={value ?? ''} />
    </HrField>
  )
  const criteriaHint = !form.formType
    ? 'Select Form name'
    : criteria.status === 'loading'
      ? 'Loading the criteria...'
      : criteria.status === 'error'
        ? 'Could not load the criteria of this form type. Select it again to retry.'
        : 'The criteria of this form type are not available.'
  const field = (id, key, label, required = false) => (
    <HrField id={id} label={label} required={required} error={errors[key]}>
      <input
        {...fieldProps(id, { error: errors[key] })}
        className="ux-input zrv-hr-input"
        type="date"
        value={form[key]}
        onChange={set(key)}
        aria-required={required || undefined}
        min={key === 'toDate' ? form.fromDate || undefined : undefined}
      />
    </HrField>
  )

  return (
    <>
      <RecruitmentShell
        current="probation"
        approvalReady={Boolean(editor.record) && !editor.dirty}
        title={TITLE}
        subtitle={SUBTITLE}
        flowStatus={
          record
            ? `${record.evaluationNumber} · ${STATUS_TEXT[record.status] || record.status}`
            : null
        }
        tools={tools}
        primary={{ label: saveLabel, icon: 'save', onClick: save }}
        secondaryAction={
          canSubmit
            ? {
                icon: 'send',
                label: saving
                  ? 'Submitting...'
                  : isResubmit
                    ? 'Resubmit for approval'
                    : 'Submit for approval',
                onClick: submitForApproval,
                disabled: saving || editor.pending,
              }
            : null
        }
        feedback={editor.feedback}
        feedbackMode="toast"
        onDismissFeedback={editor.dismiss}
        pendingMessage={saving || editor.pending ? 'Saving probation evaluation' : null}
        locked={locked}
        pending={editor.pending}
        focusError={editor.focusError}
        banner={
          !locked ? (
            <p className="zrv-hr-draft-note">
              <OrvexaIcon name="info" size={17} />
              <span>
                {saved ? (
                  <>
                    <strong>Save changes</strong> updates the ratings, Comments and Suggestion.
                    Every criterion and both comments are required. Approval submission is a
                    separate action.
                  </>
                ) : (
                  <>
                    <strong>Save draft</strong> creates the evaluation. Ratings are optional on the
                    first save. Comments and Suggestion become editable after saving.
                  </>
                )}
              </span>
            </p>
          ) : null
        }
        ticket={
          <Ticket
            avatar={initials(employee?.name)}
            code="PAF · 1064"
            items={[
              { k: 'Evaluation no.', v: record?.evaluationNumber || 'Assigned on save' },
              { k: 'Created', v: record?.createdAt ? enDate(record.createdAt) : 'Set on save' },
              { k: 'Employee', v: employee?.name || 'Not selected', big: true },
              { k: 'Form type', v: formTypeLabel(form.formType) || '—' },
              { k: 'Total', v: `${total}/100` },
              { k: 'Evaluation Result', v: resultPill },
              {
                k: 'Approval status',
                v: (
                  <Pill
                    tone={
                      record?.status === 'REJECTED'
                        ? 'bad'
                        : record?.status === 'APPROVED'
                          ? 'ok'
                          : 'warn'
                    }
                  >
                    {STATUS_TEXT[record?.status] || 'Draft'}
                  </Pill>
                ),
              },
            ]}
          />
        }
        steps={STEP_NAMES.map((name, index) => [
          name,
          index === 1 && form.lines.length
            ? `${rated}/${form.lines.length} rated`
            : doneSteps[index]
              ? 'Done'
              : 'To do',
        ])}
        step={step}
        onStep={setStep}
        doneSteps={doneSteps}
        lockedSteps={navigation.lockedSteps}
        onContinue={navigation.validateStep}
        finalLabel={saveLabel}
        onFinal={save}
        side={
          <>
            <Tilt aria-label="Evaluation overview">
              <div className="zrv-hr-dark__top">
                <span className="zrv-hr-mono">{employee?.employeeNumber || 'Draft'}</span>
              </div>
              <div className="zrv-hr-dark__who">
                <span className="zrv-hr-dark__av">{initials(employee?.name)}</span>
                <div>
                  <h3 className="zrv-hr-dark__title">{employee?.name || 'Select Employee'}</h3>
                  <div className="zrv-hr-dark__sub">
                    {employee ? employee.position || '—' : 'Employee details appear here'}
                  </div>
                </div>
              </div>
              <div className="zrv-hr-dark__badges">
                <span>{formTypeLabel(form.formType) || 'Select Form Type'}</span>
                <span>{employee?.departmentName || 'Department'}</span>
              </div>
            </Tilt>
            <Orbit
              done={reviewProgress.complete}
              total={reviewProgress.total}
              hint={
                saved
                  ? 'Complete all ratings, Comments and Suggestion.'
                  : 'Complete employee details and the evaluation period to save a draft.'
              }
            />
            {step === 1 ? (
              <section className="zrv-hr-scorecard zrv-hr-card">
                <Gauge
                  total={total}
                  max={100}
                  bands={PROBATION_BANDS}
                  rated={rated}
                  count={form.lines.length}
                  labels={PROBATION_BAND_LABELS}
                />
              </section>
            ) : (
              <section className="zrv-hr-scorecard zrv-hr-card">
                <b>{total}</b>
                <span> Total / 100 · {form.lines.length} criteria</span>
                <p>Evaluation Result: {resultPill}</p>
              </section>
            )}
          </>
        }
      >
        {step === 0 && (
          <>
            <StepHead title="Employee & period" />
            <div className="zrv-hr-grid zrv-hr-is-4">
              <HrField id="pa-type" label="Form Type" required={!saved} error={errors.formType}>
                <SearchableLookup
                  id="pa-type"
                  value={form.formType}
                  customValue={formTypeLabel(form.formType)}
                  onChange={selectFormType}
                  disabled={saved}
                  error={errors.formType}
                  required={!saved}
                  placeholder="Select Form Type"
                  options={lookups.probation.formTypes.map((item) => ({
                    code: item.code,
                    name: formTypeLabel(item.code),
                  }))}
                />
              </HrField>
              {saved ? (
                readOnly('pa-emp', 'Employee Name', employee?.name)
              ) : (
                <EmployeeLookup
                  id="pa-emp"
                  label="Employee Name"
                  required
                  value={employee}
                  onPick={selectEmployee}
                  error={
                    employeeStatus === 'error'
                      ? 'Could not load employee details. Select the employee again to retry.'
                      : errors.employee
                  }
                  searchService={searchEmployees}
                  cacheKey="probation-evaluation-employees"
                />
              )}
              {readOnly('pa-no', 'Employee Number', employee?.employeeNumber)}
              {saved
                ? readOnly('pa-joining', 'Joining Date', form.formDate)
                : field('pa-joining', 'formDate', 'Joining Date')}
              {readOnly('pa-title', 'Job Title', employee?.position)}
              {readOnly('pa-grade', 'Job Grade', employee?.grade)}
              {readOnly('pa-dept', 'Department', employee?.departmentName)}
              {saved ? (
                <>
                  {readOnly('pa-from', 'Evaluation Period From', form.fromDate)}
                  {readOnly('pa-to', 'Evaluation Period To', form.toDate)}
                </>
              ) : (
                <>
                  {field('pa-from', 'fromDate', 'Evaluation Period From', true)}
                  {field('pa-to', 'toDate', 'Evaluation Period To', true)}
                </>
              )}
            </div>
            {employeeStatus === 'loading' && (
              <p className="zrv-admin-hint" role="status">
                Loading employee details...
              </p>
            )}
            {criteria.status === 'loading' && (
              <p className="zrv-admin-hint" role="status">
                Loading evaluation criteria...
              </p>
            )}
            {criteria.status === 'error' && (
              <p className="zrv-admin-hint">
                Select the form type again to retry loading its criteria.
              </p>
            )}
            {!saved && newHire && <NewHireSummary context={newHire} />}
          </>
        )}
        {step === 1 && (
          <>
            <StepHead
              title="Evaluation criteria"
              desc={
                locked
                  ? `Saved scores for each of the ${ALLOCATED_POINTS}-point criteria.`
                  : `Each criterion is allocated ${ALLOCATED_POINTS} points; ${saved ? 'every criterion needs points from 1 to 5.' : 'points are optional until the first save.'}`
              }
            />
            {form.lines.length === 0 ? (
              <p className={errors.lines ? 'zrv-auth-field-error' : undefined}>
                {errors.lines ||
                  (saved
                    ? 'This evaluation has no saved criteria. Save the form type and criteria again to populate it.'
                    : criteriaHint)}
              </p>
            ) : (
              <div
                className="zrv-hr-rows zrv-hr-probation-rows"
                role="list"
                aria-label="Evaluation Criteria"
              >
                {form.lines.map((line, index) => (
                  <div
                    className={`zrv-hr-row zrv-hr-probation-row${line.rating !== '' && line.rating != null ? ' zrv-hr-is-rated' : ''}${errors[`rating:${index}`] ? ' zrv-hr-is-bad' : ''}`}
                    role="listitem"
                    style={{ '--i': index }}
                    key={line.lineId ?? index}
                  >
                    <span className="zrv-hr-row__n" aria-hidden="true">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="zrv-hr-row__l zrv-hr-probation-row__label">
                      {line.param}
                      {line.paramAr && (
                        <small lang="ar" dir="rtl">
                          {line.paramAr}
                        </small>
                      )}
                    </span>
                    <span
                      className="zrv-hr-probation-row__alloc"
                      aria-label={`${ALLOCATED_POINTS} points allocated`}
                    >
                      {ALLOCATED_POINTS}
                      <small>pts</small>
                    </span>
                    <div
                      className="zrv-hr-pips zrv-hr-probation-row__rating"
                      role="radiogroup"
                      aria-label={`Rating for ${line.param || `criterion ${index + 1}`}`}
                      aria-required={saved || undefined}
                      aria-invalid={Boolean(errors[`rating:${index}`]) || undefined}
                      aria-describedby={
                        errors[`rating:${index}`] ? `pa-rating-${index}-error` : undefined
                      }
                      data-val={Number(line.rating) || 0}
                    >
                      {[1, 2, 3, 4, 5].map((rating) => (
                        <label key={rating}>
                          <input
                            type="radio"
                            name={`pa-rating-${index}`}
                            value={rating}
                            checked={Number(line.rating) === rating}
                            onChange={() => setRating(index, String(rating))}
                            required={saved}
                            disabled={locked}
                            aria-label={`${rating} out of ${ALLOCATED_POINTS} points`}
                          />
                          <span aria-hidden="true">{rating}</span>
                        </label>
                      ))}
                    </div>
                    {errors[`rating:${index}`] && (
                      <p
                        id={`pa-rating-${index}-error`}
                        className="zrv-hr-row__error zrv-auth-field-error"
                        role="alert"
                      >
                        {errors[`rating:${index}`]}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
            {errors.lines && form.lines.length > 0 && (
              <p className="zrv-auth-field-error" role="alert">
                {errors.lines}
              </p>
            )}
            <p className="zrv-hr-mt">
              Total: <b>{total}</b> / 100 · Evaluation Result: {resultPill} · Not Acceptable from 0%
              to 70%, Acceptable from 71% to 100%.
            </p>
          </>
        )}
        {step === 2 && (
          <>
            <StepHead
              title="Comments"
              desc={
                saved
                  ? 'Comments and Suggestion are required to save.'
                  : 'Comments and Suggestion become editable after the first save.'
              }
            />
            <div className="zrv-hr-grid zrv-hr-is-2">
              {readOnly(
                'pa-prepared',
                'Prepared & Agreed by',
                saved ? record.preparedBy : lookups.requestor?.fullName,
              )}
              {readOnly('pa-approved', 'Approved by', approvedBy(record?.status))}
              <HrField id="pa-comment" label="Comments" required={saved} error={errors.comment}>
                <textarea
                  {...fieldProps('pa-comment', { error: errors.comment })}
                  className="ux-textarea zrv-hr-input"
                  value={form.comment}
                  onChange={set('comment')}
                  readOnly={!saved}
                  maxLength={500}
                  aria-required={saved}
                  placeholder={!saved ? 'Available after the first save' : 'Enter your comments'}
                />
              </HrField>
              <HrField id="pa-comments" label="Suggestion" required={saved} error={errors.comments}>
                <textarea
                  {...fieldProps('pa-comments', { error: errors.comments })}
                  className="ux-textarea zrv-hr-input"
                  value={form.comments}
                  onChange={set('comments')}
                  readOnly={!saved}
                  maxLength={500}
                  aria-required={saved}
                  placeholder={!saved ? 'Available after the first save' : 'Enter your suggestion'}
                />
              </HrField>
            </div>
          </>
        )}
        {step === 3 && (
          <>
            <StepHead title="Review probation evaluation" />
            <Review
              sections={reviewSections}
              {...reviewProgress}
              formTitle="Probation Evaluation"
              reference={record?.evaluationNumber}
              approvalStatus={STATUS_TEXT[record?.status] || 'Draft'}
            />
            <ProbationApprovalProgress approval={record?.approval} />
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
      <div className="zrv-hr--probation zrv-hr--print-cover" aria-hidden="true">
        <ProbationPrintSheet
          form={form}
          record={record}
          lookups={lookups}
          totalRating={total}
          resultLabel={result ? RESULT_TEXT[result] : undefined}
          preparedBy={saved ? record.preparedBy : lookups.requestor?.fullName}
          approvedBy={approvedBy(record?.status)}
        />
      </div>
    </>
  )
}

const APPROVAL_STATUS = Object.freeze({
  IN_PROCESS: ['In approval', 'warn'],
  RETURNED: ['Returned for correction', 'warn'],
  APPROVED: ['Approved', 'ok'],
  REJECTED: ['Rejected', 'bad'],
  CANCELLED: ['Cancelled', 'bad'],
})
const when = (value) =>
  value
    ? new Date(value).toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''

const ACTIVITY_TEXT = Object.freeze({
  COMPLETED: ['Completed', 'ok'],
  NOT_COMPLETED: ['Not completed', 'bad'],
  PENDING: ['Pending', 'warn'],
})

// Read-only context for the evaluator: the probation end and the new hire's orientation outcomes.
function NewHireSummary({ context }) {
  const activities = context.orientation?.activities ?? []
  return (
    <section className="zrv-hr-newhire" aria-label="New-hire context">
      <p className="zrv-admin-hint">
        {context.dueDate
          ? `Probation ends ${enDate(context.dueDate)}${context.probationaryPeriod ? ` (offer: ${context.probationaryPeriod})` : ' (standard 3 months)'}.`
          : 'No joining date recorded for this employee.'}
      </p>
      {context.orientation ? (
        <>
          <h3 className="zrv-hr-newhire__title">
            Orientation {context.orientation.reference || ''}
          </h3>
          <ul className="zrv-hr-newhire__list">
            {activities.map((item, index) => {
              const [label, tone] = ACTIVITY_TEXT[item.activityStatus] ?? ['Not started', 'warn']
              return (
                <li key={`${item.activity}-${index}`}>
                  <span>{item.activity}</span>
                  <Pill tone={tone}>{label}</Pill>
                  {item.activityRemarks && <small>{item.activityRemarks}</small>}
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <p className="zrv-admin-hint">No orientation training recorded for this employee.</p>
      )}
    </section>
  )
}

function ProbationApprovalProgress({ approval }) {
  if (!approval) return null
  if (!approval.cycles.length) {
    return (
      <section className="zrv-hr-approval" aria-label="Approval progress">
        <header className="zrv-hr-approval__head">
          <OrvexaIcon name="route" className="size-4" />
          <b>Approval</b>
        </header>
        <p className="zrv-hr-approval__muted">
          {approval.live
            ? 'Not submitted yet. Submit this evaluation when it is ready.'
            : 'Workflow Manager V2 is not live for probation evaluations yet.'}
        </p>
      </section>
    )
  }

  return approval.cycles.map((cycle) => {
    const [label, tone] = APPROVAL_STATUS[cycle.status] ?? [cycle.status, 'warn']
    const currentStage = cycle.stages.find((stage) => stage.stageNo === cycle.currentStageNo)
    return (
      <section
        key={cycle.cycleNo}
        className="zrv-hr-approval"
        aria-label={`Approval cycle ${cycle.cycleNo}`}
      >
        <header className="zrv-hr-approval__head">
          <OrvexaIcon name="route" className="size-4" />
          <b>Cycle {cycle.cycleNo}</b>
          <Pill tone={tone}>{label}</Pill>
        </header>
        <p className="zrv-hr-approval__summary">
          {cycle.submittedByName ? `Submitted by ${cycle.submittedByName}. ` : ''}
          {cycle.status === 'IN_PROCESS' && currentStage
            ? `Waiting at ${currentStage.levelName}.`
            : label}
        </p>
        {cycle.stages.length > 0 && (
          <ol className="zrv-hr-approval__levels">
            {cycle.stages.map((stage) => {
              const state =
                stage.status === 'APPROVED'
                  ? 'done'
                  : stage.status === 'SKIPPED'
                    ? 'skipped'
                    : ['REJECTED', 'CANCELLED', 'RETURNED'].includes(stage.status)
                      ? 'stopped'
                      : stage.stageNo === cycle.currentStageNo
                        ? 'current'
                        : 'waiting'
              return (
                <li key={stage.stageNo} data-state={state}>
                  <OrvexaIcon
                    name={
                      state === 'done'
                        ? 'circle-check'
                        : state === 'current'
                          ? 'loader'
                          : state === 'stopped'
                            ? 'circle-x'
                            : 'circle'
                    }
                    className="size-4"
                  />
                  <span>
                    <b>{stage.levelName}</b>
                    <small>{stage.status}</small>
                  </span>
                </li>
              )
            })}
          </ol>
        )}
        {cycle.actions.length > 0 && (
          <details className="zrv-hr-approval__history">
            <summary>History ({cycle.actions.length})</summary>
            <ul>
              {cycle.actions.map((action, index) => (
                <li key={`${action.actedAt}-${index}`}>
                  <b>{String(action.actionCode).toLowerCase().replaceAll('_', ' ')}</b>
                  {action.actorName && <> · {action.actorName}</>}
                  {action.toName && <> → {action.toName}</>}
                  <small>{when(action.actedAt)}</small>
                  {action.comment && <q>{action.comment}</q>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    )
  })
}
