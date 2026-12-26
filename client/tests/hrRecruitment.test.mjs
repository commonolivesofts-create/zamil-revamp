// HR forms use the existing authenticated backend contracts. These tests cover
// frontend field mapping and permissions without Oracle, browser storage or demo records.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { apiClient } from '../src/services/api/apiClient.js'
import { registeredModules, registry } from '../src/config/registry/index.js'
import { HR_RECRUITMENT_ACTIONS as ACTIONS } from '../src/features/hr/recruitment/shared/hrRecruitmentActions.js'
import {
  hrRecruitmentServices,
  createHrRecruitmentServices,
  segment,
} from '../src/features/hr/recruitment/shared/hrRecruitmentService.js'
import {
  blankRequisition,
  requisitionPayload,
  requisitionFieldIssues,
  requisitionProgress,
  REQUISITION_VALIDATION_FIELDS,
} from '../src/features/hr/recruitment/personnel-requisition/requisitionModel.js'
import {
  activeRecruitmentErrors,
  recruitmentValidation,
} from '../src/features/hr/recruitment/shared/recruitmentFieldErrors.js'
import {
  blankInterview,
  interviewPayload,
  interviewStepErrors,
  validateInterview,
  SPEC_KEYS,
  COMP_KEYS,
} from '../src/features/hr/recruitment/interview-assessment/interviewModel.js'
import {
  blankOffer,
  offerPayload,
  validateOffer,
  BENEFIT_KEYS,
} from '../src/features/hr/recruitment/employment-offer/offerModel.js'

const TODAY = '2026-10-28'
const rated = (keys) => Object.fromEntries(keys.map((key) => [key, { rating: 4, remark: '' }]))

test('server validation targets the relevant requisition fields and clears on edits', () => {
  const form = { ...blankRequisition(TODAY), budgetedSalary: '-1', additionReason: 'bad' }
  const validation = recruitmentValidation(
    {
      code: 'VALIDATION_ERROR',
      details: [
        { field: 'budgetedSal', message: '"budgetedSal" must be greater than or equal to 0' },
        { field: 'body.reason', message: '"reason" is invalid' },
        { field: 'highSchool', message: '"highSchool" is invalid' },
      ],
    },
    REQUISITION_VALIDATION_FIELDS,
    form,
  )
  assert.equal(validation.step, 1)
  assert.deepEqual(activeRecruitmentErrors(validation.errors, form), {
    budgetedSalary: 'Budgeted salary must be greater than or equal to 0',
    additionReason: 'Reason for addition is invalid',
    educationCodes: 'Education is invalid',
  })
  const corrected = { ...form, budgetedSalary: '100', diploma: 'yes' }
  assert.deepEqual(activeRecruitmentErrors(validation.errors, corrected), {
    additionReason: 'Reason for addition is invalid',
  })
  assert.equal(
    recruitmentValidation({ code: 'FORBIDDEN' }, REQUISITION_VALIDATION_FIELDS, form),
    null,
  )
  assert.equal(
    recruitmentValidation(
      { code: 'VALIDATION_ERROR', details: [{ field: 'unknown', message: 'Invalid request' }] },
      REQUISITION_VALIDATION_FIELDS,
      form,
    ),
    null,
  )
})

test('requisition steps unlock in order, including conditional budget requirements', () => {
  const form = blankRequisition(TODAY)
  assert.equal(requisitionProgress(form).unlockedStep, 0)
  Object.assign(form, { diploma: 'yes', gccExp: '0 - 2', workExp: '2 - 5', skills: 'Inspection' })
  // Completing later fields cannot skip Position.
  assert.equal(requisitionProgress(form).unlockedStep, 0)
  Object.assign(form, {
    jobId: '12',
    jobTitle: 'Inspector',
    departmentId: '4',
    departmentName: 'Quality',
    sectionId: '41',
    sectionName: 'Quality Section',
  })
  // Work location is part of the expanded position-planning step.
  assert.equal(requisitionProgress(form).unlockedStep, 0)
  form.workLocation = 'Jeddah'
  assert.equal(requisitionProgress(form).unlockedStep, 1)
  Object.assign(form, {
    reason: 'ADDITION',
    additionReason: 'New production line',
    budgeted: 'yes',
    saudizationRequired: 'Yes',
  })
  assert.equal(requisitionProgress(form).unlockedStep, 1)
  form.budgetedSalary = '5000'
  assert.equal(requisitionProgress(form).unlockedStep, 3)
  form.skills = ''
  assert.equal(requisitionProgress(form).unlockedStep, 2)
  form.reason = 'REPLACEMENT'
  assert.equal(requisitionProgress(form).unlockedStep, 1)
  form.replacementFor = 'Employee A'
  assert.equal(requisitionProgress(form).unlockedStep, 2)
  form.skills = 'Inspection'
  assert.equal(requisitionProgress(form).unlockedStep, 3)
})

test('the active registry grants HR routes only through the backend form resources', () => {
  assert.deepEqual(
    registeredModules.map((module) => module.code),
    [
      'COMMON',
      'SECURITY_ADMINISTRATION',
      // Backend-owned probation, orientation and employee report permissions.
      'HR',
      // Session-only employee services behind VITE_FEATURE_HR_EMPLOYEE_SERVICES (hrEmployeeServices.test.mjs).
      'HR_EMPLOYEE_SERVICES',
      // Quality & Technical (qualityTechnical.test.mjs); no HR routes.
      'QUALITY_TECHNICAL',
      // Workflow Manager M1 (workflowManager.test.mjs); no HR routes.
      'WORKFLOW_MANAGER',
      // Workflow Manager V2, a separate workstream (wf2.test.mjs); no HR routes.
      'WORKFLOW_MANAGER_V2',
      // HRMS hubs: external links gated by <HUB>.HUB:VIEW (registry.test.mjs); no HR routes.
      'TRAINING_HUB',
      'EXPENSE_HUB',
      'ATTENDANCE',
      'PRODUCTION_PLANNING',
    ],
  )
  for (const key of Object.values(ACTIONS))
    assert.ok(
      registry.permissions.some((permission) => permission.key === key),
      key,
    )
  assert.equal(hrRecruitmentServices.client, apiClient)
  assert.equal(hrRecruitmentServices.requisitions.client, undefined)
})

test('requisition starts blank with today as needed date and maps answers to backend names', () => {
  const blank = blankRequisition(TODAY)
  assert.equal(blank.requestDate, TODAY)
  assert.equal(blank.neededDate, TODAY)
  assert.equal(blank.requesterName, '')
  assert.equal(requisitionProgress(blank).missing.length > 0, true)
  const payload = requisitionPayload({
    ...blank,
    jobId: '12',
    jobTitle: ' Inspector ',
    departmentId: '4',
    departmentName: ' Quality ',
    sectionId: '41',
    sectionName: ' Quality Section ',
    reason: 'REPLACEMENT',
    replacementFor: 'Employee A',
    additionReason: 'ignored',
    budgeted: 'no',
    budgetedSalary: '9000',
    skills: ' SPC ',
    otherRequirements: '',
    remark: '',
    totalPackage: '',
    highSchool: 'no',
    diploma: 'yes',
    higherDiploma: 'no',
    degree: 'no',
    masterDegree: 'no',
    gccExp: '2 - 5',
    workExp: '5 - 10',
    requisitionType: 'Replacement',
    headcount: '3',
    employmentType: 'Contract',
    jobGrade: 'G-4',
    workLocation: 'Jeddah',
    salaryMin: '5000',
    salaryMax: '7500',
    saudizationRequired: 'No',
    saudizationJustification: 'No qualified local candidates',
    ticketStatusChanged: false,
  })
  assert.deepEqual(payload, {
    jobId: '12',
    jobName: 'Inspector',
    deptId: '4',
    deptName: 'Quality',
    sectionId: '41',
    sectionName: 'Quality Section',
    dateNeeded: TODAY,
    reasonOfReq: 'Replacement',
    replacementFor: 'Employee A',
    reason: '',
    budgeted: 'N',
    budgetedSal: '',
    highSchool: 'N',
    diploma: 'Y',
    higherDiploma: 'N',
    degree: 'N',
    masterDegree: 'N',
    gccExp: '2 - 5',
    workExp: '5 - 10',
    skills: 'SPC',
    other: '',
    remark: '',
    totalPackage: '',
    requisitionType: 'Replacement',
    headcount: 3,
    employmentType: 'Contract',
    jobGrade: 'G-4',
    workLocation: 'Jeddah',
    salaryMin: 5000,
    salaryMax: 7500,
    saudizationRequired: 'No',
    saudizationJustification: 'No qualified local candidates',
  })
})

test('requisition rejects short remarks and zero budgeted salary before saving', () => {
  const base = {
    ...blankRequisition(TODAY),
    reason: 'ADDITION',
    budgeted: 'yes',
  }
  assert.ok(
    requisitionFieldIssues({ ...base, remark: 'abc' }).some((issue) => issue.key === 'remark'),
  )
  assert.ok(
    requisitionFieldIssues({ ...base, remark: 'Valid remark', budgetedSalary: '00000' }).some(
      (issue) => issue.key === 'budgetedSalary',
    ),
  )
  assert.ok(
    requisitionFieldIssues({ ...base, budgetedSalary: '000' }).some(
      (issue) => issue.key === 'budgetedSalary',
    ),
  )
  assert.equal(
    requisitionFieldIssues({ ...base, remark: 'abcd', budgetedSalary: '0.01' }).length,
    0,
  )
  assert.ok(
    requisitionProgress({ ...base, budgetedSalary: '00000' }).missing.some(
      (item) => item.key === 'budgetedSalary',
    ),
  )
})

test('interview payload keeps API field names, scores and required assessment answers', () => {
  const form = {
    ...blankInterview(TODAY),
    requisitionNumber: 'PR-100',
    preScreeningDate: TODAY,
    divisionCode: 'Food',
    interviewTypeCode: 'Personal',
    candidateName: 'Candidate',
    candidateSource: 'DIRECT_APPLICATION',
    payroll: '300000003618177',
    spec: rated(SPEC_KEYS),
    comp: rated(COMP_KEYS),
    outcome: 'PASSED',
  }
  assert.equal(validateInterview(form).valid, true)
  const payload = interviewPayload(form)
  assert.equal(payload.requisitionNumber, 'PR-100')
  assert.equal(payload.candidateSource, 'DIRECT_APPLICATION')
  assert.equal(payload.preScreeningDate, TODAY)
  assert.equal(payload.personalSpecification.conf.rating, 4)
  assert.equal(payload.competency.jrk.rating, 4)
  assert.equal(payload.outcome, 'PASSED')
  assert.equal('assessmentNumber' in payload, false)
  assert.equal(validateInterview(blankInterview(TODAY)).valid, false)
})

test('interview blocks invalid dates, unrealistic experience, zero salaries and missing required fields', () => {
  const base = {
    ...blankInterview(TODAY),
    requisitionNumber: 'PR-100',
    preScreeningDate: TODAY,
    divisionCode: 'Food',
    interviewTypeCode: 'Personal',
    candidateName: 'Candidate',
  }
  assert.ok(
    validateInterview({ ...base, preScreeningDate: '1245214-01-01' }).errors.preScreeningDate,
  )
  assert.ok(validateInterview({ ...base, preScreeningDate: '2200-01-01' }).errors.preScreeningDate)
  assert.ok(
    validateInterview({ ...base, relevantExperienceYears: '100000' }).errors
      .relevantExperienceYears,
  )
  for (const key of ['expectedBasic', 'expectedTotal', 'currentBasic', 'currentTotal'])
    assert.ok(validateInterview({ ...base, [key]: '00000' }).errors[key], key)
  const stepErrors = interviewStepErrors({
    ...blankInterview(TODAY),
    preScreeningDate: '',
  })
  for (const key of [
    'requisitionNumber',
    'preScreeningDate',
    'divisionCode',
    'interviewTypeCode',
    'candidateName',
  ])
    assert.ok(stepErrors[0][key], `${key} blocks continuing from the first tab`)
  assert.equal(validateInterview({ ...blankInterview(TODAY), preScreeningDate: '' }).firstStep, 0)
})

test('employment offer applies the default probation terms and serializes bilingual benefits', () => {
  const blank = blankOffer(TODAY)
  assert.equal(blank.offerDate, TODAY)
  assert.deepEqual(Object.keys(blank.benefits).sort(), [...BENEFIT_KEYS].sort())
  assert.deepEqual(blank.benefits.probation, {
    en: '3 months with the possibility to be extend to 6 Months.',
    ar: 'ثلاثة أشهر مع قابلية تمديدها إلى ستة أشهر.',
    linked: false,
  })
  assert.deepEqual(offerPayload(blank).benefits.probation, {
    en: '3 months with the possibility to be extend to 6 Months.',
    ar: 'ثلاثة أشهر مع قابلية تمديدها إلى ستة أشهر.',
    autoArabic: false,
  })
  assert.equal(validateOffer(blank).valid, false)
  const payload = offerPayload({
    ...blank,
    position: ' Inspector ',
    candidateNameEn: ' Candidate ',
    division: '300000003618177',
    intNo: 'INT-1',
    benefits: {
      ...blank.benefits,
      basic: { en: '6000', ar: 'ستة آلاف', linked: true },
      start: { en: TODAY, ar: '١٤٤٨', linked: true },
    },
  })
  assert.equal(payload.position, 'Inspector')
  assert.equal(payload.candidateNameEn, 'Candidate')
  assert.deepEqual(payload.benefits.basic, {
    en: '6000',
    ar: 'ستة آلاف',
    autoArabic: true,
  })
  assert.deepEqual(payload.benefits.start, {
    en: TODAY,
    ar: '١٤٤٨',
    autoArabic: true,
  })
  assert.equal(validateOffer({ ...blank, ...payload }).valid, true)
})

test('employment offer live preview keeps the branch layout and three signature spaces separate from print', async () => {
  const preview = await readFile(
    new URL(
      '../src/features/hr/recruitment/employment-offer/OfferLivePreview.jsx',
      import.meta.url,
    ),
    'utf8',
  )
  const page = await readFile(
    new URL('../src/features/hr/recruitment/employment-offer/OfferPage.jsx', import.meta.url),
    'utf8',
  )
  const styles = await readFile(
    new URL('../src/styles/hr-offer-letter.css', import.meta.url),
    'utf8',
  )

  assert.match(preview, /className="zrv-hr-paper zrv-offer-live"/)
  assert.equal((preview.match(/className="zrv-hr-paper__line"/g) ?? []).length, 3)
  assert.match(preview, /Test HR Manager/)
  assert.match(preview, /Test General Manager/)
  assert.match(page, /<OfferLivePreview\b/)
  assert.match(page, /<OfferLetter\b[^\n]*printSource \/>/)
  assert.match(
    styles,
    /\.zrv-hr--offer \.zrv-hr-side \.zrv-offer-letter--print-source\s*\{\s*display:\s*none;\s*\}/,
  )
  assert.match(
    styles,
    /\.zrv-hr--offer \.zrv-offer-letter--print-source\s*\{\s*display:\s*flex !important;\s*visibility:\s*visible !important;\s*opacity:\s*1 !important;\s*\}/,
  )
})

test('all recruitment services use the supplied API client and validate path IDs', async () => {
  const calls = []
  const client = {
    get: async (path, options) => {
      calls.push(['GET', path, options])
      if (path.endsWith('/job-titles'))
        return {
          data: [
            {
              jobId: '1',
              name: 'Inspector',
              jobGrade: 'G-4',
              departmentId: '2',
              departmentName: 'Quality',
              sectionId: '3',
              sectionName: 'Quality Section',
            },
          ],
        }
      if (path.endsWith('/departments')) return { data: [{ deptId: '2', name: 'Quality' }] }
      if (path.endsWith('/sections')) return { data: [{ sectionId: '3', name: 'Quality Section' }] }
      if (path.endsWith('/replacement-for')) return { data: ['Employee A'] }
      if (path.endsWith('/capabilities')) return { data: { canManageTicket: false } }
      throw new Error(`Unexpected lookup: ${path}`)
    },
  }
  const services = createHrRecruitmentServices({ client })
  assert.equal(services.client, client)
  const lookups = await services.requisitions.getLookups()
  assert.equal(lookups.requester, '')
  assert.deepEqual(lookups.jobs, [
    {
      id: '1',
      name: 'Inspector',
      jobGrade: 'G-4',
      departmentId: '2',
      departmentName: 'Quality',
      sectionId: '3',
      sectionName: 'Quality Section',
    },
  ])
  assert.deepEqual(await services.requisitions.getSections('2'), [
    { id: '3', name: 'Quality Section' },
  ])
  assert.deepEqual(await services.requisitions.getJobs('2', '3'), [
    {
      id: '1',
      name: 'Inspector',
      jobGrade: 'G-4',
      departmentId: '2',
      departmentName: 'Quality',
      sectionId: '3',
      sectionName: 'Quality Section',
    },
  ])
  assert.deepEqual(calls[4][2].params, { departmentId: '2' })
  assert.deepEqual(calls[5][2].params, { departmentId: '2', sectionId: '3' })
  assert.deepEqual(
    calls.map((call) => call[1]),
    [
      '/hr/requisitions/lookups/job-titles',
      '/hr/requisitions/lookups/departments',
      '/hr/requisitions/lookups/replacement-for',
      '/hr/requisitions/lookups/capabilities',
      '/hr/requisitions/lookups/sections',
      '/hr/requisitions/lookups/job-titles',
    ],
  )
  assert.throws(
    () => segment('../1'),
    (error) => error.code === 'INVALID_ID',
  )
  assert.throws(
    () => segment('0'),
    (error) => error.code === 'INVALID_ID',
  )
  assert.equal(segment('1'), '1')
})

test('the three forms show no demo text and keep live API wiring', async () => {
  const shell = await readFile(
    new URL(
      '../src/features/hr/recruitment/shared/components/RecruitmentShell.jsx',
      import.meta.url,
    ),
    'utf8',
  )
  const pages = await Promise.all(
    [
      'personnel-requisition/RequisitionPage.jsx',
      'interview-assessment/InterviewPage.jsx',
      'employment-offer/OfferPage.jsx',
    ].map((page) =>
      readFile(new URL(`../src/features/hr/recruitment/${page}`, import.meta.url), 'utf8'),
    ),
  )
  const service = await readFile(
    new URL('../src/features/hr/recruitment/shared/hrRecruitmentService.js', import.meta.url),
    'utf8',
  )
  // The header badge is opt-in (onboarding screens on demo data only).
  assert.doesNotMatch(shell, /hrRecruitmentDemo/)
  assert.match(
    shell,
    /export function RecruitmentHeader\(\{\s*title,\s*subtitle,\s*breadcrumb\s*=\s*COMMON_TEXT\.breadcrumb,\s*demo\s*=\s*false,\s*rightContent\s*=\s*null,?\s*\}\)/,
  )
  for (const page of pages) assert.doesNotMatch(page, /hrRecruitmentDemo|demo=/)
  assert.match(
    service,
    /client: apiClient,\s*requisitionClient: apiClient,\s*interviewClient: apiClient,\s*offerClient: apiClient/,
  )
  assert.match(service, /const REQUISITIONS_BASE = ["']\/hr\/requisitions["']/)
  assert.match(service, /const INTERVIEWS_BASE = ["']\/hr\/interview-assessments["']/)
  assert.match(service, /const OFFERS_BASE = ["']\/hr\/employment-offers["']/)
})
