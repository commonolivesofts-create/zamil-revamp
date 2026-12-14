import { useEffect, useMemo, useState } from 'react'
import ContentSkeleton from '@/components/feedback/ContentSkeleton.jsx'
import { useNavigate } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import useAuth from '@/features/auth/useAuth.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import usePermissions from '@/features/access/usePermissions.js'
import { ConfirmDialog } from '@/features/security-administration/components/AdminUi.jsx'
import GlobalErrorScreen from '@/components/feedback/GlobalErrorScreen.jsx'
import { deleteFeedback, recordFeedback } from '@/components/feedback/actionFeedback.js'
import { isGlobalDataLoadFailure } from '@/services/api/apiClient.js'
import { COMMON_TEXT } from '../shared/text/commonText.js'
import { REQUISITION_TEXT as T } from '../shared/text/requisitionText.js'
import { attachmentsSupported, hrRecruitmentServices } from '../shared/hrRecruitmentService.js'
import { businessToday, enDate } from '../shared/hrFormat.js'
import { useRecruitmentForm } from '../shared/useRecruitmentForm.js'
import RequisitionPrintSheet from './RequisitionPrintSheet.jsx'
import { RecruitmentLoader } from '../shared/components/RecruitmentLoader.jsx'
import { NewFormDialog } from '../shared/components/RecruitmentDialogs.jsx'
import {
  Orbit,
  Pill,
  RecruitmentShell,
  StepHead,
  Tilt,
} from '../shared/components/RecruitmentShell.jsx'
import { EmployeePicker } from '../shared/components/EmployeePicker.jsx'
import { fieldProps } from '@/features/security-administration/adminForms.js'
import { HR_RECRUITMENT_ACTIONS as ACTIONS } from '../shared/hrRecruitmentActions.js'
import {
  ChoiceCards,
  ExpTrack,
  FileDrop,
  HrField,
  MultiTiles,
  Review,
  SearchableLookup,
  TagInput,
} from '../shared/components/RecruitmentInputs.jsx'
import {
  blankRequisition,
  EDUCATION_FIELDS,
  EMPLOYMENT_TYPES,
  EXPERIENCE_BANDS,
  isRequisitionLocked,
  leadTime,
  REQUISITION_TYPES,
  requisitionFormFromRecord,
  requisitionFieldIssues,
  requisitionPayload,
  requisitionProgress,
  REQUISITION_VALIDATION_FIELDS,
  SAUDIZATION_OPTIONS,
  WORK_LOCATIONS,
} from './requisitionModel.js'
import { ApprovalProgress } from './ApprovalProgress.jsx'

const BASE = '/hr/recruitment/requisition'
const service = hrRecruitmentServices.requisitions

export default function RequisitionPage() {
  return (
    <RecruitmentLoader
      current="requisition"
      title={T.title}
      param="requisitionId"
      load={service.getById}
      loadLookups={(signal) => service.getLookups({ signal })}
    >
      {({ lookups, lookupStatus, lookupGlobalError, reloadLookups, record, editorKey }) => (
        <RequisitionEditor
          key={editorKey}
          lookups={lookups}
          lookupStatus={lookupStatus}
          lookupGlobalError={lookupGlobalError}
          reloadLookups={reloadLookups}
          record={record}
        />
      )}
    </RecruitmentLoader>
  )
}

const nameOf = (options, id) => options.find((option) => option.id === id)?.name ?? ''

const jobTitleOption = (item) => ({
  code: JSON.stringify([item.id, item.departmentId, item.sectionId]),
  id: item.id,
  jobId: item.id,
  departmentId: item.departmentId,
  departmentName: item.departmentName,
  sectionId: item.sectionId,
  sectionName: item.sectionName,
  jobGrade: item.jobGrade,
  name: item.name,
  description: [item.departmentName, item.sectionName].filter(Boolean).join(' | '),
})

function RequisitionEditor({
  lookups,
  lookupStatus,
  lookupGlobalError,
  reloadLookups,
  record: savedRecord,
}) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const permissions = usePermissions()
  const today = businessToday()
  const loggedInName = user?.fullName?.trim() || ''
  const editor = useRecruitmentForm({
    basePath: BASE,
    idKey: 'requisitionId',
    record: savedRecord,
    initialForm: savedRecord
      ? requisitionFormFromRecord(savedRecord, today)
      : blankRequisition(today),
    validationFields: REQUISITION_VALIDATION_FIELDS,
  })
  const { form, set, record, step, setStep } = editor
  const [dialog, setDialog] = useState(null)
  const [showErrors, setShowErrors] = useState(false)
  const [saving, setSaving] = useState(false)
  const [furthestUnlocked, setFurthestUnlocked] = useState(0)
  // Bumped after a submit so the approval progress reloads.
  const [approvalVersion, setApprovalVersion] = useState(0)
  const [searchAllJobs, setSearchAllJobs] = useState(false)
  const jobs = lookups.jobs
  const jobsLoading = lookupStatus === 'loading'
  const sectionsResource = useResource(
    form.departmentId ? `hr-requisition-sections:${form.departmentId}` : null,
    (signal) => service.getSections(form.departmentId, { signal }),
  )
  const scopedJobsResource = useResource(
    form.departmentId && form.sectionId
      ? `hr-requisition-jobs:${form.departmentId}:${form.sectionId}`
      : null,
    (signal) => service.getJobs(form.departmentId, form.sectionId, { signal }),
  )
  // The job-title choices (the EBS list can be long) are built once per list, not on every
  // keystroke in the form.
  const scopedJobs =
    form.departmentId && form.sectionId && !searchAllJobs ? scopedJobsResource.data : null
  const useScopedJobs = Boolean(form.departmentId && form.sectionId && !searchAllJobs)
  const jobTitleOptions = useMemo(
    () => (useScopedJobs ? (scopedJobs ?? []) : jobs).map(jobTitleOption),
    [useScopedJobs, scopedJobs, jobs],
  )
  // In-process and approved requisitions are read-only for everyone, HR included (the server
  // refuses the save); HR recruitment actions on approved ones are separate from this form.
  const locked = isRequisitionLocked(record?.status)
  const canSave = record
    ? permissions.can(ACTIONS.REQUISITION_UPDATE)
    : permissions.can(ACTIONS.REQUISITION_CREATE)
  const canDelete = Boolean(
    record && record.status === 'Draft' && permissions.can(ACTIONS.REQUISITION_DELETE),
  )
  const canRemoveAttachment = permissions.can(ACTIONS.REQUISITION_MANAGE_ATTACHMENTS)
  // The backend trims the name and echoes it back; send it trimmed so the echo matches.
  const budgetName = form.replacementFor.trim()
  const budget = useResource(budgetName ? `hr-requisition-budget:${budgetName}` : null, (signal) =>
    service.getBudget(budgetName, { signal }),
  )
  const budgetGlobalError =
    budget.status === 'error' &&
    (isGlobalDataLoadFailure(budget.error) || budget.error?.code === 'ABORTED')
  const blockingDataError = lookupGlobalError || budgetGlobalError
  const retryFailedLookups = () => {
    if (lookupGlobalError) reloadLookups()
    if (budgetGlobalError) budget.reload()
  }
  const grandfather = Boolean(
    record &&
    !record.requisitionType &&
    record.headcount == null &&
    !record.employmentType &&
    !record.workLocation &&
    !record.saudizationRequired,
  )
  const progress = requisitionProgress(form, 4, { grandfather })
  const fieldIssues = requisitionFieldIssues(form)
  const [duplicateQuery, setDuplicateQuery] = useState(null)
  useEffect(() => {
    const jobName = form.jobTitle.trim()
    const timer = setTimeout(() => {
      setDuplicateQuery(
        jobName && form.departmentName.trim() && form.workLocation
          ? {
              jobName,
              deptName: form.departmentName.trim(),
              workLocation: form.workLocation,
              excludeId: record?.requisitionId,
            }
          : null,
      )
    }, 400)
    return () => clearTimeout(timer)
  }, [form.jobTitle, form.departmentName, form.workLocation, record?.requisitionId])
  const duplicates = useResource(
    duplicateQuery
      ? `hr-requisition-duplicates:${duplicateQuery.jobName}:${duplicateQuery.deptName}:${duplicateQuery.workLocation}:${duplicateQuery.excludeId ?? 'new'}`
      : null,
    (signal) => service.checkDuplicates(duplicateQuery, { signal }),
  )
  const firstProblemStep = Math.min(
    ...[
      ...progress.missing.map((check) => check.step),
      ...fieldIssues.map((issue) => issue.step),
      3,
    ],
  )
  const unlockedStep = Math.max(furthestUnlocked, progress.unlockedStep)
  // Keep completed steps available when an earlier answer is edited again.
  if (unlockedStep > furthestUnlocked) setFurthestUnlocked(unlockedStep)
  // Navigation state must not open a future step on an incomplete form.
  if (step > unlockedStep) setStep(unlockedStep)
  const continueStep = () => {
    const missing = progress.missing.filter((check) => check.step === step)
    if (!missing.length && !fieldIssues.some((issue) => issue.step === step)) return true
    setShowErrors(true)
    editor.reject(step)
    return false
  }
  const errors = {
    ...(showErrors
      ? Object.fromEntries(
          progress.missing.map((check) => [check.key, `Please complete ${check.label}.`]),
        )
      : {}),
    ...(showErrors
      ? Object.fromEntries(fieldIssues.map(({ key, message }) => [key, message]))
      : {}),
    ...editor.fieldErrors,
  }
  const lead = leadTime(today, form.neededDate)
  const department = form.departmentName || nameOf(lookups.departments, form.departmentId)
  const lookupErrors = lookups.lookupErrors ?? []
  const lookupNotice =
    lookupStatus === 'loading' ? (
      <ContentSkeleton variant="inline" label="Preparing form options" />
    ) : blockingDataError ? (
      <div className="zrv-global-error-slot">
        <GlobalErrorScreen inline onRetry={retryFailedLookups} retryAll={false} />
      </div>
    ) : lookupStatus === 'error' || lookupErrors.length ? (
      <div className="zrv-admin-state zrv-admin-state--error" role="alert">
        <p>
          Some form options could not be loaded. You can still enter job title and replacement
          details directly; retry to reload available choices.
        </p>
        <button type="button" className="btn-secondary" onClick={reloadLookups}>
          Retry
        </button>
      </div>
    ) : null
  const bands = EXPERIENCE_BANDS
  const statusLabel = T.status[record?.status ?? 'NEW']
  const isDraft = Boolean(record && record.status === 'Draft')
  const saveLabel = isDraft ? T.primary : 'Save Changes'
  const packageValue =
    form.totalPackage !== '' ? form.totalPackage : (budget.data?.totalPackage ?? '')
  const body = () => requisitionPayload({ ...form, totalPackage: packageValue })
  const updateJobTitle = (jobTitle, selectedJob = null) => {
    const job = selectedJob ?? jobs.find((item) => item.name === jobTitle)
    if (!job) return
    editor.patch({
      jobTitle: job.name,
      jobId: String(job.jobId ?? job.id),
      departmentId: job.departmentId,
      departmentName: job.departmentName,
      sectionId: job.sectionId,
      sectionName: job.sectionName,
      jobGrade: job.jobGrade || '',
    })
  }
  const updateDepartment = (option) => {
    setSearchAllJobs(false)
    editor.patch({
      departmentId: option.id,
      departmentName: option.name,
      sectionId: '',
      sectionName: '',
      jobId: '',
      jobTitle: '',
    })
  }
  const updateSection = (option) => {
    setSearchAllJobs(false)
    editor.patch({
      sectionId: option.id,
      sectionName: option.name,
      jobId: '',
      jobTitle: '',
    })
  }

  const save = async () => {
    if (saving || editor.pending) return
    if (progress.missing.length || fieldIssues.length) {
      setShowErrors(true)
      editor.reject(firstProblemStep)
      return
    }
    setSaving(true)
    const isUpdate = Boolean(editor.recordId)
    try {
      return await editor.perform(
        async ({ saved }) => {
          const result = await service.saveDraft(
            editor.recordId,
            body(),
            form.requestDate || today,
            form.attachments,
          )
          saved(result)
          return result
        },
        {
          success: (result) =>
            recordFeedback('Personnel requisition', result.requisitionNumber, {
              updated: isUpdate,
              draft: true,
            }),
        },
      )
    } finally {
      setSaving(false)
    }
  }

  const saveFromReview = () => {
    if (progress.missing.length || fieldIssues.length) {
      setShowErrors(true)
      editor.reject(firstProblemStep)
      return
    }
    save()
  }
  // Saves unsaved answers first, then hands the requisition to its approval workflow.
  const canSubmit = Boolean(
    record &&
    canSave &&
    !editor.dirty &&
    !editor.pending &&
    ['Draft', 'Rejected'].includes(record.status),
  )
  const resubmit = record?.status === 'Rejected'
  const askSubmit = () => {
    if (progress.missing.length || fieldIssues.length) {
      setShowErrors(true)
      editor.reject(firstProblemStep)
      return
    }
    setDialog('submit')
  }
  const submitForApproval = async () => {
    if (saving || editor.pending) return
    setSaving(true)
    try {
      const outcome = await editor.perform(
        async ({ saved }) => {
          let current = record
          if (!current || editor.dirty) {
            current = await service.saveDraft(
              editor.recordId,
              body(),
              form.requestDate || today,
              form.attachments,
            )
            saved(current)
          }
          const result = await service.submitForApproval(current.requisitionId)
          saved(result.record)
          return result
        },
        {
          successTitle: 'Submitted',
          success: (result) =>
            result.resumed
              ? T.submitted.resumed(result.record.requisitionNumber)
              : result.eventCode === 'RESUBMIT'
                ? T.submitted.resubmitted(result.record.requisitionNumber)
                : T.submitted.submitted(result.record.requisitionNumber),
        },
      )
      if (outcome.status === 'success') setApprovalVersion((value) => value + 1)
      setDialog(null)
    } finally {
      setSaving(false)
    }
  }
  const removeAttachment = async (file) => {
    if (!record?.requisitionId || !file?.attachmentId || !canRemoveAttachment) return
    const outcome = await editor.perform(
      async () => {
        await service.removeAttachment(record.requisitionId, file.attachmentId)
        return true
      },
      { success: T.files.removed(file.fileName) },
    )
    if (outcome.status === 'success') {
      editor.resetToSaved(record, {
        ...form,
        attachments: form.attachments.filter((item) => item.attachmentId !== file.attachmentId),
      })
    }
  }
  const deleteDraft = () =>
    editor
      .perform(
        async () => {
          await service.deleteDraft(record.requisitionId)
          return true
        },
        {
          success: deleteFeedback(
            'Personnel requisition',
            record.requisitionNumber || record.requisitionId,
          ),
        },
      )
      .then((outcome) => {
        if (outcome.status === 'success') navigate(BASE, { replace: true })
        else setDialog(null)
      })
  // Leaving with unsaved answers asks first (New form and Report).
  const leave = (path) => (editor.dirty ? setDialog({ path }) : navigate(path))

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
      onClick: () => leave(`${BASE}/report`),
    },
    ...(canDelete
      ? [
          {
            icon: 'trash-2',
            label: T.deleteAction,
            onClick: () => setDialog('delete'),
            disabled: editor.pending,
          },
        ]
      : []),
    {
      icon: 'file-plus',
      label: T.report.newRequisition,
      onClick: () => leave(BASE),
    },
    {
      icon: 'house',
      label: COMMON_TEXT.home,
      onClick: () => navigate('/dashboard'),
    },
  ].filter((tool) => tool.visible === undefined || tool.visible)
  const ticketStatus = record?.ticketStatus || T.ticket.open
  const selectedEducation = EDUCATION_FIELDS.filter(([key]) => form[key] === 'yes').map(
    ([, label]) => label,
  )
  const skillList = form.skills
    ? form.skills
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : []
  const selectedEducationCodes = EDUCATION_FIELDS.filter(([key]) => form[key] === 'yes').map(
    ([key]) => key,
  )
  const educationOptions = EDUCATION_FIELDS.map(([code, name], index) => ({
    code,
    name,
    level: index + 1,
  }))
  const experienceOptions = bands.map((code) => ({ code, name: code }))
  const reviewChecks = new Map(progress.checks.map((check) => [check.key, check.ok]))
  const reviewField = (label, value, checkKey = null) => {
    const hasValue =
      value !== null &&
      value !== undefined &&
      String(value).trim() !== '' &&
      value !== COMMON_TEXT.dash
    return {
      label,
      value: hasValue ? value : '',
      hasValue,
      required: checkKey ? reviewChecks.has(checkKey) : false,
      complete: checkKey ? Boolean(reviewChecks.get(checkKey)) : hasValue,
    }
  }
  const reviewSections = [
    {
      title: 'Position and request details',
      rows: [
        reviewField(T.labels.requester, form.requesterName),
        reviewField(T.labels.requestDate, enDate(form.requestDate)),
        reviewField(T.labels.jobTitle, form.jobTitle, 'jobTitle'),
        reviewField(T.labels.department, department, 'departmentId'),
        reviewField(T.labels.neededDate, enDate(form.neededDate), 'neededDate'),
        reviewField(T.labels.requisitionType, form.requisitionType, 'requisitionType'),
        reviewField(T.labels.headcount, form.headcount, 'headcount'),
        reviewField(T.labels.employmentType, form.employmentType, 'employmentType'),
        reviewField(T.labels.jobGrade, form.jobGrade),
        reviewField(T.labels.workLocation, form.workLocation, 'workLocation'),
        ...(record
          ? [
              reviewField(
                T.labels.ticketStatus,
                <Pill tone={record.ticketStatus === 'Close' ? 'ok' : 'warn'}>
                  {T.report.ticketStatus[record.ticketStatus || 'Open']}
                </Pill>,
              ),
              ...(record.acceptedDate
                ? [reviewField('Offer accepted date', enDate(record.acceptedDate))]
                : []),
              ...(record.closedDate
                ? [reviewField('Filled / closed date', enDate(record.closedDate))]
                : []),
            ]
          : []),
      ],
    },
    {
      title: 'Reason and budget',
      rows: [
        reviewField(
          T.labels.reason,
          form.reason === 'REPLACEMENT'
            ? 'Replacement'
            : form.reason === 'ADDITION'
              ? 'Additional headcount'
              : '',
          'reason',
        ),
        reviewField(
          form.reason === 'REPLACEMENT' ? T.labels.replacementFor : T.labels.additionReason,
          form.reason === 'REPLACEMENT'
            ? form.replacementFor
            : form.reason === 'ADDITION'
              ? form.additionReason
              : '',
          form.reason === 'REPLACEMENT'
            ? 'replacementFor'
            : form.reason === 'ADDITION'
              ? 'additionReason'
              : null,
        ),
        reviewField(
          T.labels.budgeted,
          form.budgeted === 'yes' ? 'Yes' : form.budgeted === 'no' ? 'No' : '',
          'budgeted',
        ),
        reviewField(
          T.labels.budgetedSalary,
          form.budgeted === 'yes' ? form.budgetedSalary : '',
          'budgetedSalary',
        ),
        reviewField(T.labels.basicSalary, packageValue),
        reviewField(T.labels.salaryMin, form.salaryMin),
        reviewField(T.labels.salaryMax, form.salaryMax),
        reviewField(T.labels.saudizationRequired, form.saudizationRequired, 'saudizationRequired'),
        ...(form.saudizationRequired === 'No'
          ? [
              reviewField(
                T.labels.saudizationJustification,
                form.saudizationJustification,
                'saudizationJustification',
              ),
            ]
          : []),
        reviewField(T.labels.remark, form.remark),
      ],
    },
    {
      title: 'Candidate requirements',
      rows: [
        reviewField(T.labels.education, selectedEducation.join(', '), 'educationCodes'),
        reviewField(T.labels.gccExperience, form.gccExp, 'gccExp'),
        reviewField(T.labels.workExperience, form.workExp, 'workExp'),
        reviewField(T.labels.skills, form.skills, 'skills'),
        reviewField(T.labels.otherRequirements, form.otherRequirements),
      ],
    },
    ...(attachmentsSupported
      ? [
          {
            title: 'Supporting documents',
            rows: [
              reviewField(
                T.review.attachments,
                form.attachments.length ? T.review.files(form.attachments.length) : '',
              ),
            ],
          },
        ]
      : []),
  ]
  const steps = T.tabNames.map((name, index) => {
    if (index === T.tabNames.length - 1)
      return [
        name,
        progress.missing.length ? T.tabHints.open(progress.missing.length) : T.tabHints.ready,
      ]
    const checks = progress.checks.filter((check) => check.step === index)
    return [name, T.tabHints.required(checks.filter((check) => check.ok).length, checks.length)]
  })

  return (
    <>
      <RecruitmentShell
        current="requisition"
        approvalReady={Boolean(record) && !editor.dirty}
        title={T.title}
        flowStatus={
          record ? [record.requisitionNumber, statusLabel].filter(Boolean).join(' · ') : null
        }
        tools={tools}
        primary={{
          label: saving ? 'Saving…' : saveLabel,
          icon: 'save',
          onClick: () => (step === 3 ? saveFromReview() : save()),
          disabled: !canSave,
        }}
        // Workflow Manager V2: the published workflow routes it to the approvers.
        secondaryAction={
          canSubmit
            ? {
                label: resubmit ? T.submitted.resubmitAction : T.submitted.action,
                icon: 'send',
                onClick: askSubmit,
                disabled: editor.pending,
              }
            : null
        }
        feedback={editor.feedback}
        feedbackMode="toast"
        onDismissFeedback={editor.dismiss}
        lookupNotice={lookupNotice}
        lookupBlocking={blockingDataError}
        locked={locked}
        pending={editor.pending}
        pendingMessage={saving ? 'Saving personnel requisition' : null}
        banner={
          isDraft ? (
            <p className="zrv-hr-draft-note">
              <OrvexaIcon name="info" size={17} />
              <span>
                <strong>Save Draft</strong> stores your requisition without starting the approval
                workflow. <strong>Submit for Approval</strong> sends it to your approvers.
              </span>
            </p>
          ) : null
        }
        focusError={editor.focusError}
        steps={steps}
        step={step}
        onStep={setStep}
        lockedSteps={steps.map((_, index) => index > unlockedStep)}
        onContinue={continueStep}
        doneSteps={progress.doneSteps}
        finalLabel={saving ? 'Saving…' : saveLabel}
        onFinal={saveFromReview}
        side={
          <>
            <Tilt aria-label={T.card.label}>
              <div className="zrv-hr-dark__top">
                <span className="zrv-hr-mono">
                  {record?.requisitionNumber || T.card.numberPending}
                </span>
                <span className="zrv-hr-dark__status">{statusLabel}</span>
              </div>
              <h3 className={`zrv-hr-dark__title${form.jobTitle.trim() ? '' : ' zrv-hr-is-empty'}`}>
                {form.jobTitle.trim() || T.card.jobTitle}
              </h3>
              <div className={`zrv-hr-dark__sub${department ? '' : ' zrv-hr-is-empty'}`}>
                {department || T.card.department}
              </div>
              <div className="zrv-hr-dark__badges">
                {form.reason && (
                  <span className="zrv-hr-is-solid">
                    {form.reason === 'REPLACEMENT' ? T.card.replacement : T.card.addition}
                  </span>
                )}
                {form.budgeted && (
                  <span>{form.budgeted === 'yes' ? T.card.budgeted : T.card.notBudgeted}</span>
                )}
                {form.reason === 'REPLACEMENT' && form.replacementFor.trim() && (
                  <span>{T.card.replacementFor(form.replacementFor.trim())}</span>
                )}
                {record && <span>{T.ticket.status(ticketStatus)}</span>}
              </div>
              <div className="zrv-hr-dark__grid">
                <div>
                  <small>{T.card.neededBy}</small>
                  <b>{form.neededDate ? enDate(form.neededDate) : COMMON_TEXT.dash}</b>
                </div>
                <div>
                  <small>{T.card.education}</small>
                  <b>{selectedEducation.join(', ') || COMMON_TEXT.dash}</b>
                </div>
                {[
                  [T.labels.gccExperience, form.gccExp],
                  [T.labels.workExperience, form.workExp],
                ].map(([label, code]) => (
                  <div key={label}>
                    <small>{label}</small>
                    <b>{code || COMMON_TEXT.dash}</b>
                  </div>
                ))}
              </div>
              <div className="zrv-hr-dark__chips">
                {skillList.slice(0, 6).map((skill) => (
                  <span key={skill}>{skill}</span>
                ))}
                {skillList.length > 6 && <span>+{skillList.length - 6}</span>}
              </div>
            </Tilt>
            <Orbit
              done={progress.done}
              total={progress.total}
              hint={
                progress.missing.length
                  ? COMMON_TEXT.next(progress.missing.slice(0, 2).map((check) => check.label))
                  : T.orbitReady
              }
            />
            <ApprovalProgress
              requisitionId={record?.requisitionId ?? null}
              version={approvalVersion}
            />
          </>
        }
      >
        {step === 0 && (
          <>
            <StepHead {...T.heads[0]} />
            {duplicates.data?.length > 0 && (
              <div className="zrv-hr-draft-note" role="status" aria-live="polite">
                <strong>{T.hints.duplicate(duplicates.data.length)}</strong>
                <ul>
                  {duplicates.data.map((item) => (
                    <li key={item.requisitionId}>
                      {item.requisitionNumber || item.requisitionId} · {item.jobName} ·{' '}
                      {item.workLocation || COMMON_TEXT.dash}
                    </li>
                  ))}
                </ul>
                <span>{T.hints.duplicateWarning}</span>
              </div>
            )}
            <div className="zrv-hr-grid zrv-hr-is-4">
              <HrField id="rq-requester" label={T.labels.requester}>
                <input
                  id="rq-requester"
                  className="ux-input zrv-hr-input"
                  value={record?.requesterName || loggedInName}
                  readOnly
                  aria-readonly="true"
                />
              </HrField>
              <HrField id="rq-request-date" label={T.labels.requestDate} error={errors.requestDate}>
                <input
                  {...fieldProps('rq-request-date', { error: errors.requestDate })}
                  className="ux-input zrv-hr-input"
                  value={form.requestDate ? enDate(form.requestDate) : ''}
                  readOnly
                  aria-readonly="true"
                />
              </HrField>
            </div>
            <div className="zrv-hr-grid zrv-hr-requisition-org-row zrv-hr-mt">
              <HrField
                id="rq-dept"
                label={T.labels.department}
                required
                error={errors.departmentId}
              >
                <SearchableLookup
                  id="rq-dept"
                  value={form.departmentId}
                  customValue={form.departmentName}
                  options={lookups.departments.map((item) => ({
                    code: item.id,
                    id: item.id,
                    name: item.name,
                  }))}
                  loading={jobsLoading}
                  onChange={updateDepartment}
                  placeholder={T.placeholders.department}
                  required
                  error={errors.departmentId}
                />
              </HrField>
              <HrField id="rq-section" label="Section" required error={errors.sectionId}>
                <SearchableLookup
                  id="rq-section"
                  key={`rq-section-${form.departmentId}`}
                  value={form.sectionId}
                  customValue={form.sectionName}
                  disabled={!form.departmentId}
                  loading={sectionsResource.status === 'loading'}
                  options={(sectionsResource.data ?? []).map((item) => ({
                    code: item.id,
                    id: item.id,
                    name: item.name,
                  }))}
                  onChange={updateSection}
                  placeholder={
                    form.departmentId ? 'Search or select a section' : 'Select a department first'
                  }
                  error={errors.sectionId}
                  required
                  noResults={
                    sectionsResource.status === 'error'
                      ? 'Sections could not be loaded'
                      : 'No sections mapped to this department'
                  }
                />
              </HrField>
              <HrField id="rq-title" label={T.labels.jobTitle} required error={errors.jobTitle}>
                <SearchableLookup
                  id="rq-title"
                  key={`rq-title-${form.departmentId}-${form.sectionId}`}
                  value={
                    form.jobId && form.departmentId && form.sectionId
                      ? JSON.stringify([form.jobId, form.departmentId, form.sectionId])
                      : ''
                  }
                  customValue={form.jobTitle}
                  options={jobTitleOptions}
                  onChange={(option) => {
                    updateJobTitle(option.name, option)
                    setSearchAllJobs(false)
                  }}
                  onInputChange={(query) => setSearchAllJobs(Boolean(query.trim()))}
                  maxLength={150}
                  error={errors.jobTitle}
                  required
                  searchPending={
                    form.departmentId && form.sectionId && !searchAllJobs
                      ? scopedJobsResource.status === 'loading'
                      : jobsLoading
                  }
                  noResults={
                    scopedJobsResource.status === 'error' &&
                    form.departmentId &&
                    form.sectionId &&
                    !searchAllJobs
                      ? 'Job titles could not be loaded'
                      : 'No mapped job titles found'
                  }
                  placeholder={T.placeholders.jobTitle}
                />
              </HrField>
            </div>
            <div className="zrv-hr-grid zrv-hr-mt">
              <HrField
                id="rq-need"
                label={T.labels.neededDate}
                required
                error={errors.neededDate}
                hint={lead && <Pill tone={lead.tone || 'ok'}>{lead.text}</Pill>}
              >
                <input
                  {...fieldProps('rq-need', {
                    error: errors.neededDate,
                    hint: lead?.text,
                  })}
                  type="date"
                  className="ux-input zrv-hr-input"
                  value={form.neededDate}
                  onChange={set('neededDate')}
                  aria-required="true"
                />
              </HrField>
              <HrField
                id="rq-type"
                label={T.labels.requisitionType}
                required={!grandfather}
                error={errors.requisitionType}
              >
                <select
                  {...fieldProps('rq-type', { error: errors.requisitionType })}
                  className="ux-input zrv-hr-input"
                  value={form.requisitionType}
                  onChange={set('requisitionType')}
                  required={!grandfather}
                >
                  <option value="">—</option>
                  {REQUISITION_TYPES.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </HrField>
              <HrField
                id="rq-headcount"
                label={T.labels.headcount}
                required={!grandfather}
                error={errors.headcount}
              >
                <input
                  {...fieldProps('rq-headcount', { error: errors.headcount })}
                  type="number"
                  min="1"
                  max="99"
                  step="1"
                  className="ux-input zrv-hr-input"
                  value={form.headcount}
                  onChange={set('headcount')}
                  required={!grandfather}
                />
              </HrField>
              <HrField
                id="rq-employment-type"
                label={T.labels.employmentType}
                required={!grandfather}
                error={errors.employmentType}
              >
                <select
                  {...fieldProps('rq-employment-type', { error: errors.employmentType })}
                  className="ux-input zrv-hr-input"
                  value={form.employmentType}
                  onChange={set('employmentType')}
                  required={!grandfather}
                >
                  <option value="">—</option>
                  {EMPLOYMENT_TYPES.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </HrField>
              <HrField id="rq-grade" label={T.labels.jobGrade} error={errors.jobGrade}>
                <input
                  {...fieldProps('rq-grade', { error: errors.jobGrade })}
                  className="ux-input zrv-hr-input"
                  value={form.jobGrade}
                  maxLength={50}
                  onChange={set('jobGrade')}
                  placeholder={T.placeholders.jobGrade}
                />
              </HrField>
              <HrField
                id="rq-location"
                label={T.labels.workLocation}
                required={!grandfather}
                error={errors.workLocation}
              >
                <select
                  {...fieldProps('rq-location', { error: errors.workLocation })}
                  className="ux-input zrv-hr-input"
                  value={form.workLocation}
                  onChange={set('workLocation')}
                  required={!grandfather}
                >
                  <option value="">—</option>
                  {WORK_LOCATIONS.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </HrField>
              <HrField id="rq-remark" label={T.labels.remark} error={errors.remark} wide>
                <textarea
                  {...fieldProps('rq-remark', { error: errors.remark })}
                  className="ux-textarea zrv-hr-input"
                  value={form.remark}
                  maxLength={1000}
                  onChange={set('remark')}
                  placeholder={T.placeholders.remark}
                />
              </HrField>
            </div>
            {attachmentsSupported &&
              (canSave || canRemoveAttachment || form.attachments.length > 0) && (
                <>
                  <div className="zrv-hr-sep" />
                  <FileDrop
                    files={form.attachments}
                    onChange={set('attachments')}
                    onRemove={removeAttachment}
                    canRemoveSaved={canRemoveAttachment && Boolean(record)}
                    disabled={!canSave || editor.pending}
                  />
                </>
              )}
          </>
        )}

        {step === 1 && (
          <>
            <StepHead {...T.heads[1]} />
            <ChoiceCards
              compact
              label={T.labels.reason}
              value={form.reason}
              onChange={(reason) =>
                editor.patch({
                  reason,
                  replacementFor: reason === 'REPLACEMENT' ? form.replacementFor : '',
                  totalPackage: reason === form.reason ? form.totalPackage : '',
                })
              }
              error={errors.reason}
              options={[
                {
                  value: 'REPLACEMENT',
                  icon: 'users',
                  ...T.reasons.REPLACEMENT,
                },
                { value: 'ADDITION', icon: 'plus', ...T.reasons.ADDITION },
              ]}
            />
            {form.reason === 'REPLACEMENT' && (
              <div className="zrv-hr-reveal zrv-hr-mt">
                <div className={`zrv-hr-field${errors.replacementFor ? ' zrv-hr-is-bad' : ''}`}>
                  <EmployeePicker
                    id="rq-rep"
                    label={T.labels.replacementFor}
                    required
                    tight
                    value={form.replacementFor ? { name: form.replacementFor } : null}
                    onPick={(employee) =>
                      editor.patch({
                        replacementFor: employee.name,
                        totalPackage: '',
                      })
                    }
                    error={errors.replacementFor}
                    placeholder={T.placeholders.replacementFor}
                    cacheKey="requisition-replacement-employees"
                    searchService={(query, options) =>
                      query
                        ? service.searchReplacementEmployees(query, options)
                        : {
                            items: lookups.replacements.map((name, index) => ({
                              employeeId: String(index),
                              name,
                            })),
                          }
                    }
                  />
                </div>
              </div>
            )}
            {form.reason === 'ADDITION' && (
              <div className="zrv-hr-reveal zrv-hr-mt">
                <HrField
                  id="rq-add"
                  label={T.labels.additionReason}
                  required
                  error={errors.additionReason}
                >
                  <textarea
                    {...fieldProps('rq-add', { error: errors.additionReason })}
                    className="ux-textarea zrv-hr-input"
                    value={form.additionReason}
                    maxLength={1000}
                    onChange={set('additionReason')}
                    placeholder={T.placeholders.additionReason}
                    aria-required="true"
                  />
                </HrField>
              </div>
            )}
            <div className="zrv-hr-sep" />
            <ChoiceCards
              compact
              label={T.labels.budgeted}
              value={form.budgeted}
              onChange={set('budgeted')}
              error={errors.budgeted}
              options={[
                { value: 'yes', icon: 'check', ...T.budget.yes },
                { value: 'no', icon: 'wallet', ...T.budget.no },
              ]}
            />
            <div className="zrv-hr-grid zrv-hr-mt">
              {form.budgeted === 'yes' && (
                <div className="zrv-hr-reveal">
                  <HrField
                    id="rq-bud"
                    label={T.labels.budgetedSalary}
                    required
                    error={errors.budgetedSalary}
                  >
                    <input
                      {...fieldProps('rq-bud', {
                        error: errors.budgetedSalary,
                      })}
                      type="text"
                      inputMode="decimal"
                      maxLength={24}
                      className="ux-input zrv-hr-input"
                      value={form.budgetedSalary}
                      onChange={set('budgetedSalary')}
                      placeholder={T.placeholders.budgetedSalary}
                      aria-required="true"
                    />
                  </HrField>
                </div>
              )}
              <HrField id="rq-basic" label={T.labels.basicSalary} error={errors.totalPackage}>
                <div className="zrv-hr-lock">
                  <input
                    {...fieldProps('rq-basic', { error: errors.totalPackage })}
                    className="ux-input zrv-hr-input"
                    readOnly
                    value={packageValue}
                    placeholder={T.placeholders.basicSalary}
                  />
                  <OrvexaIcon name="lock" size={17} />
                </div>
              </HrField>
            </div>
            <div className="zrv-hr-sep" />
            <div className="zrv-hr-grid">
              <HrField id="rq-salary-min" label={T.labels.salaryMin} error={errors.salaryMin}>
                <input
                  {...fieldProps('rq-salary-min', { error: errors.salaryMin })}
                  type="text"
                  inputMode="decimal"
                  className="ux-input zrv-hr-input"
                  value={form.salaryMin}
                  onChange={set('salaryMin')}
                  placeholder={T.placeholders.salaryMin}
                />
              </HrField>
              <HrField id="rq-salary-max" label={T.labels.salaryMax} error={errors.salaryMax}>
                <input
                  {...fieldProps('rq-salary-max', { error: errors.salaryMax })}
                  type="text"
                  inputMode="decimal"
                  className="ux-input zrv-hr-input"
                  value={form.salaryMax}
                  onChange={set('salaryMax')}
                  placeholder={T.placeholders.salaryMax}
                />
              </HrField>
            </div>
            <div className="zrv-hr-sep" />
            <HrField
              id="rq-saudization"
              label={T.labels.saudizationRequired}
              required={!grandfather}
              error={errors.saudizationRequired}
            >
              <select
                {...fieldProps('rq-saudization', { error: errors.saudizationRequired })}
                className="ux-input zrv-hr-input"
                value={form.saudizationRequired}
                onChange={(event) =>
                  editor.patch({
                    saudizationRequired: event.target.value,
                    ...(event.target.value === 'No' ? {} : { saudizationJustification: '' }),
                  })
                }
                required={!grandfather}
              >
                <option value="">—</option>
                {SAUDIZATION_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </HrField>
            {form.saudizationRequired === 'No' && (
              <div className="zrv-hr-reveal zrv-hr-mt">
                <HrField
                  id="rq-saudization-justification"
                  label={T.labels.saudizationJustification}
                  required
                  error={errors.saudizationJustification}
                >
                  <textarea
                    {...fieldProps('rq-saudization-justification', {
                      error: errors.saudizationJustification,
                    })}
                    className="ux-textarea zrv-hr-input"
                    value={form.saudizationJustification}
                    maxLength={1000}
                    onChange={set('saudizationJustification')}
                    placeholder={T.placeholders.saudizationJustification}
                    aria-required="true"
                  />
                </HrField>
              </div>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <StepHead {...T.heads[2]} />
            <MultiTiles
              label={T.labels.education}
              options={educationOptions}
              value={selectedEducationCodes}
              onChange={(codes) =>
                editor.patch(
                  Object.fromEntries(
                    EDUCATION_FIELDS.map(([key]) => [key, codes.includes(key) ? 'yes' : 'no']),
                  ),
                )
              }
              error={errors.educationCodes}
            />
            <div className="zrv-hr-sep" />
            <div className="zrv-hr-grid">
              <ExpTrack
                label={T.labels.gccExperience}
                options={experienceOptions}
                value={form.gccExp}
                onChange={set('gccExp')}
                error={errors.gccExp}
              />
              <ExpTrack
                label={T.labels.workExperience}
                options={experienceOptions}
                value={form.workExp}
                onChange={set('workExp')}
                error={errors.workExp}
              />
            </div>
            <div className="zrv-hr-sep" />
            <div className="zrv-hr-grid">
              <HrField
                id="rq-skills"
                label={T.labels.skills}
                required
                wide
                hint={T.hints.skills}
                error={errors.skills}
              >
                <TagInput
                  id="rq-skills"
                  value={skillList}
                  onChange={(skills) => set('skills')(skills.join(', '))}
                  placeholder={T.placeholders.skills}
                  invalid={Boolean(errors.skills)}
                  describedBy={errors.skills ? 'rq-skills-error' : 'rq-skills-hint'}
                />
              </HrField>
              <HrField
                id="rq-other"
                label={T.labels.otherRequirements}
                error={errors.otherRequirements}
                wide
              >
                <textarea
                  {...fieldProps('rq-other', { error: errors.otherRequirements })}
                  className="ux-textarea zrv-hr-input"
                  value={form.otherRequirements}
                  maxLength={2000}
                  onChange={set('otherRequirements')}
                  placeholder={T.placeholders.otherRequirements}
                />
              </HrField>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <StepHead {...T.heads[3]} />
            <Review
              sections={reviewSections}
              complete={progress.done}
              total={progress.total}
              reference={record?.requisitionNumber || 'New requisition'}
              approvalStatus={statusLabel}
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
      {dialog === 'submit' && (
        <ConfirmDialog
          title={resubmit ? T.submitted.resubmitTitle : T.submitted.title}
          description={
            editor.dirty || !record
              ? `${T.submitted.body} ${T.submitted.savesFirst}`
              : T.submitted.body
          }
          confirmLabel={resubmit ? T.submitted.resubmitAction : T.submitted.action}
          pending={editor.pending}
          feedback={editor.feedback}
          onConfirm={submitForApproval}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title={T.deleteTitle}
          description={T.deleteBody}
          confirmLabel={T.deleteAction}
          pending={editor.pending}
          feedback={editor.feedback}
          onConfirm={deleteDraft}
          onClose={() => setDialog(null)}
        />
      )}
      <div className="zrv-hr--requisition zrv-hr--print-cover" aria-hidden="true">
        <RequisitionPrintSheet
          form={form}
          record={record}
          department={department}
          packageValue={packageValue}
          selectedEducation={selectedEducation}
          statusLabel={statusLabel}
          loggedInName={loggedInName}
        />
      </div>
    </>
  )
}

// Professional print layout for Requisition form.
// Generates a clean business document rather than the interactive form UI.
