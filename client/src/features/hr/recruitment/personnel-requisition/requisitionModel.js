// Personal Requisition Form 1060. Field names and values here are translated
// to the existing /hr/requisitions API by hrRecruitmentService.js.
import { REQUISITION_TEXT } from '../shared/text/requisitionText.js'
import { daysBetween } from '../shared/hrFormat.js'
import {
  normalizeDigits,
  normalizeNotes,
  normalizeShortText,
  textLimitError,
} from '../shared/formValidation.js'

export const REQUISITION_STATUSES = Object.freeze(['Draft', 'Inprocess', 'Approved', 'Rejected'])
export const REASONS = Object.freeze(['REPLACEMENT', 'ADDITION'])
export const EDUCATION_FIELDS = Object.freeze([
  ['highSchool', 'High school'],
  ['diploma', 'Diploma'],
  ['higherDiploma', 'Higher diploma'],
  ['degree', 'Degree'],
  ['masterDegree', "Master's degree"],
])
export const EXPERIENCE_BANDS = Object.freeze(['0 - 2', '2 - 5', '5 - 10', '> 10'])
export const REQUISITION_TYPES = Object.freeze([
  'New Headcount',
  'Replacement',
  'Backfill',
  'Temporary',
  'Contract-to-Hire',
])
export const EMPLOYMENT_TYPES = Object.freeze([
  'Full-time',
  'Part-time',
  'Contract',
  'Seasonal',
  'Trainee',
])
export const WORK_LOCATIONS = Object.freeze([
  'Riyadh',
  'Jeddah',
  'Dammam',
  'Jubail',
  'Yanbu',
  'Makkah',
  'Madinah',
  'Remote',
  'Other',
])
export const SAUDIZATION_OPTIONS = Object.freeze(['Yes', 'No', 'Prefer Saudi'])
// Connect server validation paths to the form control and its step.
export const REQUISITION_VALIDATION_FIELDS = Object.freeze(
  Object.fromEntries(
    [
      ['jobId', 'jobTitle', 0, 'Job title'],
      ['jobName', 'jobTitle', 0, 'Job title'],
      ['deptId', 'departmentId', 0, 'Department'],
      ['deptName', 'departmentId', 0, 'Department'],
      ['sectionId', 'sectionId', 0, 'Section'],
      ['sectionName', 'sectionId', 0, 'Section'],
      ['dateNeeded', 'neededDate', 0, 'Needed date'],
      ['requestDate', 'requestDate', 0, 'Request date'],
      ['remark', 'remark', 0, 'Remark'],
      ['reasonOfReq', 'reason', 1, 'Reason'],
      ['replacementFor', 'replacementFor', 1, 'Replacement for'],
      ['reason', 'additionReason', 1, 'Reason for addition'],
      ['budgeted', 'budgeted', 1, 'Budget answer'],
      ['budgetedSal', 'budgetedSalary', 1, 'Budgeted salary'],
      ['totalPackage', 'totalPackage', 1, 'Basic salary'],
      ...EDUCATION_FIELDS.map(([key]) => [key, 'educationCodes', 2, 'Education']),
      ['gccExp', 'gccExp', 2, 'GCC experience'],
      ['workExp', 'workExp', 2, 'Total work experience'],
      ['skills', 'skills', 2, 'Skills and knowledge'],
      ['other', 'otherRequirements', 2, 'Other requirements'],
      ['hiringCaseId', 'hiringCaseId', 0, 'Hiring case'],
      ['requisitionType', 'requisitionType', 0, 'Requisition type'],
      ['headcount', 'headcount', 0, 'Positions'],
      ['employmentType', 'employmentType', 0, 'Employment type'],
      ['jobGrade', 'jobGrade', 0, 'Job grade'],
      ['workLocation', 'workLocation', 0, 'Work location'],
      ['salaryMin', 'salaryMin', 1, 'Salary band from'],
      ['salaryMax', 'salaryMax', 1, 'Salary band to'],
      ['saudizationRequired', 'saudizationRequired', 1, 'Saudi national required?'],
      ['saudizationJustification', 'saudizationJustification', 1, 'Justification'],
    ].map(([apiField, key, step, label]) => [
      apiField,
      {
        key,
        step,
        label,
        ...(key === 'educationCodes' ? { fields: EDUCATION_FIELDS.map(([field]) => field) } : {}),
      },
    ]),
  ),
)
export const isRequisitionLocked = (status) => status === 'Inprocess' || status === 'Approved'

export function blankRequisition(today = '') {
  return {
    requesterName: '',
    requestDate: today,
    jobId: '',
    jobTitle: '',
    departmentId: '',
    departmentName: '',
    sectionId: '',
    sectionName: '',
    neededDate: today,
    remark: '',
    reason: '',
    replacementFor: '',
    additionReason: '',
    budgeted: '',
    budgetedSalary: '',
    highSchool: '',
    diploma: '',
    higherDiploma: '',
    degree: '',
    masterDegree: '',
    gccExp: '',
    workExp: '',
    skills: '',
    otherRequirements: '',
    totalPackage: '',
    hiringCaseId: '',
    requisitionType: 'New Headcount',
    headcount: '1',
    employmentType: 'Full-time',
    jobGrade: '',
    workLocation: '',
    salaryMin: '',
    salaryMax: '',
    saudizationRequired: '',
    saudizationJustification: '',
    attachments: [],
  }
}

const yesNo = (value) => (value === 'Y' ? 'yes' : value === 'N' ? 'no' : '')

export function requisitionFormFromRecord(record, today = '') {
  return {
    requesterName: record.requesterName ?? '',
    requestDate: record.requestDate ?? '',
    jobId: record.jobId ?? '',
    jobTitle: record.jobTitle,
    departmentId: record.departmentId ?? '',
    departmentName: record.departmentName,
    sectionId: record.sectionId ?? '',
    sectionName: record.sectionName ?? '',
    neededDate: record.neededDate || today,
    remark: record.remark,
    reason: record.reason,
    replacementFor: record.replacementFor,
    additionReason: record.additionReason,
    budgeted: yesNo(record.budgeted === true ? 'Y' : record.budgeted === false ? 'N' : ''),
    budgetedSalary: record.budgetedSalary,
    highSchool: yesNo(record.highSchool === true ? 'Y' : record.highSchool === false ? 'N' : ''),
    diploma: yesNo(record.diploma === true ? 'Y' : record.diploma === false ? 'N' : ''),
    higherDiploma: yesNo(
      record.higherDiploma === true ? 'Y' : record.higherDiploma === false ? 'N' : '',
    ),
    degree: yesNo(record.degree === true ? 'Y' : record.degree === false ? 'N' : ''),
    masterDegree: yesNo(
      record.masterDegree === true ? 'Y' : record.masterDegree === false ? 'N' : '',
    ),
    gccExp: record.gccExp ?? '',
    workExp: record.workExp ?? '',
    skills: record.skills,
    otherRequirements: record.otherRequirements,
    totalPackage: record.totalPackage == null ? '' : String(record.totalPackage),
    hiringCaseId: record.hiringCaseId ?? '',
    requisitionType:
      record.requisitionType ||
      (record.reason === 'REPLACEMENT'
        ? 'Replacement'
        : record.reason === 'ADDITION'
          ? 'New Headcount'
          : ''),
    headcount: record.headcount == null ? '' : String(record.headcount),
    employmentType: record.employmentType ?? '',
    jobGrade: record.jobGrade ?? '',
    workLocation: record.workLocation ?? '',
    salaryMin: record.salaryMin == null ? '' : String(record.salaryMin),
    salaryMax: record.salaryMax == null ? '' : String(record.salaryMax),
    saudizationRequired: record.saudizationRequired ?? '',
    saudizationJustification: record.saudizationJustification ?? '',
    attachments: record.attachments.map((file) => ({ ...file })),
  }
}

export function requisitionPayload(form) {
  const reason = REASONS.includes(form.reason) ? form.reason : ''
  return {
    jobId: form.jobId,
    jobName: normalizeShortText(form.jobTitle),
    deptId: form.departmentId,
    deptName: normalizeShortText(form.departmentName),
    sectionId: form.sectionId,
    sectionName: normalizeShortText(form.sectionName),
    dateNeeded: form.neededDate,
    reasonOfReq: reason === 'REPLACEMENT' ? 'Replacement' : reason === 'ADDITION' ? 'Addition' : '',
    replacementFor: reason === 'REPLACEMENT' ? normalizeShortText(form.replacementFor) : '',
    reason: reason === 'ADDITION' ? normalizeNotes(form.additionReason) : '',
    budgeted: form.budgeted === 'yes' ? 'Y' : form.budgeted === 'no' ? 'N' : '',
    budgetedSal: form.budgeted === 'yes' ? form.budgetedSalary : '',
    highSchool: form.highSchool === 'yes' ? 'Y' : form.highSchool === 'no' ? 'N' : '',
    diploma: form.diploma === 'yes' ? 'Y' : form.diploma === 'no' ? 'N' : '',
    higherDiploma: form.higherDiploma === 'yes' ? 'Y' : form.higherDiploma === 'no' ? 'N' : '',
    degree: form.degree === 'yes' ? 'Y' : form.degree === 'no' ? 'N' : '',
    masterDegree: form.masterDegree === 'yes' ? 'Y' : form.masterDegree === 'no' ? 'N' : '',
    gccExp: form.gccExp,
    workExp: form.workExp,
    skills: normalizeShortText(form.skills),
    other: normalizeNotes(form.otherRequirements),
    remark: normalizeNotes(form.remark),
    totalPackage: form.totalPackage,
    requisitionType: form.requisitionType,
    headcount: form.headcount === '' ? null : Number(form.headcount),
    employmentType: form.employmentType,
    jobGrade: normalizeShortText(form.jobGrade),
    workLocation: form.workLocation,
    salaryMin:
      form.salaryMin === '' ? null : Number(normalizeDigits(form.salaryMin).trim()),
    salaryMax:
      form.salaryMax === '' ? null : Number(normalizeDigits(form.salaryMax).trim()),
    saudizationRequired: form.saudizationRequired,
    saudizationJustification: normalizeNotes(form.saudizationJustification),
  }
}

export function requisitionFieldIssues(form) {
  const issues = []
  const check = (step, key, label, value, limit, multiline = false) => {
    const message = textLimitError(value, limit, label, { multiline })
    if (message) issues.push({ step, key, message })
  }
  check(0, 'jobTitle', 'Job title', form.jobTitle, 150)
  check(0, 'departmentId', 'Department', form.departmentName, 150)
  check(0, 'sectionId', 'Section', form.sectionName, 150)
  check(0, 'remark', 'Remark', form.remark, 1000, true)
  const remark = normalizeNotes(form.remark)
  if (remark && [...remark.replace(/\s/gu, '')].length < 4) {
    issues.push({
      step: 0,
      key: 'remark',
      message: 'Enter at least 4 non-whitespace characters for the remark.',
    })
  }
  if (form.reason === 'REPLACEMENT')
    check(1, 'replacementFor', 'Replacement for', form.replacementFor, 1000)
  if (form.reason === 'ADDITION')
    check(1, 'additionReason', 'Reason for addition', form.additionReason, 1000, true)
  const budgetedSalary = normalizeDigits(form.budgetedSalary).trim()
  if (
    form.budgeted === 'yes' &&
    budgetedSalary !== '' &&
    (!/^\d+(?:\.\d{1,2})?$/.test(budgetedSalary) ||
      !Number.isFinite(Number(budgetedSalary)) ||
      Number(budgetedSalary) <= 0)
  ) {
    issues.push({
      step: 1,
      key: 'budgetedSalary',
      message: 'Enter a salary greater than 0 with up to two decimal places.',
    })
  }
  check(2, 'skills', 'Skills and knowledge', form.skills, 2000)
  check(2, 'otherRequirements', 'Other requirements', form.otherRequirements, 2000, true)
  check(0, 'jobGrade', 'Job grade', form.jobGrade, 50)
  check(1, 'saudizationJustification', 'Justification', form.saudizationJustification, 1000, true)

  const money = /^\d+(?:\.\d{1,2})?$/
  const salaryMin = normalizeDigits(form.salaryMin).trim()
  const salaryMax = normalizeDigits(form.salaryMax).trim()
  for (const [key, value] of [
    ['salaryMin', salaryMin],
    ['salaryMax', salaryMax],
  ]) {
    if (value && (!money.test(value) || !Number.isFinite(Number(value)))) {
      issues.push({ step: 1, key, message: 'Enter a nonnegative amount with up to two decimal places.' })
    }
  }
  if (
    salaryMin &&
    salaryMax &&
    money.test(salaryMin) &&
    money.test(salaryMax) &&
    Number(salaryMax) < Number(salaryMin)
  ) {
    issues.push({
      step: 1,
      key: 'salaryMax',
      message: 'Maximum salary must be greater than or equal to minimum salary.',
    })
  }
  if (form.headcount !== '' && !/^[1-9]\d?$/.test(String(form.headcount).trim())) {
    issues.push({ step: 0, key: 'headcount', message: 'Enter 1 to 99 positions.' })
  }
  return issues
}

export function requisitionChecks(form, { grandfather = false } = {}) {
  const label = REQUISITION_TEXT.checks
  const addition = form.reason === 'ADDITION'
  const checks = [
    { step: 0, key: 'jobTitle', ok: Boolean(form.jobId && form.jobTitle.trim()) },
    {
      step: 0,
      key: 'departmentId',
      label: label.department,
      ok: Boolean(form.departmentId && form.departmentName.trim()),
    },
    {
      step: 0,
      key: 'sectionId',
      label: 'Section',
      ok: Boolean(form.sectionId && form.sectionName.trim()),
    },
    { step: 0, key: 'neededDate', ok: Boolean(form.neededDate) },
    {
      step: 0,
      key: 'requisitionType',
      ok: grandfather || REQUISITION_TYPES.includes(form.requisitionType),
    },
    {
      step: 0,
      key: 'headcount',
      ok: grandfather || /^[1-9]\d?$/.test(String(form.headcount).trim()),
    },
    {
      step: 0,
      key: 'employmentType',
      ok: grandfather || EMPLOYMENT_TYPES.includes(form.employmentType),
    },
    { step: 0, key: 'workLocation', ok: grandfather || WORK_LOCATIONS.includes(form.workLocation) },
    { step: 1, key: 'reason', ok: REASONS.includes(form.reason) },
    {
      step: 1,
      key: 'budgeted',
      label: label.budgeted,
      ok: form.budgeted === 'yes' || form.budgeted === 'no',
    },
    {
      step: 1,
      key: 'saudizationRequired',
      ok: grandfather || SAUDIZATION_OPTIONS.includes(form.saudizationRequired),
    },
    ...(form.saudizationRequired === 'No'
      ? [
          {
            step: 1,
            key: 'saudizationJustification',
            ok: Boolean(form.saudizationJustification.trim()),
          },
        ]
      : []),
    ...(form.budgeted === 'yes'
      ? [
          {
            step: 1,
            key: 'budgetedSalary',
            label: label.budgetedSalary,
            ok: (() => {
              const value = normalizeDigits(form.budgetedSalary).trim()
              return /^\d+(?:\.\d{1,2})?$/.test(value) && Number(value) > 0
            })(),
          },
        ]
      : []),
    addition
      ? { step: 1, key: 'additionReason', ok: Boolean(form.additionReason.trim()) }
      : { step: 1, key: 'replacementFor', ok: Boolean(form.replacementFor.trim()) },
    {
      step: 2,
      key: 'educationCodes',
      label: label.education,
      ok: EDUCATION_FIELDS.some(([key]) => form[key] === 'yes'),
    },
    { step: 2, key: 'gccExp', label: label.gccExperience, ok: Boolean(form.gccExp) },
    { step: 2, key: 'workExp', label: label.workExperience, ok: Boolean(form.workExp) },
    { step: 2, key: 'skills', ok: Boolean(form.skills.trim()) },
  ]
  return checks.map((check) => ({ ...check, label: check.label ?? label[check.key] }))
}

export function requisitionProgress(form, steps = 4, options = {}) {
  const checks = requisitionChecks(form, options)
  const missing = checks.filter((check) => !check.ok)
  const doneSteps = Array.from({ length: steps }, (_, step) => {
    const own = checks.filter((check) => check.step === step)
    return own.length ? own.every((check) => check.ok) : false
  })
  return {
    checks,
    missing,
    doneSteps,
    done: checks.length - missing.length,
    total: checks.length,
    firstStep: missing.length ? Math.min(...missing.map((check) => check.step)) : -1,
    unlockedStep: missing.length ? Math.min(...missing.map((check) => check.step)) : steps - 1,
  }
}

export function leadTime(today, neededDate) {
  const days = daysBetween(today, neededDate)
  if (days === null) return null
  const text = REQUISITION_TEXT.lead
  if (days < 0) return { tone: 'warn', days, text: text.past }
  if (days === 0) return { tone: 'warn', days, text: text.today }
  if (days < 30) return { tone: 'warn', days, text: text.urgent(days) }
  return { tone: '', days, text: text.normal(days) }
}
