// HR recruitment services use the existing requisition, interview and offer
// backend contracts without changing server-owned schemas or workflows.
// Relative imports keep this module loadable by the Node-native tests.
import { ApiError, apiClient } from '../../../../services/api/apiClient.js'
import { createListReadLimit } from '../../../../services/api/listReadLimit.js'
import { hrRecruitmentConfig } from './hrRecruitmentConfig.js'
import { createLazyClient } from '../../../../services/api/lazyClient.js'
import { postCounts } from '../../../../services/api/listCounts.js'
import { readAllPages } from '../../../../services/api/readAllPages.js'
import {
  ID_PATTERN,
  readInterview,
  readInterviewListItem,
  readOffer,
  readOfferListItem,
  readReport,
  readReportDepartments,
} from './hrRecruitmentContract.js'
import { COMP_KEYS, SPEC_KEYS } from '../interview-assessment/interviewModel.js'
import { BENEFIT_KEYS } from '../employment-offer/offerModel.js'
import { INTERVIEW_TEXT } from './text/interviewText.js'

export const HR_BASE = '/hr/recruitment'
export const HR_REPORTS_BASE = '/hr/reports'
export const REPORT_PAGE_SIZE = 10

const REQUISITIONS_BASE = '/hr/requisitions'
const INTERVIEWS_BASE = '/hr/interview-assessments'
const OFFERS_BASE = '/hr/employment-offers'
const PROBATION_BASE = '/hr/probation-evaluations'
const ORIENTATION_BASE = '/hr/orientation-trainings'
const CONTRACTOR_EMPLOYEES_BASE = '/hr/contractor-employees'
const OFFER_ALLOWANCE_TYPES = Object.freeze({
  housing: 'housing',
  transport: 'transportation',
  vacation: 'annual-vacation',
  ticket: 'ticket',
  medical: 'medical',
  contract: 'contract-period',
})
const SECONDARY_EDUCATION = Object.freeze({
  SECONDARY_EDUCATION: 'Secondary Education',
  DIPLOMA: 'Diploma',
  DEGREE: 'Degree',
  MASTERS_DEGREE: 'Masters Degree',
})
const DIVISION_OPTIONS = Object.freeze(
  ['AAP', 'PKG'].map((name) => Object.freeze({ code: name, name })),
)
const canonicalInterviewDivision = (value) => {
  const written = String(value ?? '').trim()
  return (
    {
      AAP: 'AAP',
      IPP: 'AAP',
      'NON-FOOD': 'AAP',
      PKG: 'PKG',
      FPP: 'PKG',
      FOOD: 'PKG',
    }[written.toUpperCase()] ?? written
  )
}
const INTERVIEW_TYPE_OPTIONS = Object.freeze(
  ['Personal', 'Online'].map((name) => Object.freeze({ code: name, name })),
)
const CANDIDATE_SOURCE_OPTIONS = Object.freeze(
  Object.entries(INTERVIEW_TEXT.candidateSources).map(([code, name]) =>
    Object.freeze({ code, name }),
  ),
)
const MARITAL_OPTIONS = Object.freeze(
  ['Single', 'Married'].map((name) => Object.freeze({ code: name, name })),
)
const CERTIFICATE_CHECK_OPTIONS = Object.freeze(
  ['Yes', 'No'].map((name) => Object.freeze({ code: name, name })),
)
const EDUCATION_OPTIONS = Object.freeze(
  Object.entries(SECONDARY_EDUCATION).map(([code, name]) => Object.freeze({ code, name })),
)
const uploadedFiles = new WeakSet()
const NULLABLE_REQUISITION_NUMBERS = new Set(['headcount', 'salaryMin', 'salaryMax'])

function legacyDate(value) {
  if (value == null || value === '') return ''
  if (typeof value !== 'string') return ''
  const match = /^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/.exec(value)
  if (!match) return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : ''
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ]
  const month = months.findIndex((item) => item.toLowerCase() === match[2].toLowerCase())
  if (month < 0) return ''
  const year = match[3].length === 2 ? `20${match[3]}` : match[3]
  return `${year}-${String(month + 1).padStart(2, '0')}-${match[1].padStart(2, '0')}`
}

function requisitionRecord(data) {
  if (!data || typeof data !== 'object' || !ID_PATTERN.test(String(data.requisitionId ?? ''))) {
    throw new ApiError('The server returned an unexpected requisition response.', {
      code: 'INVALID_RESPONSE',
    })
  }
  const text = (value) => (value == null ? '' : String(value))
  const yn = (value) => (value === 'Y' ? true : value === 'N' ? false : null)
  return Object.freeze({
    requisitionId: String(data.requisitionId),
    requisitionNumber: text(data.requisitionNumber),
    status: text(data.requisitionStatus),
    requesterName: text(data.requesterName),
    requestDate: legacyDate(data.requestDate),
    jobId: text(data.jobId),
    jobTitle: text(data.jobName),
    departmentId: text(data.deptId),
    departmentName: text(data.deptName),
    sectionId: text(data.sectionId),
    sectionName: text(data.sectionName),
    neededDate: legacyDate(data.dateNeeded),
    remark: text(data.remark),
    reason:
      data.reasonOfReq === 'Replacement'
        ? 'REPLACEMENT'
        : data.reasonOfReq === 'Addition'
          ? 'ADDITION'
          : '',
    replacementFor: text(data.replacementFor),
    additionReason: text(data.reason),
    budgeted: yn(data.budgeted),
    budgetedSalary: data.budgetedSal == null ? '' : String(data.budgetedSal),
    highSchool: yn(data.highSchool),
    diploma: yn(data.diploma),
    higherDiploma: yn(data.higherDiploma),
    degree: yn(data.degree),
    masterDegree: yn(data.masterDegree),
    gccExp: text(data.gccExp),
    workExp: text(data.workExp),
    skills: text(data.skills),
    otherRequirements: text(data.other),
    totalPackage: data.totalPackage ?? null,
    hiringCaseId: text(data.hiringCaseId),
    requisitionType: text(data.requisitionType),
    headcount: data.headcount == null ? null : Number(data.headcount),
    employmentType: text(data.employmentType),
    jobGrade: text(data.jobGrade),
    workLocation: text(data.workLocation),
    salaryMin: data.salaryMin == null ? null : Number(data.salaryMin),
    salaryMax: data.salaryMax == null ? null : Number(data.salaryMax),
    saudizationRequired: text(data.saudizationRequired),
    saudizationJustification: text(data.saudizationJustification),
    ticketStatus: text(data.ticketStatus),
    acceptedDate: legacyDate(data.acceptedDate),
    closedDate: legacyDate(data.closedDate),
    recruitmentActions: Array.isArray(data.recruitmentActions) ? data.recruitmentActions : [],
    attachments: Array.isArray(data.attachments)
      ? data.attachments.map((file) => ({
          attachmentId: String(file.attachmentId),
          fileName: text(file.fileName),
          sizeBytes: 0,
        }))
      : [],
    updatedAt: data.updatedAt ?? data.lastUpdateDate ?? null,
  })
}

function requisitionBody(body, requestDate) {
  const result = {
    ...(requestDate ? { requestDate } : {}),
    jobId: body.jobId || '',
    jobName: body.jobName,
    deptId: body.deptId || '',
    deptName: body.deptName,
    sectionId: body.sectionId || '',
    sectionName: body.sectionName,
    dateNeeded: body.dateNeeded,
    reasonOfReq: body.reasonOfReq,
    replacementFor: body.replacementFor || '',
    reason: body.reason || '',
    budgeted: body.budgeted || 'N',
    budgetedSal: body.budgetedSal === '' ? 0 : Number(body.budgetedSal),
    highSchool: body.highSchool || 'N',
    diploma: body.diploma || 'N',
    higherDiploma: body.higherDiploma || 'N',
    degree: body.degree || 'N',
    masterDegree: body.masterDegree || 'N',
    gccExp: body.gccExp || '0 - 2',
    workExp: body.workExp || '0 - 2',
    skills: body.skills || '',
    other: body.other || '',
    remark: body.remark || '',
    totalPackage:
      body.totalPackage === '' || body.totalPackage == null ? null : Number(body.totalPackage),
    requisitionType: body.requisitionType || '',
    headcount: body.headcount == null || body.headcount === '' ? null : Number(body.headcount),
    employmentType: body.employmentType || '',
    jobGrade: body.jobGrade || '',
    workLocation: body.workLocation || '',
    salaryMin: body.salaryMin === '' || body.salaryMin == null ? null : Number(body.salaryMin),
    salaryMax: body.salaryMax === '' || body.salaryMax == null ? null : Number(body.salaryMax),
    saudizationRequired: body.saudizationRequired || '',
    saudizationJustification: body.saudizationJustification || '',
  }
  return result
}

const cleanBackendText = (value) => (value == null || value === '-' ? '' : String(value))
const BACKEND_INTERVIEW_STATUSES = Object.freeze({
  incomplete: 'INCOMPLETE',
  inprocess: 'INPROCESS',
  approved: 'APPROVED',
  rejected: 'REJECTED',
})
const BACKEND_OUTCOMES = Object.freeze({
  passed: 'PASSED',
  hold: 'HOLD',
  failed: 'FAILED',
})
const FRONTEND_OUTCOMES = Object.freeze({
  PASSED: 'Passed',
  HOLD: 'Hold',
  FAILED: 'Failed',
})
const codeFromEducation = (value) =>
  Object.entries(SECONDARY_EDUCATION).find(([, name]) => name === value)?.[0] ?? ''
const textFromEducation = (value) => SECONDARY_EDUCATION[value] ?? ''
const interviewStatus = (value) =>
  BACKEND_INTERVIEW_STATUSES[String(value ?? '').toLowerCase()] ?? 'INCOMPLETE'
const interviewOutcome = (value) => BACKEND_OUTCOMES[String(value ?? '').toLowerCase()] ?? null
const backendOutcome = (value) => FRONTEND_OUTCOMES[value] ?? ''
// Legacy Oracle columns can return numbers as strings; the contract takes numbers.
const numeric = (value) => {
  if (value == null || String(value).trim() === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
// Blank legacy placeholders are stored as 0 (NVL on insert); keep them blank.
const numericOrBlank = (value) => {
  const parsed = numeric(value)
  return parsed === 0 ? null : parsed
}
// A legacy select can hold text that is not one of today's codes. Such a value
// cannot drive the form's select, so it reads as blank instead of failing the
// whole record (which would also block the read-only comparison).
const lookupValue = (value, options) => {
  const written = cleanBackendText(value).trim()
  return options.some((option) => option.code === written) ? written : null
}

function readBackendRatings(section, keys, ratePrefix, remarkPrefix) {
  const source = section ?? {}
  return Object.fromEntries(
    keys.map((key, index) => {
      const rating = source[`${ratePrefix}${index + 1}`]
      const remark = cleanBackendText(source[`${remarkPrefix}${index + 1}`])
      const normalizedRating =
        rating === 'N/A'
          ? 'N/A'
          : Number.isInteger(Number(rating)) && Number(rating) >= 1 && Number(rating) <= 5
            ? Number(rating)
            : null
      return [key, { rating: normalizedRating, remark }]
    }),
  )
}

function interviewRecord(data) {
  if (!data || typeof data !== 'object' || !ID_PATTERN.test(String(data.headerId ?? ''))) {
    throw new ApiError('The server returned an unexpected interview assessment response.', {
      code: 'INVALID_RESPONSE',
    })
  }
  const personal = data.personalSpec ?? {}
  const competency = data.jobCompetency ?? {}
  const evaluation = data.evaluation ?? {}
  const date = (value) => legacyDate(value) || null
  return readInterview({
    assessmentId: String(data.headerId),
    assessmentNumber: cleanBackendText(data.intNo) || null,
    status: interviewStatus(data.status),
    positionTitle: cleanBackendText(data.positionName) || null,
    requisitionNumber: cleanBackendText(data.requisitionNo),
    preScreeningDate: date(data.interviewDate),
    divisionCode: lookupValue(canonicalInterviewDivision(data.division), DIVISION_OPTIONS),
    expectedJoiningDate: date(data.joining),
    interviewTime: cleanBackendText(data.interviewTime),
    interviewTypeCode: lookupValue(data.interviewType, INTERVIEW_TYPE_OPTIONS),
    candidateName: cleanBackendText(data.candidateName),
    candidateEmail: cleanBackendText(data.candidateEmail),
    candidateSource: lookupValue(data.candidateSource, CANDIDATE_SOURCE_OPTIONS),
    candidateAge: numericOrBlank(data.age),
    nationality: cleanBackendText(data.nationality),
    maritalStatusCode: lookupValue(data.materialStatus, MARITAL_OPTIONS),
    location: cleanBackendText(data.location),
    certificateCode: codeFromEducation(data.secondaryEducation) || null,
    certificateCheckedCode: lookupValue(data.secondaryEducationChk, CERTIFICATE_CHECK_OPTIONS),
    major: cleanBackendText(data.major),
    currentEmployer: cleanBackendText(data.currentEmployer || data.companyName),
    lastPosition: cleanBackendText(data.lastPositionHeld),
    relevantExperienceYears: numericOrBlank(data.relevantYearsExperience),
    expectedBasic: numeric(data.expSalBasic),
    expectedTotal: numeric(data.expSalTotal),
    currentBasic: numeric(data.curSalBasic),
    currentTotal: numeric(data.curSalTotal),
    personalSpecification: readBackendRatings(personal, SPEC_KEYS, 'rate', 'remark'),
    personalSpecificationRemarks: cleanBackendText(personal.remarks),
    competency: readBackendRatings(competency, COMP_KEYS, 'cRating', 'cRemark'),
    competencyRemarks: cleanBackendText(competency.cRemarks),
    strengths: cleanBackendText(competency.sumStrength),
    weakness: cleanBackendText(competency.sumWeekness),
    outcome: interviewOutcome(evaluation.status),
    adminManagerName: cleanBackendText(evaluation.adminManager) || null,
    adminManager: cleanBackendText(evaluation.adminManager),
    managingDirector: cleanBackendText(evaluation.managningDirector),
    hrRepresentative: cleanBackendText(evaluation.hrRep),
    departmentRepresentative: cleanBackendText(evaluation.deptRep),
    payroll: cleanBackendText(data.attribute3),
    hrComment: cleanBackendText(evaluation.comment),
    interviewers: [data.interviewedBy, data.interviewedBy2, data.interviewedBy3].map(
      cleanBackendText,
    ),
    updatedAt: data.updatedAt ?? data.createdAt,
  })
}

function backendInterviewPayload(body) {
  const amount = (value) => (String(value ?? '').trim() === '' ? undefined : Number(value))
  const isoDate = (value) => String(value ?? '').trim() || undefined
  const cleanRatings = (group, keys, ratingPrefix, remarkPrefix) =>
    Object.fromEntries(
      keys.flatMap((key, index) => {
        const item = group[key] ?? {}
        const rating = item.rating === 'N/A' ? 'N/A' : item.rating ? String(item.rating) : ''
        return [
          [`${ratingPrefix}${index + 1}`, rating],
          [`${remarkPrefix}${index + 1}`, String(item.remark ?? '').trim()],
        ]
      }),
    )
  const ratingTotal = (group, keys) =>
    keys.reduce(
      (total, key) => total + (Number.isInteger(group[key]?.rating) ? group[key].rating : 0),
      0,
    )
  const interviewers = body.interviewers ?? ['', '', '']
  const outcome = backendOutcome(body.outcome)
  const payroll = String(body.payroll ?? '').trim()
  // The allowed units come from /lookups/payroll-units; the backend validates the value.
  if (!payroll) {
    throw new ApiError('Choose one of the available payroll business units.', {
      code: 'VALIDATION_ERROR',
      details: [{ field: 'payroll', message: 'Choose a payroll business unit.' }],
    })
  }
  const result = {
    candidateName: String(body.candidateName ?? '').trim(),
    candidateEmail: String(body.candidateEmail ?? '')
      .trim()
      .toLowerCase(),
    candidateSource: String(body.candidateSource ?? ''),
    requisitionNo: String(body.requisitionNumber ?? '').trim(),
    positionName: String(body.positionTitle ?? '').trim(),
    attribute3: payroll,
    status: 'Incomplete',
    interviewTime: String(body.interviewTime ?? ''),
    interviewType: String(body.interviewTypeCode ?? ''),
    materialStatus: String(body.maritalStatusCode ?? ''),
    secondaryEducation: textFromEducation(body.certificateCode),
    secondaryEducationChk: String(body.certificateCheckedCode ?? ''),
    lastPositionHeld: String(body.lastPosition ?? '').trim(),
    companyName: String(body.currentEmployer ?? '').trim(),
    currentEmployer: String(body.currentEmployer ?? '').trim(),
    location: String(body.location ?? '').trim(),
    major: String(body.major ?? '').trim(),
    division: canonicalInterviewDivision(body.divisionCode),
    nationality: String(body.nationality ?? '').trim(),
    relevantYearsExperience: amount(body.relevantExperienceYears),
    age: amount(body.candidateAge),
    interviewDate: isoDate(body.preScreeningDate),
    joining: isoDate(body.expectedJoiningDate),
    curSalBasic: amount(body.currentBasic),
    expSalBasic: amount(body.expectedBasic),
    curSalTotal: amount(body.currentTotal),
    expSalTotal: amount(body.expectedTotal),
    interviewedBy: String(interviewers[0] ?? '').trim(),
    interviewedBy2: String(interviewers[1] ?? '').trim(),
    interviewedBy3: String(interviewers[2] ?? '').trim(),
    personalSpec: {
      ...cleanRatings(body.personalSpecification, SPEC_KEYS, 'rate', 'remark'),
      rate9: ratingTotal(body.personalSpecification, SPEC_KEYS),
      remarks: String(body.personalSpecificationRemarks ?? '').trim(),
    },
    jobCompetency: {
      ...cleanRatings(body.competency, COMP_KEYS, 'cRating', 'cRemark'),
      cRating7: ratingTotal(body.competency, COMP_KEYS),
      cRemarks: String(body.competencyRemarks ?? '').trim(),
      sumStrength: String(body.strengths ?? '').trim(),
      sumWeekness: String(body.weakness ?? '').trim(),
    },
    evaluation: {
      status: outcome,
      interviewedBy: String(interviewers[0] ?? '').trim(),
      adminManager: String(body.adminManagerName ?? body.adminManager ?? '').trim(),
      managningDirector: String(body.managingDirector ?? '').trim(),
      hrRep: String(body.hrRepresentative ?? '').trim(),
      deptRep: String(body.departmentRepresentative ?? '').trim(),
      comment: String(body.hrComment ?? '').trim(),
    },
  }
  for (const key of [
    'age',
    'relevantYearsExperience',
    'curSalBasic',
    'expSalBasic',
    'curSalTotal',
    'expSalTotal',
  ]) {
    if (result[key] === undefined) delete result[key]
  }
  for (const key of ['interviewDate', 'joining']) if (!result[key]) delete result[key]
  return result
}

function interviewListItem(data) {
  if (!data || typeof data !== 'object' || !ID_PATTERN.test(String(data.headerId ?? ''))) {
    throw new ApiError('The server returned an unexpected interview assessment list.', {
      code: 'INVALID_RESPONSE',
    })
  }
  const updatedAt =
    data.creationDate instanceof Date
      ? data.creationDate.toISOString()
      : String(data.creationDate ?? '')
  return readInterviewListItem({
    assessmentId: String(data.headerId),
    assessmentNumber: cleanBackendText(data.intNo) || null,
    status: interviewStatus(data.headerStatus),
    candidateName: cleanBackendText(data.candidateName),
    candidateSource: lookupValue(data.candidateSource, CANDIDATE_SOURCE_OPTIONS),
    positionTitle: cleanBackendText(data.positionName) || null,
    outcome: interviewOutcome(data.evaluationStatus),
    requisitionNo: cleanBackendText(data.requisitionNo) || null,
    interviewDate: legacyDate(data.interviewDate) || null,
    personalSpecTotal: data.personalSpecTotal == null ? null : Number(data.personalSpecTotal),
    jobCompetencyTotal: data.jobCompetencyTotal == null ? null : Number(data.jobCompetencyTotal),
    strengths: cleanBackendText(data.strengths),
    weakness: cleanBackendText(data.weakness),
    updatedAt,
  })
}

const OFFER_LINE_FIELDS = Object.freeze({
  basic: ['basicSalary', 'basicSalaryAr'],
  housing: ['housingAllowance', 'housingAllowanceAr'],
  transport: ['transportation', 'transportationAr'],
  vacation: ['annualVacation', 'annualVacationAr'],
  ticket: ['ticket', 'ticketAr'],
  medical: ['medical', 'medicalAr'],
  contract: ['contractPeriod', 'contractPeriodAr'],
  start: ['approximateStartingDate', 'approximateStartingDateAr'],
  probation: ['probationaryPeriod', 'probationaryPeriodAr'],
})
const backendOfferStatus = (value) =>
  ({
    draft: 'DRAFT',
    complete: 'DRAFT', // legacy: a saved offer
    sent: 'SENT',
    accepted: 'ACCEPTED',
    completed: 'COMPLETED',
  })[String(value).trim().toLowerCase()] ?? 'INCOMPLETE'
const offerText = (value) => (value == null || value === '-' ? '' : String(value))

function offerRecord(data) {
  if (!data || typeof data !== 'object' || !ID_PATTERN.test(String(data.headerId ?? ''))) {
    throw new ApiError('The server returned an unexpected employment offer response.', {
      code: 'INVALID_RESPONSE',
    })
  }
  const line = data.line ?? {}
  const benefits = Object.fromEntries(
    BENEFIT_KEYS.map((key) => {
      const [englishKey, arabicKey] = OFFER_LINE_FIELDS[key]
      return [
        key,
        {
          en: line[englishKey] == null ? '' : String(line[englishKey]),
          ar: offerText(line[arabicKey]),
          autoArabic: key === 'basic' || key === 'start',
        },
      ]
    }),
  )
  const reqNo = data.reqNo == null || Number(data.reqNo) === 0 ? '' : String(data.reqNo)
  const updatedAt = data.updatedAt ?? data.createdAt
  return readOffer({
    offerId: String(data.headerId),
    offerNumber: data.offerNumber ?? null,
    status: backendOfferStatus(data.status),
    canRecordAcceptance: data.canRecordAcceptance === true,
    acceptedDate: data.acceptedDate ?? null,
    acceptByDate: data.acceptByDate ?? null,
    candidateAcceptedAt: data.candidateAcceptedAt ?? null,
    position: offerText(data.position),
    offerDate: data.offerDate ?? null,
    division: offerText(data.division),
    salutation: offerText(data.to),
    salutationAr: offerText(data.toArabic),
    candidateNameEn: offerText(data.employeeName),
    candidateNameAr: offerText(data.employeeNameAr),
    intNo: offerText(data.intNo),
    reqNo,
    applicant: offerText(data.applicant),
    candidateEmail: offerText(data.candidateEmail),
    benefits,
    comments: offerText(line.comment),
    currency: 'SAR',
    updatedAt:
      updatedAt == null
        ? null
        : updatedAt instanceof Date
          ? updatedAt.toISOString()
          : String(updatedAt),
  })
}

function offerListItem(data) {
  if (!data || typeof data !== 'object' || !ID_PATTERN.test(String(data.headerId ?? ''))) {
    throw new ApiError('The server returned an unexpected employment offer list.', {
      code: 'INVALID_RESPONSE',
    })
  }
  return readOfferListItem({
    offerId: String(data.headerId),
    offerNumber: null,
    status: backendOfferStatus(data.status),
    position: offerText(data.position),
    candidateNameEn: offerText(data.employeeName),
    requisitionNo: offerText(data.requisitionNo) || null,
    offerDate: legacyDate(data.offerDate) || null,
    updatedAt: data.lastUpdateDate || data.creationDate,
  })
}

function backendOfferPayload(body) {
  const basicText = String(body.benefits.basic.en ?? '')
    .trim()
    .replaceAll(',', '')
  const basicSalary = basicText === '' ? undefined : Number(basicText)
  if (basicText !== '' && (!Number.isFinite(basicSalary) || basicSalary < 0)) {
    throw new ApiError('Enter a valid basic salary.', {
      code: 'VALIDATION_ERROR',
      details: [{ field: 'basic', message: 'Enter a valid basic salary.' }],
    })
  }
  const line = Object.fromEntries(
    BENEFIT_KEYS.flatMap((key) => {
      const [englishKey, arabicKey] = OFFER_LINE_FIELDS[key]
      const row = body.benefits[key]
      if (key === 'basic')
        return [
          [englishKey, basicSalary],
          [arabicKey, String(row.ar ?? '').trim()],
        ]
      return [
        [englishKey, String(row.en ?? '').trim()],
        [arabicKey, String(row.ar ?? '').trim()],
      ]
    }),
  )
  line.approximateStartingDate = String(body.benefits.start.en ?? '').trim()
  line.comment = String(body.comments ?? '').trim()
  if (basicSalary === undefined) delete line.basicSalary
  const result = {
    offerDate: String(body.offerDate ?? '').trim(),
    acceptByDate: body.acceptByDate || null,
    employeeName: String(body.candidateNameEn ?? '').trim(),
    employeeNameAr: String(body.candidateNameAr ?? '').trim(),
    candidateEmail: String(body.candidateEmail ?? '').trim(),
    position: String(body.position ?? '').trim(),
    division: String(body.division ?? '').trim(),
    to: String(body.salutation ?? '').trim(),
    toArabic: String(body.salutationAr ?? '').trim(),
    applicant: String(body.applicant ?? '').trim(),
    intNo: String(body.intNo ?? '').trim(),
    line,
  }
  const reqNo = String(body.reqNo ?? '').trim()
  if (reqNo) result.reqNo = reqNo
  return result
}

function createBackendRequisitionService({ client }) {
  const getById = async (id, { signal } = {}) =>
    requisitionRecord((await client.get(`${REQUISITIONS_BASE}/${segment(id)}`, { signal })).data)
  return Object.freeze({
    async getLookups({ signal } = {}) {
      const keys = ['jobs', 'departments', 'replacements', 'capabilities']
      const results = await Promise.allSettled([
        client.get(`${REQUISITIONS_BASE}/lookups/job-titles`, { signal }),
        client.get(`${REQUISITIONS_BASE}/lookups/departments`, { signal }),
        client.get(`${REQUISITIONS_BASE}/lookups/replacement-for`, { signal }),
        client.get(`${REQUISITIONS_BASE}/lookups/capabilities`, { signal }),
      ])
      if (signal?.aborted)
        throw (
          results.find((result) => result.status === 'rejected')?.reason ??
          Object.assign(new Error('Aborted'), { name: 'AbortError' })
        )
      const data = results.map((result) =>
        result.status === 'fulfilled' ? result.value?.data : null,
      )
      const valid = [
        Array.isArray(data[0]),
        Array.isArray(data[1]),
        Array.isArray(data[2]),
        typeof data[3]?.canManageTicket === 'boolean',
      ]
      // Capabilities only controls optional HR actions; it is not a form option.
      // Keep its safe false default without reporting it as a failed form lookup.
      const lookupErrors = Object.freeze(
        keys
          .slice(0, 3)
          .filter((_, index) => results[index].status === 'rejected' || !valid[index]),
      )
      const replacements = Array.isArray(data[2])
        ? data[2]
            .map((item) => {
              if (typeof item === 'string') return item
              return String(item?.fullName ?? item?.employeeName ?? item?.name ?? '')
            })
            .filter(Boolean)
        : []
      return Object.freeze({
        jobs: Object.freeze(
          (Array.isArray(data[0]) ? data[0] : [])
            .map((item) => ({
              id: String(item.jobId ?? ''),
              name: String(item.name ?? ''),
              jobGrade: String(item.jobGrade ?? ''),
              departmentId: String(item.departmentId ?? ''),
              departmentName: String(item.departmentName ?? ''),
              sectionId: String(item.sectionId ?? ''),
              sectionName: String(item.sectionName ?? ''),
            }))
            .filter((item) => item.name),
        ),
        departments: Object.freeze(
          (Array.isArray(data[1]) ? data[1] : [])
            .map((item) => ({
              id: String(item.deptId ?? ''),
              name: String(item.name ?? ''),
            }))
            .filter((item) => item.name),
        ),
        // Requester identity comes from the authenticated profile, not a second employee lookup.
        requester: '',
        replacements: Object.freeze(replacements),
        // Server-verified HR capability also controls editing already-approved records.
        capabilities: Object.freeze({
          canManageTicket: data[3]?.canManageTicket === true,
        }),
        lookupErrors,
      })
    },
    async getSections(departmentId, { signal } = {}) {
      const { data } = await client.get(`${REQUISITIONS_BASE}/lookups/sections`, {
        params: { departmentId },
        signal,
      })
      return data.map((item) => ({ id: String(item.sectionId), name: String(item.name) }))
    },
    async getJobs(departmentId, sectionId, { signal } = {}) {
      const { data } = await client.get(`${REQUISITIONS_BASE}/lookups/job-titles`, {
        params: { departmentId, sectionId },
        signal,
      })
      return data.map((item) => ({
        id: String(item.jobId),
        name: String(item.name),
        jobGrade: String(item.jobGrade ?? ''),
        departmentId: String(item.departmentId ?? ''),
        departmentName: String(item.departmentName ?? ''),
        sectionId: String(item.sectionId ?? ''),
        sectionName: String(item.sectionName ?? ''),
      }))
    },
    async checkDuplicates({ jobName, deptName, workLocation, excludeId }, { signal } = {}) {
      const result = await client.get(`${REQUISITIONS_BASE}/lookups/duplicate-check`, {
        params: { jobName, deptName, workLocation, excludeId },
        signal,
      })
      if (!Array.isArray(result.data)) {
        throw new ApiError('The server returned an unexpected duplicate check response.', {
          code: 'INVALID_RESPONSE',
        })
      }
      return result.data.map((item) => ({
        requisitionId: String(item.requisitionId),
        requisitionNumber: String(item.requisitionNumber ?? ''),
        jobName: String(item.jobName ?? ''),
        deptName: String(item.deptName ?? ''),
        workLocation: String(item.workLocation ?? ''),
        requestDate: String(item.requestDate ?? ''),
        requisitionStatus: String(item.requisitionStatus ?? ''),
      }))
    },
    getById,
    async changeRecruitmentStatus(id, action, expectedStatus, reason = '') {
      await client.post(`${REQUISITIONS_BASE}/${segment(id)}/recruitment-status`, {
        action,
        expectedStatus,
        reason,
      })
      return getById(id)
    },
    async removeAttachment(requisitionId, attachmentId) {
      await client.delete(
        `${REQUISITIONS_BASE}/${segment(requisitionId)}/attachments/${segment(attachmentId)}`,
      )
    },
    async deleteDraft(requisitionId) {
      await client.delete(`${REQUISITIONS_BASE}/${segment(requisitionId)}`)
    },
    // Workflow Manager V2: submit (or resubmit after rejection), then the saved record again.
    async submitForApproval(requisitionId) {
      // Starting approval writes the whole first level (Workflow Manager V2): allow a slow database link.
      const result = await client.post(
        `${REQUISITIONS_BASE}/${segment(requisitionId)}/submit`,
        {},
        { timeout: 60_000 },
      )
      const outcome = result.data ?? {}
      return {
        record: await getById(requisitionId),
        resumed: outcome.resumed === true,
        eventCode: outcome.eventCode ?? 'SUBMIT',
      }
    },
    async getApproval(requisitionId, { signal } = {}) {
      const result = await client.get(`${REQUISITIONS_BASE}/${segment(requisitionId)}/approval`, {
        signal,
      })
      if (
        !result.data ||
        typeof result.data.live !== 'boolean' ||
        !Array.isArray(result.data.cycles)
      ) {
        throw new ApiError('The server returned an unexpected approval history.', {
          code: 'INVALID_RESPONSE',
        })
      }
      return Object.freeze({
        live: result.data.live,
        cycles: result.data.cycles.map((cycle) =>
          Object.freeze({
            cycleNo: Number(cycle.cycleNo),
            eventCode: String(cycle.eventCode ?? 'SUBMIT'),
            status: String(cycle.status ?? ''),
            currentStageNo: cycle.currentStageNo ?? null,
            submittedAt: cycle.submittedAt ?? null,
            submittedByName: cycle.submittedByName ?? null,
            completedAt: cycle.completedAt ?? null,
            stages: (cycle.stages ?? []).map((stage) => Object.freeze({ ...stage })),
            tasks: (cycle.tasks ?? []).map((task) => Object.freeze({ ...task })),
            actions: (cycle.actions ?? []).map((action) => Object.freeze({ ...action })),
          }),
        ),
      })
    },
    async searchReplacementEmployees(search, { signal } = {}) {
      const result = await client.get(`${REQUISITIONS_BASE}/lookups/replacement-for`, {
        params: { search },
        signal,
      })
      if (!Array.isArray(result.data) || result.data.some((name) => typeof name !== 'string')) {
        throw new ApiError('The server returned an unexpected employee list.', {
          code: 'INVALID_RESPONSE',
        })
      }
      return {
        items: result.data.map((name, index) => ({
          employeeId: String(index),
          name,
        })),
      }
    },
    async getBudget(fullName, { signal } = {}) {
      const result = await client.get(`${REQUISITIONS_BASE}/lookups/budget`, {
        params: { fullName },
        signal,
      })
      if (
        !result.data ||
        result.data.fullName !== fullName ||
        typeof result.data.totalPackage !== 'number'
      ) {
        throw new ApiError('The server returned an unexpected budget response.', {
          code: 'INVALID_RESPONSE',
        })
      }
      return result.data
    },
    async findSubmitted(requisitionNumber, { signal } = {}) {
      const number = String(requisitionNumber ?? '').trim()
      if (!number) return null
      const result = await client.get(REQUISITIONS_BASE, {
        params: {
          search: number,
          requisitionStatus: 'Approved',
          page: 1,
          pageSize: 100,
        },
        signal,
      })
      if (!Array.isArray(result.data))
        throw new ApiError('The server returned an unexpected requisition list.', {
          code: 'INVALID_RESPONSE',
        })
      const item = result.data.find(
        (row) => String(row.requisitionNumber ?? '').toLowerCase() === number.toLowerCase(),
      )
      return item
        ? Object.freeze({
            requisitionId: String(item.requisitionId),
            requisitionNumber: String(item.requisitionNumber),
            status: String(item.requisitionStatus),
            jobTitle: String(item.jobName ?? ''),
          })
        : null
    },
    async saveDraft(id, body, requestDate, attachments = []) {
      const payload = requisitionBody(body, id ? null : requestDate)
      const files =
        typeof Blob === 'undefined'
          ? []
          : attachments.filter(
              (item) => item?.file instanceof Blob && !uploadedFiles.has(item.file),
            )
      const requestBody = files.length
        ? (() => {
            const form = new FormData()
            for (const [key, value] of Object.entries(payload)) {
              if (value == null && NULLABLE_REQUISITION_NUMBERS.has(key)) {
                form.append(key, '')
                continue
              }
              if (value !== null && value !== undefined) form.append(key, String(value))
            }
            for (const item of files) form.append('files', item.file, item.fileName)
            return form
          })()
        : payload
      const response = id
        ? await client.put(`${REQUISITIONS_BASE}/${segment(id)}`, requestBody)
        : await client.post(REQUISITIONS_BASE, requestBody)
      files.forEach((item) => uploadedFiles.add(item.file))
      const savedId = id ? String(response.data.requisitionId) : String(response.data.requisitionId)
      return getById(savedId)
    },
    // The list totals of many filter sets (dashboard), one request.
    counts: (queries, options) => postCounts(client, REQUISITIONS_BASE, queries, options),
    async list({ page = 1, limit = REPORT_PAGE_SIZE, ...filters } = {}, { signal } = {}) {
      const result = await client.get(REQUISITIONS_BASE, {
        params: { ...listParams(filters), page, pageSize: limit },
        signal,
      })
      if (!Array.isArray(result.data) || !result.pagination)
        throw new ApiError('The server returned an unexpected requisition list.', {
          code: 'INVALID_RESPONSE',
        })
      return Object.freeze({
        items: Object.freeze(
          result.data.map((item) =>
            Object.freeze({
              requisitionId: String(item.requisitionId),
              requisitionNumber: String(item.requisitionNumber ?? ''),
              status: String(item.requisitionStatus ?? ''),
              jobTitle: String(item.jobName ?? ''),
              // CREATION_DATE arrives as 'DD-Mon-YY', which Date cannot parse reliably.
              departmentName: String(item.deptName ?? ''),
              requesterName: String(item.requesterName ?? ''),
              requestDate: legacyDate(item.requestDate),
              neededDate: legacyDate(item.dateNeeded),
              reason: String(item.reasonOfReq ?? ''),
              workLocation: String(item.workLocation ?? ''),
              ticketStatus: String(item.ticketStatus ?? ''),
              updatedAt: item.lastUpdateDate ?? (legacyDate(item.creationDate) || null),
            }),
          ),
        ),
        pagination: result.pagination,
      })
    },
  })
}

// Report filters and sort of a list call, sent as the backend's list query; blanks are left out.
function listParams(filters) {
  return Object.fromEntries(
    Object.entries(filters).filter(
      ([, value]) => value !== undefined && value !== null && value !== '',
    ),
  )
}

// Path identifiers are Oracle NUMBER values kept as decimal strings.
export function segment(value) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw new ApiError('The selected record is invalid.', {
      code: 'INVALID_ID',
    })
  }
  return value
}

// Only defined values are sent; empty strings mean "no filter".
function query(values) {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([, value]) => value !== undefined && value !== null && value !== '',
    ),
  )
}

export function createRequisitionService({ client }) {
  return createBackendRequisitionService({ client })
}

export function createInterviewService({ client }) {
  const getById = async (id, { signal } = {}) =>
    interviewRecord((await client.get(`${INTERVIEWS_BASE}/${segment(id)}`, { signal })).data)
  return Object.freeze({
    async getLookups({ signal } = {}) {
      const keys = [
        'nationalities',
        'requisitions',
        'employees',
        'payrollUnits',
        'candidateSources',
      ]
      const results = await Promise.allSettled([
        client.get(`${INTERVIEWS_BASE}/lookups/nationalities`, { signal }),
        client.get(`${INTERVIEWS_BASE}/lookups/requisitions`, { signal }),
        client.get(`${INTERVIEWS_BASE}/lookups/employees`, { signal }),
        client.get(`${INTERVIEWS_BASE}/lookups/payroll-units`, { signal }),
        client.get(`${INTERVIEWS_BASE}/lookups/candidate-sources`, { signal }),
      ])
      if (signal?.aborted)
        throw (
          results.find((result) => result.status === 'rejected')?.reason ??
          Object.assign(new Error('Aborted'), { name: 'AbortError' })
        )
      const data = results.map((result) =>
        result.status === 'fulfilled' ? result.value?.data : null,
      )
      const valid = data.map(Array.isArray)
      const lookupErrors = Object.freeze(
        keys.filter((_, index) => results[index].status === 'rejected' || !valid[index]),
      )
      const approvedRequisitions = (Array.isArray(data[1]) ? data[1] : [])
        .map((item) => ({
          requisitionNumber: String(item?.requisitionNumber ?? ''),
          jobName: String(item?.jobName ?? ''),
        }))
        .filter((item) => item.requisitionNumber && item.jobName)
      return Object.freeze({
        payrollBusinessUnits: Object.freeze(
          (Array.isArray(data[3]) ? data[3] : [])
            .map((item) =>
              Object.freeze({
                code: String(item?.code ?? ''),
                name: String(item?.name ?? '') || String(item?.code ?? ''),
              }),
            )
            .filter((item) => item.code),
        ),
        candidateSources: Object.freeze(
          (Array.isArray(data[4]) ? data[4] : [])
            .map((item) =>
              Object.freeze({
                code: String(item?.code ?? ''),
                name: String(item?.name ?? '') || String(item?.code ?? ''),
              }),
            )
            .filter((item) => item.code),
        ),
        divisions: DIVISION_OPTIONS,
        interviewTypes: INTERVIEW_TYPE_OPTIONS,
        maritalStatuses: MARITAL_OPTIONS,
        certificates: EDUCATION_OPTIONS,
        certificateChecks: CERTIFICATE_CHECK_OPTIONS,
        nationalities: Object.freeze(
          (Array.isArray(data[0]) ? data[0] : []).map(String).filter(Boolean),
        ),
        requisitions: Object.freeze(approvedRequisitions),
        employees: Object.freeze(
          (Array.isArray(data[2]) ? data[2] : []).map(String).filter(Boolean),
        ),
        lookupErrors,
      })
    },
    // The list totals of many filter sets (dashboard), one request.
    counts: (queries, options) => postCounts(client, INTERVIEWS_BASE, queries, options),
    async list({ page = 1, limit = REPORT_PAGE_SIZE, ...filters } = {}, { signal } = {}) {
      const result = await client.get(INTERVIEWS_BASE, {
        params: { ...listParams(filters), page, pageSize: limit },
        signal,
      })
      if (!Array.isArray(result.data) || !result.pagination)
        throw new ApiError('The server returned an unexpected interview assessment list.', {
          code: 'INVALID_RESPONSE',
        })
      const items = Object.freeze(result.data.map(interviewListItem))
      return Object.freeze({
        items,
        pagination: Object.freeze({
          ...result.pagination,
          limit: result.pagination.limit ?? limit,
        }),
      })
    },
    getById,
    async save(id, body, existingRecord = null) {
      const payload = backendInterviewPayload(body)
      const result = id
        ? await client.put(`${INTERVIEWS_BASE}/${segment(id)}`, payload)
        : await client.post(INTERVIEWS_BASE, payload)
      const response = result.data ?? {}
      const savedId = String(id ?? response.headerId ?? '')
      if (!ID_PATTERN.test(savedId))
        throw new ApiError('The server did not return an interview assessment ID.', {
          code: 'INVALID_RESPONSE',
        })
      // A successful POST/PUT is already the server's commit confirmation. Do
      // not make that confirmation depend on a second GET, which can fail after
      // the transaction committed and incorrectly invite a duplicate retry.
      const confirmedAt =
        response.updatedAt ??
        response.createdAt ??
        existingRecord?.updatedAt ??
        new Date().toISOString()
      return interviewRecord({
        ...payload,
        ...response,
        headerId: savedId,
        intNo: response.intNo ?? existingRecord?.assessmentNumber ?? null,
        status: response.status ?? existingRecord?.status ?? 'Incomplete',
        createdAt: response.createdAt ?? confirmedAt,
        updatedAt: confirmedAt,
      })
    },
    async remove(id) {
      await client.delete(`${INTERVIEWS_BASE}/${segment(id)}`)
    },
    // Workflow Manager V2: submit (or resubmit after rejection), then the saved record again.
    async submitForApproval(id) {
      // Starting approval writes the whole first level: allow a slow database link.
      const result = await client.post(
        `${INTERVIEWS_BASE}/${segment(id)}/submit`,
        {},
        { timeout: 60_000 },
      )
      return { record: await getById(id), eventCode: result.data?.eventCode ?? 'SUBMIT' }
    },
  })
}

// Titles, business units and allowance values change rarely, so an open of the offer form
// reuses the last answer for this long instead of sending 8 of its 10 lookup requests again.
// The candidate lists are always fresh: who has been offered changes as HR works.
const OFFER_STATIC_LOOKUP_TTL_MS = 10 * 60 * 1000

export function createOfferService({ client, now = () => Date.now() }) {
  const getById = async (id, { signal, retryRead } = {}) =>
    offerRecord((await client.get(`${OFFERS_BASE}/${segment(id)}`, { signal, retryRead })).data)
  // Shared across opens, so not tied to one page's signal; a failure is forgotten at once.
  const staticLookups = new Map()
  const staticLookup = (path, params) => {
    const key = `${path}?${JSON.stringify(params ?? {})}`
    const cached = staticLookups.get(key)
    if (cached && now() - cached.at < OFFER_STATIC_LOOKUP_TTL_MS) return cached.request
    const request = client
      .get(`${OFFERS_BASE}/lookups/${path}`, params ? { params } : {})
      .catch((error) => {
        if (staticLookups.get(key)?.request === request) staticLookups.delete(key)
        throw error
      })
    staticLookups.set(key, { at: now(), request })
    return request
  }
  return Object.freeze({
    async getLookups({ signal } = {}) {
      const allowanceEntries = Object.entries(OFFER_ALLOWANCE_TYPES)
      const keys = [
        'candidates',
        'duplicateCheck',
        'titles',
        'businessUnits',
        ...allowanceEntries.map(([key]) => `allowance:${key}`),
      ]
      const requests = [
        client.get(`${OFFERS_BASE}/lookups/candidates`, { signal }),
        client.get(`${OFFERS_BASE}/lookups/candidates`, {
          params: { excludeOffered: true },
          signal,
        }),
        staticLookup('titles'),
        staticLookup('business-units'),
        ...allowanceEntries.map(([, type]) => staticLookup('allowances', { type })),
      ]
      const results = await Promise.allSettled(requests)
      if (signal?.aborted)
        throw (
          results.find((result) => result.status === 'rejected')?.reason ??
          Object.assign(new Error('Aborted'), { name: 'AbortError' })
        )
      const data = results.map((result) =>
        result.status === 'fulfilled' ? result.value?.data : null,
      )
      const valid = data.map((value, index) =>
        index === 3 ? Array.isArray(value?.businessUnits) : Array.isArray(value),
      )
      const lookupErrors = Object.freeze(
        keys.filter((_, index) => results[index].status === 'rejected' || !valid[index]),
      )
      const allowances = Object.fromEntries(
        allowanceEntries.map(([key], index) => {
          const value = data[index + 4]
          return [
            key,
            Object.freeze(
              (Array.isArray(value) ? value : [])
                .map((item) =>
                  Object.freeze({
                    meaning: String(item?.meaning ?? ''),
                    description: offerText(item?.description),
                  }),
                )
                .filter((item) => item.meaning),
            ),
          ]
        }),
      )
      const candidates = Object.freeze(
        (Array.isArray(data[0]) ? data[0] : [])
          .map((item) =>
            Object.freeze({
              headerId: String(item?.headerId ?? ''),
              intNo: String(item?.intNo ?? ''),
              candidateName: offerText(item?.candidateName),
              positionName: offerText(item?.positionName),
              requisitionNo: item?.requisitionNo == null ? '' : String(item.requisitionNo),
              candidateEmail: offerText(item?.candidateEmail),
            }),
          )
          .filter((item) => item.intNo && item.candidateName),
      )
      const eligibleInterviewNos = new Set(
        (Array.isArray(data[1]) ? data[1] : [])
          .map((item) =>
            String(item?.intNo ?? '')
              .trim()
              .toLowerCase(),
          )
          .filter(Boolean),
      )
      const existingOfferInterviewNos = Object.freeze(
        valid[1]
          ? [...new Set(candidates.map((item) => item.intNo.trim().toLowerCase()))].filter(
              (intNo) => intNo && !eligibleInterviewNos.has(intNo),
            )
          : [],
      )
      return Object.freeze({
        candidates,
        existingOfferInterviewNos,
        duplicateCheckAvailable: valid[1],
        titles: Object.freeze(
          (Array.isArray(data[2]) ? data[2] : [])
            .map((item) =>
              Object.freeze({
                meaning: offerText(item?.meaning),
                description: offerText(item?.description),
              }),
            )
            .filter((item) => item.meaning),
        ),
        businessUnits: Object.freeze(
          Array.isArray(data[3]?.businessUnits) ? data[3].businessUnits.map(String) : [],
        ),
        allowances: Object.freeze(allowances),
        lookupErrors,
      })
    },
    async numberToArabic(number, { signal } = {}) {
      const numeric = Number(number)
      if (!Number.isFinite(numeric) || numeric < 0) return ''
      const { data } = await client.get(`${OFFERS_BASE}/lookups/number-to-arabic`, {
        params: { number: numeric },
        signal,
        retryRead: false,
      })
      return offerText(data?.output)
    },
    async hijriDate(date, { signal } = {}) {
      const { data } = await client.get(`${OFFERS_BASE}/lookups/hijri-date`, {
        params: { date },
        signal,
        retryRead: false,
      })
      return offerText(data?.hijri)
    },
    // The list totals of many filter sets (dashboard), one request.
    counts: (queries, options) => postCounts(client, OFFERS_BASE, queries, options),
    async list({ page = 1, limit = REPORT_PAGE_SIZE, ...filters } = {}, { signal } = {}) {
      const result = await client.get(OFFERS_BASE, {
        params: { ...listParams(filters), page, pageSize: limit },
        signal,
      })
      if (!Array.isArray(result.data) || !result.pagination)
        throw new ApiError('The server returned an unexpected employment offer list.', {
          code: 'INVALID_RESPONSE',
        })
      return Object.freeze({
        items: Object.freeze(result.data.map(offerListItem)),
        pagination: Object.freeze({
          ...result.pagination,
          limit: result.pagination.limit ?? limit,
        }),
      })
    },
    getById,
    async save(id, body) {
      const payload = backendOfferPayload(body)
      const result = id
        ? await client.put(`${OFFERS_BASE}/${segment(id)}`, payload)
        : await client.post(OFFERS_BASE, payload)
      const savedId = String(id ?? result.data?.headerId ?? '')
      if (!ID_PATTERN.test(savedId))
        throw new ApiError('The server did not return an employment offer ID.', {
          code: 'INVALID_RESPONSE',
        })
      try {
        return await getById(savedId, { retryRead: false })
      } catch (error) {
        if (error?.status === 404 || error?.status === 401 || error?.status === 403) throw error
        const benefits = Object.fromEntries(
          BENEFIT_KEYS.map((key) => {
            const row = body?.benefits?.[key] ?? {}
            return [
              key,
              {
                en: String(row.en ?? ''),
                ar: String(row.ar ?? ''),
                autoArabic:
                  typeof row.autoArabic === 'boolean' ? row.autoArabic : Boolean(row.linked),
              },
            ]
          }),
        )
        return readOffer({
          ...body,
          offerId: savedId,
          offerNumber: null,
          status: body?.status === 'ACCEPTED' ? 'ACCEPTED' : 'DRAFT',
          canRecordAcceptance: false,
          acceptedDate: null,
          benefits,
          currency: body?.currency || 'SAR',
          updatedAt: body?.updatedAt ?? null,
        })
      }
    },
    async remove(id) {
      await client.delete(`${OFFERS_BASE}/${segment(id)}`)
    },
    async accept(id, acceptedDate, reason = '') {
      await client.post(`${OFFERS_BASE}/${segment(id)}/accept`, { acceptedDate, reason })
      return getById(id)
    },
    async listSentVersions(id, { signal } = {}) {
      return (await client.get(`${OFFERS_BASE}/${segment(id)}/versions`, { signal })).data
    },
    async getCompensationSummary(reqNo, { signal } = {}) {
      const result = await client.get(`${OFFERS_BASE}/lookups/salary-band`, {
        params: { reqNo },
        signal,
        retryRead: false,
      })
      return result.data
    },
    // Uses the accept-by date saved on the offer unless one is given. `letterPdf` (Blob) is the
    // printed letter attached to the candidate's e-mail.
    async markSent(id, acceptByDate, letterPdf) {
      const body = new FormData()
      if (acceptByDate) body.append('acceptByDate', acceptByDate)
      if (letterPdf) body.append('letterPdf', letterPdf, 'offer-letter.pdf')
      return (await client.post(`${OFFERS_BASE}/${segment(id)}/send`, body)).data
    },
    async getSentVersion(id, versionNo) {
      const { data } = await client.get(
        `${OFFERS_BASE}/${segment(id)}/versions/${segment(versionNo)}`,
      )
      return offerRecord({ ...data.snapshot, offerNumber: data.offerNumber })
    },
    // New-hire journey (HR only): eligibility, the matching EBS employees and the linked
    // orientation / probation. `reason` is NOT_AN_EMPLOYEE when EBS has not created the hire yet.
    async getOnboarding(id, { signal } = {}) {
      const { data } = await client.get(`${OFFERS_BASE}/${segment(id)}/onboarding`, {
        signal,
        retryRead: false,
      })
      return {
        offerId: data?.offerId ?? id,
        candidateName: data?.candidateName ?? '',
        eligible: Boolean(data?.eligible),
        reason: data?.reason ?? null,
        employeeMatches: Array.isArray(data?.employeeMatches) ? data.employeeMatches : [],
        orientation: data?.orientation ?? null,
        probation: data?.probation ?? null,
      }
    },
  })
}

export function createOrientationService({ client }) {
  const dateOnly = (value) =>
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : ''
  const textValue = (value) => (value == null || value === '-' ? '' : String(value))
  const readRecord = (data) => {
    if (
      !data ||
      !ID_PATTERN.test(String(data.headerId ?? '')) ||
      !Array.isArray(data.lines) ||
      !['Y', 'N'].includes(data.flag)
    ) {
      throw new ApiError('The server returned an unexpected orientation training.', {
        code: 'INVALID_RESPONSE',
      })
    }
    const approval = data.approval ?? { live: false, cycles: [] }
    if (typeof approval.live !== 'boolean' || !Array.isArray(approval.cycles)) {
      throw new ApiError('The server returned unexpected orientation approval details.', {
        code: 'INVALID_RESPONSE',
      })
    }
    return Object.freeze({
      scheduleId: String(data.headerId),
      scheduleNumber: textValue(data.reference) || String(data.headerId),
      status: String(data.status ?? ''),
      rawStatus: textValue(data.rawStatus),
      flag: data.flag,
      employee: Object.freeze({
        employeeId: textValue(data.personId),
        employeeNumber: textValue(data.empNo),
        name: textValue(data.empname),
        employmentType: textValue(data.type),
        startDate: dateOnly(data.startDate),
        section: textValue(data.section),
        division: textValue(data.division),
        divisionName: textValue(data.divisionName),
        position: textValue(data.position),
        grade: '',
        departmentName: textValue(data.section),
      }),
      fromDate: dateOnly(data.fromOrient),
      toDate: dateOnly(data.toOrient),
      offerId: textValue(data.offerId),
      scheduledByName: textValue(data.orientationBy),
      lines: Object.freeze(
        data.lines.map((line) =>
          Object.freeze({
            lineId: String(line.lineId),
            department: textValue(line.department),
            departmentHead: textValue(line.departmentHead),
            fromDate: dateOnly(line.fromDate),
            toDate: dateOnly(line.toDate),
            orientationDays: textValue(line.orientationDays),
            timeFrom: textValue(line.timeFrom),
            timeTo: textValue(line.timeTo),
            orientationPeriod: textValue(line.orientationPeriod),
            remarks: textValue(line.remarks),
            departmentHeadEmpNo: textValue(line.departmentHeadEmpNo),
            activityStatus: textValue(line.activityStatus),
            activityRemarks: textValue(line.activityRemarks),
            actedAt: textValue(line.actedAt),
          }),
        ),
      ),
      approval: Object.freeze({
        live: approval.live,
        cycles: Object.freeze(
          approval.cycles.map((cycle) => {
            if (
              !cycle ||
              !Number.isInteger(Number(cycle.cycleNo)) ||
              typeof cycle.status !== 'string' ||
              !Array.isArray(cycle.stages) ||
              !Array.isArray(cycle.tasks) ||
              !Array.isArray(cycle.actions)
            ) {
              throw new ApiError('The server returned unexpected orientation approval history.', {
                code: 'INVALID_RESPONSE',
              })
            }
            return Object.freeze({
              cycleNo: Number(cycle.cycleNo),
              eventCode: String(cycle.eventCode ?? 'SUBMIT'),
              status: cycle.status,
              currentStageNo: cycle.currentStageNo ?? null,
              submittedAt: cycle.submittedAt ?? null,
              submittedByName: cycle.submittedByName ?? null,
              completedAt: cycle.completedAt ?? null,
              stages: Object.freeze(cycle.stages.map((stage) => Object.freeze({ ...stage }))),
              tasks: Object.freeze(cycle.tasks.map((task) => Object.freeze({ ...task }))),
              actions: Object.freeze(cycle.actions.map((action) => Object.freeze({ ...action }))),
            })
          }),
        ),
      }),
      updatedAt: data.createdAt ?? null,
    })
  }
  // The legacy report columns (nht_list.php).
  const readListItem = (data, flag) =>
    Object.freeze({
      scheduleId: String(data.headerId),
      scheduleNumber: textValue(data.reference) || String(data.headerId),
      status: String(data.status ?? ''),
      flag,
      employeeNumber: textValue(data.empNo),
      employeeName: textValue(data.empname),
      divisionName: textValue(data.divisionName),
      section: textValue(data.section),
      position: textValue(data.position),
      employmentType: textValue(data.type),
      fromDate: dateOnly(data.fromOrient),
      toDate: dateOnly(data.toOrient),
      startDate: dateOnly(data.startDate),
      scheduledBy: textValue(data.orientationBy),
      pendingAt: textValue(data.pendingAt),
      workflowStart: dateOnly(data.workflowStart),
      workflowEnd: dateOnly(data.workflowEnd),
      lastAction: textValue(data.lastAction),
      updatedAt: data.createdAt ?? null,
      // Department-head sign-off counts; null until the schedule is approved.
      activityProgress: data.activityProgress
        ? Object.freeze({
            total: Number(data.activityProgress.total) || 0,
            completed: Number(data.activityProgress.completed) || 0,
            notCompleted: Number(data.activityProgress.notCompleted) || 0,
            pending: Number(data.activityProgress.pending) || 0,
            overdue: Number(data.activityProgress.overdue) || 0,
          })
        : null,
    })
  const readEmployee = (item) =>
    Object.freeze({
      employeeId: String(item.personId),
      employeeNumber: String(item.empNo),
      name: String(item.fullName),
      employmentType: String(item.empType ?? ''),
      startDate: dateOnly(item.startDate),
      section: textValue(item.section),
      division: textValue(item.division),
      position: textValue(item.position),
      grade: '',
      departmentName: textValue(item.section),
    })
  // The two variants number their records independently: legacy opens form/{id}/{Y|N}.
  const variant = (flag) => (['Y', 'N'].includes(flag) ? { flag } : {})
  const getById = async (id, { signal, flag } = {}) =>
    readRecord(
      (
        await client.get(`${ORIENTATION_BASE}/${segment(id)}`, {
          params: variant(flag),
          signal,
        })
      ).data,
    )
  return Object.freeze({
    async getLookups({ signal } = {}) {
      const [employees, managers] = await Promise.all([
        client.get(`${ORIENTATION_BASE}/lookups/employees`, { signal }),
        client.get(`${ORIENTATION_BASE}/lookups/managers`, { signal }),
      ])
      if (!Array.isArray(employees.data) || !Array.isArray(managers.data))
        throw new ApiError('The server returned unexpected orientation options.', {
          code: 'INVALID_RESPONSE',
        })
      return Object.freeze({
        employees: Object.freeze(employees.data.map(readEmployee)),
        managers: Object.freeze(
          managers.data.map((item) =>
            Object.freeze({
              code: String(item.fullName),
              name: String(item.fullName),
              employeeNumber: String(item.empNo),
            }),
          ),
        ),
      })
    },
    async searchEmployees(search, { signal } = {}) {
      const { data } = await client.get(`${ORIENTATION_BASE}/lookups/employees`, {
        params: { search },
        signal,
      })
      if (!Array.isArray(data))
        throw new ApiError('The server returned an unexpected employee list.', {
          code: 'INVALID_RESPONSE',
        })
      return { items: data.map(readEmployee) }
    },
    async employeeSetup(empNo, { signal } = {}) {
      const [detailsResult, flagResult] = await Promise.all([
        client.get(`${ORIENTATION_BASE}/lookups/employee-details`, {
          params: { empNo },
          signal,
        }),
        client.get(`${ORIENTATION_BASE}/lookups/flag`, {
          params: { empNo },
          signal,
        }),
      ])
      const details = detailsResult.data
      const type = String(details?.empType ?? '')
      const { data: skillResult } = await client.get(`${ORIENTATION_BASE}/lookups/skills`, {
        params: { empType: type },
        signal,
      })
      if (!Array.isArray(skillResult?.skills) || !['Y', 'N'].includes(flagResult.data?.flag))
        throw new ApiError('The server returned unexpected employee orientation details.', {
          code: 'INVALID_RESPONSE',
        })
      return Object.freeze({
        employee: Object.freeze({
          employeeId: String(details.personId),
          employeeNumber: String(details.empNo),
          name: String(details.empname),
          employmentType: type,
          startDate: dateOnly(details.startDate),
          section: textValue(details.section),
          division: textValue(details.division),
          position: textValue(details.position),
          grade: '',
          departmentName: textValue(details.section),
          directManager: textValue(details.directManager),
        }),
        flag: flagResult.data.flag,
        departments: Object.freeze(skillResult.skills.map(String)),
      })
    },
    // The list totals of many filter sets (dashboard); each set names its table with `flag`.
    counts: (queries, options) => postCounts(client, ORIENTATION_BASE, queries, options),
    async list(
      { page = 1, limit = REPORT_PAGE_SIZE, flag = 'Y', ...filters } = {},
      { signal } = {},
    ) {
      if (!['Y', 'N'].includes(flag))
        throw new ApiError('Choose a valid orientation table.', {
          code: 'INVALID_PARAMS',
        })
      // The activity filter applies to Production (N) only; the server refuses it on Shared.
      const sent = flag === 'N' ? filters : { ...filters, activity: undefined }
      const result = await client.get(ORIENTATION_BASE, {
        params: { ...listParams(sent), flag, page, pageSize: limit },
        signal,
      })
      if (!Array.isArray(result.data) || !result.pagination)
        throw new ApiError('The server returned an unexpected orientation training list.', {
          code: 'INVALID_RESPONSE',
        })
      return Object.freeze({
        items: Object.freeze(result.data.map((item) => readListItem(item, flag))),
        pagination: result.pagination,
      })
    },
    getById,
    // Only the answers of the legacy form: Name (empNo), From and each row's Department Head,
    // dates, times and remark. The server fills the employee fields, To (= From), Scheduled By,
    // Ref #, Orientation Days and Orientation Time.
    async save(id, body, { flag } = {}) {
      const payload = {
        empNo: body.employee.employeeNumber,
        fromOrient: body.fromOrient,
        // Only a new schedule started from an accepted employment offer carries the link.
        ...(!id && body.offerId ? { offerId: String(body.offerId) } : {}),
        lines: body.lines.map((line) => ({
          ...(line.lineId ? { lineId: line.lineId } : {}),
          department: line.department,
          departmentHead: line.departmentHead || '',
          departmentHeadEmpNo: line.departmentHeadEmpNo || '',
          fromDate: line.fromDate || '',
          toDate: line.toDate || '',
          timeFrom: line.timeFrom || '',
          timeTo: line.timeTo || '',
          remarks: line.remarks || '',
        })),
      }
      const result = id
        ? await client.put(`${ORIENTATION_BASE}/${segment(id)}`, payload, {
            params: variant(flag),
          })
        : await client.post(ORIENTATION_BASE, payload)
      const savedId = String(id ?? result.data?.headerId ?? '')
      if (!ID_PATTERN.test(savedId))
        throw new ApiError('The server did not return an orientation training ID.', {
          code: 'INVALID_RESPONSE',
        })
      return getById(savedId, { flag: result.data?.flag ?? flag })
    },
    async remove(id, { flag } = {}) {
      await client.delete(`${ORIENTATION_BASE}/${segment(id)}`, {
        params: variant(flag),
      })
    },
    async removeLine(id, lineId, { flag } = {}) {
      await client.delete(`${ORIENTATION_BASE}/${segment(id)}/lines/${segment(lineId)}`, {
        params: variant(flag),
      })
    },
    async submitForApproval(id, { flag } = {}) {
      const result = await client.post(
        `${ORIENTATION_BASE}/${segment(id)}/submit`,
        {},
        { params: variant(flag), timeout: 60_000 },
      )
      return {
        record: await getById(id, { flag }),
        eventCode: result.data?.eventCode ?? 'SUBMIT',
      }
    },
    // Department-head sign-off: the signed-in head's activities on approved schedules.
    async myActivities(state = 'PENDING', { signal } = {}) {
      const result = await client.get(`${ORIENTATION_BASE}/activities/mine`, {
        params: { state },
        signal,
      })
      return Array.isArray(result.data) ? result.data : []
    },
    async recordActivityOutcome(headerId, lineId, { outcome, remarks = '' }) {
      const result = await client.put(
        `${ORIENTATION_BASE}/${segment(headerId)}/lines/${segment(lineId)}/outcome`,
        { outcome, remarks },
      )
      return result.data
    },
    async rescheduleActivity(headerId, lineId, { fromDate, toDate = '', remarks = '' }) {
      const result = await client.put(
        `${ORIENTATION_BASE}/${segment(headerId)}/lines/${segment(lineId)}/reschedule`,
        { fromDate, toDate, remarks },
      )
      return result.data
    },
    async activityTrainers({ signal } = {}) {
      const result = await client.get(`${ORIENTATION_BASE}/activities/trainers`, { signal })
      return Array.isArray(result.data)
        ? result.data.map((item) =>
            Object.freeze({
              empNo: String(item.empNo),
              fullName: String(item.fullName),
            }),
          )
        : []
    },
    async delegateActivity(headerId, lineId, { trainerEmpNo, remarks = '' }) {
      const result = await client.put(
        `${ORIENTATION_BASE}/${segment(headerId)}/lines/${segment(lineId)}/delegate`,
        { trainerEmpNo, remarks },
      )
      return result.data
    },
  })
}

export function createEmployeeReportService({ client }) {
  // The report's overview and breakdown issue many filtered list requests
  // together. Keep them from exhausting the shared LOW Oracle pool.
  const runListRead = createListReadLimit(4)
  // Legacy XX_CON_EMPLOYEE_INFO rows may lack an id, employee number, name, contractor or
  // status, and some have EMP_ID 0; they are listed with empty values instead of failing the
  // whole page (the id is only a row key here). A value that is present must be well-formed.
  const LEGACY_ID = /^[0-9]{1,19}$/
  const readEmployee = (item) => {
    if (
      !item ||
      typeof item !== 'object' ||
      (item.emp_id != null && !LEGACY_ID.test(String(item.emp_id))) ||
      (item.status != null && !['Active', 'Inactive'].includes(item.status))
    ) {
      throw new ApiError('The server returned an unexpected employee report row.', {
        code: 'INVALID_RESPONSE',
      })
    }
    return Object.freeze({
      empId: item.emp_id == null ? '' : String(item.emp_id),
      employeeNumber: String(item.employee_number ?? ''),
      name: String(item.employee_name ?? ''),
      division: String(item.division ?? ''),
      iqamah: Number(item.iqamah),
      department: String(item.department ?? ''),
      productionSection: String(item.prod_dep ?? ''),
      directBoss: String(item.direct_boss ?? ''),
      directBossId: item.direct_boss_id == null ? '' : String(item.direct_boss_id),
      jobId: item.job == null ? '' : String(item.job),
      jobTitle: String(item.job_title ?? ''),
      place: String(item.place ?? ''),
      replacement: item.replacement == null ? '' : String(item.replacement),
      rate: Number(item.rate ?? 0),
      startDate: String(item.start_date ?? ''),
      endDate: String(item.end_date ?? ''),
      status: item.status ?? '',
      ajeer: Boolean(item.ajeer),
      sfda: Boolean(item.sfda),
      blacklist: Boolean(item.blacklist),
      remark: String(item.remark ?? ''),
      contractorNumber: String(item.con_number ?? ''),
      contractorName: String(item.con_name ?? ''),
      createdAt: item.creation_date ?? null,
      updatedAt: item.updated_date ?? null,
    })
  }
  return Object.freeze({
    async getLookups({ signal } = {}) {
      const names = ['divisions', 'departments', 'contractors']
      const results = await Promise.all(
        names.map((name) =>
          client.get(`${CONTRACTOR_EMPLOYEES_BASE}/lookups/${name}`, {
            signal,
          }),
        ),
      )
      const valid = results.map((result) => Array.isArray(result.data))
      if (valid.some((ok) => !ok))
        throw new ApiError('The server returned unexpected employee report filters.', {
          code: 'INVALID_RESPONSE',
        })
      const [divisions, departments, contractors] = results.map((result) =>
        result.data.map((item) =>
          Object.freeze({
            value: String(item.value),
            label: String(item.label),
          }),
        ),
      )
      return Object.freeze({
        divisions: Object.freeze(divisions),
        departments: Object.freeze(departments),
        contractors: Object.freeze(contractors),
      })
    },
    async list(params = {}, { signal } = {}) {
      const result = await runListRead(
        () =>
          client.get(CONTRACTOR_EMPLOYEES_BASE, {
            params: query({
              division: params.division,
              department: params.department,
              contractor_number: params.contractorNumber,
              status: params.status,
              date_from: params.dateFrom,
              date_to: params.dateTo,
              page: params.page ?? 1,
              limit: params.limit ?? 50,
              sort: params.sort ?? 'employee_number',
              order: params.order ?? 'asc',
            }),
            signal,
          }),
        signal,
      )
      if (!Array.isArray(result.data) || !result.pagination)
        throw new ApiError('The server returned an unexpected employee report.', {
          code: 'INVALID_RESPONSE',
        })
      return Object.freeze({
        items: Object.freeze(result.data.map(readEmployee)),
        pagination: result.pagination,
      })
    },
  })
}

const PROBATION_RESULTS = Object.freeze(['ACCEPTABLE', 'NOT_ACCEPTABLE'])

export function createProbationService({ client }) {
  const fromLegacyDate = (value) => {
    if (typeof value !== 'string') return ''
    const match = /^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/.exec(value)
    if (!match) return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : ''
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ]
    const month = months.findIndex((name) => name.toLowerCase() === match[2].toLowerCase())
    return month < 0
      ? ''
      : `${match[3].length === 2 ? `20${match[3]}` : match[3]}-${String(month + 1).padStart(2, '0')}-${match[1].padStart(2, '0')}`
  }
  const textValue = (value) => (value == null || value === '-' ? '' : String(value))
  const readRecord = (data) => {
    if (!data || !ID_PATTERN.test(String(data.headerId ?? '')) || !Array.isArray(data.lines))
      throw new ApiError('The server returned an unexpected probation evaluation.', {
        code: 'INVALID_RESPONSE',
      })
    const approval = data.approval ?? { live: false, cycles: [] }
    if (typeof approval.live !== 'boolean' || !Array.isArray(approval.cycles)) {
      throw new ApiError('The server returned unexpected probation approval details.', {
        code: 'INVALID_RESPONSE',
      })
    }
    return Object.freeze({
      evaluationId: String(data.headerId),
      evaluationNumber: String(data.headerId),
      status: String(data.requestStatus ?? 'DRAFT'),
      // FORM_DATE is the employee's joining date (legacy meaning); null when blank.
      formDate: fromLegacyDate(data.formDate),
      createdAt: fromLegacyDate(data.createdAt),
      evaluationPeriod: textValue(data.evaluationPeriod),
      formType: textValue(data.formType),
      employee: Object.freeze({
        employeeId: textValue(data.empId),
        employeeNumber: textValue(data.employeeNumber),
        name: textValue(data.employeeName),
        position: textValue(data.jobTitle),
        grade: textValue(data.grade),
        departmentName: textValue(data.department),
        startDate: fromLegacyDate(data.formDate),
      }),
      fromDate: fromLegacyDate(data.fromDate),
      toDate: fromLegacyDate(data.toDate),
      comment: textValue(data.comment),
      comments: textValue(data.comments),
      preparedBy: textValue(data.preparedBy),
      totalRating: Number(data.totalRating ?? 0),
      lines: Object.freeze(
        data.lines.map((line) =>
          Object.freeze({
            // A stored 0 means "not rated"; the form represents that as blank.
            lineId: String(line.lineId),
            param: textValue(line.param),
            paramAr: textValue(line.paramAr),
            rating: Number(line.rating) || '',
          }),
        ),
      ),
      approval: Object.freeze({
        live: approval.live,
        cycles: Object.freeze(
          approval.cycles.map((cycle) => {
            if (
              !cycle ||
              !Number.isInteger(Number(cycle.cycleNo)) ||
              typeof cycle.status !== 'string' ||
              !Array.isArray(cycle.stages) ||
              !Array.isArray(cycle.tasks) ||
              !Array.isArray(cycle.actions)
            ) {
              throw new ApiError('The server returned unexpected probation approval history.', {
                code: 'INVALID_RESPONSE',
              })
            }
            return Object.freeze({
              cycleNo: Number(cycle.cycleNo),
              eventCode: String(cycle.eventCode ?? 'SUBMIT'),
              status: cycle.status,
              currentStageNo: cycle.currentStageNo ?? null,
              submittedAt: cycle.submittedAt ?? null,
              submittedByName: cycle.submittedByName ?? null,
              completedAt: cycle.completedAt ?? null,
              stages: Object.freeze(cycle.stages.map((stage) => Object.freeze({ ...stage }))),
              tasks: Object.freeze(cycle.tasks.map((task) => Object.freeze({ ...task }))),
              actions: Object.freeze(cycle.actions.map((action) => Object.freeze({ ...action }))),
            })
          }),
        ),
      }),
    })
  }
  const listItem = (data) =>
    Object.freeze({
      evaluationId: String(data.headerId),
      evaluationNumber: String(data.headerId),
      status: String(data.requestStatus ?? 'DRAFT'),
      employeeName: String(data.employeeName ?? ''),
      employeeNumber: textValue(data.employeeNumber),
      jobTitle: textValue(data.jobTitle),
      department: textValue(data.department),
      formType: String(data.formType ?? ''),
      totalRating: Number(data.totalRating ?? 0),
      // Derived by the server from TOTAL_RATING (71+ ACCEPTABLE).
      evaluationResult: PROBATION_RESULTS.includes(data.evaluationResult)
        ? data.evaluationResult
        : '',
      // The pending approver; null until the approval workflow exists.
      pendingAt: textValue(data.pendingAt),
      createdAt: fromLegacyDate(data.createdAt),
    })
  const getById = async (id, { signal } = {}) =>
    readRecord((await client.get(`${PROBATION_BASE}/${segment(id)}`, { signal })).data)
  return Object.freeze({
    // Employees are not preloaded: the picker searches the API as the user types.
    async getLookups({ signal } = {}) {
      const [types, requestor] = await Promise.all([
        client.get(`${PROBATION_BASE}/lookups/form-types`, { signal }),
        client.get(`${PROBATION_BASE}/lookups/requestor`, { signal }),
      ])
      if (!Array.isArray(types.data?.formTypes))
        throw new ApiError('The server returned unexpected probation form options.', {
          code: 'INVALID_RESPONSE',
        })
      return Object.freeze({
        probation: Object.freeze({
          formTypes: Object.freeze(
            types.data.formTypes.map((name) =>
              Object.freeze({
                code: String(name),
                name: String(name),
                criteria: Object.freeze([]),
              }),
            ),
          ),
          ratingScale: Object.freeze([]),
        }),
        requestor: requestor.data ?? null,
      })
    },
    // The criteria of a form type, in order (legacy showDropInfo); empty when not available.
    async criteria(formType, { signal } = {}) {
      const { data } = await client.get(`${PROBATION_BASE}/lookups/criteria`, {
        params: { formType },
        signal,
      })
      if (!Array.isArray(data?.criteria))
        throw new ApiError('The server returned unexpected criteria.', {
          code: 'INVALID_RESPONSE',
        })
      return Object.freeze(
        data.criteria.map((item) =>
          Object.freeze({
            param: textValue(item?.param),
            paramAr: textValue(item?.paramAr),
          }),
        ),
      )
    },
    async employeeDetails(name, { signal } = {}) {
      const { data } = await client.get(`${PROBATION_BASE}/lookups/employee-details`, {
        params: { empName: name },
        signal,
      })
      return Object.freeze({
        employeeId: String(data?.ids?.personId ?? ''),
        employeeNumber: String(data?.ids?.employeeNumber ?? ''),
        name,
        startDate: fromLegacyDate(data?.hire?.startDate),
        position: String(data?.job?.name ?? ''),
        grade: '',
        departmentName: String(data?.dept?.name ?? ''),
      })
    },
    // New-hire journey: probation end (joining date + offer's period) and orientation outcomes
    // of one employee of the hierarchy.
    async newHireContext(empNo, { signal } = {}) {
      const { data } = await client.get(`${PROBATION_BASE}/lookups/new-hire`, {
        params: { empNo },
        signal,
        retryRead: false,
      })
      return data ?? null
    },
    // New hires of the hierarchy whose probation ends within `withinDays` and who have no
    // evaluation yet, overdue first.
    async dueEvaluations(withinDays = 30, { signal } = {}) {
      const { data } = await client.get(`${PROBATION_BASE}/lookups/due`, {
        params: { withinDays },
        signal,
      })
      return Array.isArray(data) ? data : []
    },
    // The signed-in user's reporting hierarchy (legacy rule), filtered on the server by name or
    // employee number; a blank search lists the first matches. Details load on selection.
    async searchEmployees(search = '', { signal } = {}) {
      const term = String(search).trim()
      const { data } = await client.get(`${PROBATION_BASE}/lookups/employees`, {
        ...(term ? { params: { search: term } } : {}),
        signal,
      })
      if (!Array.isArray(data))
        throw new ApiError('The server returned unexpected employees.', {
          code: 'INVALID_RESPONSE',
        })
      const items = data
        .filter((item) => typeof item?.fullName === 'string' && item.fullName)
        .map((item) =>
          Object.freeze({
            employeeId: '',
            employeeNumber: String(item.employeeNumber ?? ''),
            name: item.fullName,
            position: '',
            grade: '',
            departmentName: '',
            startDate: '',
          }),
        )
      return Object.freeze({
        items: Object.freeze(items),
        pagination: Object.freeze({
          page: 1,
          limit: items.length,
          total: items.length,
          totalPages: items.length ? 1 : 0,
          hasNextPage: false,
          hasPreviousPage: false,
        }),
      })
    },
    // The list totals of many filter sets (dashboard), one request.
    counts: (queries, options) => postCounts(client, PROBATION_BASE, queries, options),
    async list({ page = 1, limit = REPORT_PAGE_SIZE, ...filters } = {}, { signal } = {}) {
      const result = await client.get(PROBATION_BASE, {
        params: { ...listParams(filters), page, pageSize: limit },
        signal,
      })
      if (!Array.isArray(result.data) || !result.pagination)
        throw new ApiError('The server returned an unexpected probation evaluation list.', {
          code: 'INVALID_RESPONSE',
        })
      return Object.freeze({
        items: Object.freeze(result.data.map(listItem)),
        pagination: result.pagination,
      })
    },
    getById,
    // Only what the legacy forms save. A new evaluation: form type, employee, joining date (omitted
    // when blank), period and the ratings by criterion position (blank omitted, stored as 0); the
    // server adds the criteria, the employee details and the total. A saved one: Comments,
    // Suggestion and each line's rating.
    async save(id, body) {
      const payload = id
        ? {
            comment: body.comment.replace(/\r\n?/gu, '\n').trim(),
            comments: body.comments.replace(/\r\n?/gu, '\n').trim(),
            lines: body.lines.map((line) => ({
              lineId: line.lineId,
              rating: Number(line.rating),
            })),
          }
        : {
            formType: body.formType,
            employeeNumber: body.employee.employeeNumber,
            ...(body.formDate ? { formDate: body.formDate } : {}),
            fromDate: body.fromDate,
            toDate: body.toDate,
            lines: body.lines.map((line) =>
              Number(line.rating) ? { rating: Number(line.rating) } : {},
            ),
          }
      const result = id
        ? await client.put(`${PROBATION_BASE}/${segment(id)}`, payload)
        : await client.post(PROBATION_BASE, payload)
      const savedId = String(id ?? result.data?.headerId ?? '')
      if (!ID_PATTERN.test(savedId))
        throw new ApiError('The server did not return a probation evaluation ID.', {
          code: 'INVALID_RESPONSE',
        })
      return getById(savedId)
    },
    async remove(id) {
      await client.delete(`${PROBATION_BASE}/${segment(id)}`)
    },
    async submitForApproval(id) {
      const result = await client.post(
        `${PROBATION_BASE}/${segment(id)}/submit`,
        {},
        { timeout: 60_000 },
      )
      return {
        record: await getById(id),
        eventCode: result.data?.eventCode ?? 'SUBMIT',
      }
    },
  })
}

// Periodwise Employees: every employee attached to the department (or all departments) at any
// point in [dateFrom, dateTo]. The server derives age, service and flags, pages the rows and
// returns the KPIs and chart data of the full scope (period, department, status) as `summary`.
const PERIODWISE_BASE = `${HR_REPORTS_BASE}/periodwise-employees`
export const PERIODWISE_PAGE_SIZE = 25
const EXPORT_PAGE_SIZE = 100
const EXPORT_MAX_PAGES = 200

export function createReportService({ client }) {
  const params = (filters) =>
    query({
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      department: filters.department,
      status: filters.status,
      search: filters.search,
      nationality: filters.nationality,
      ageBand: filters.ageBand,
      flagged: filters.flagged ? 'true' : undefined,
      sortBy: filters.sortBy,
      sortDir: filters.sortDir,
      page: filters.page ?? 1,
      pageSize: filters.pageSize ?? PERIODWISE_PAGE_SIZE,
    })
  const periodwiseEmployees = async (filters, { signal } = {}) =>
    readReport(await client.get(PERIODWISE_BASE, { params: params(filters), signal }))
  return Object.freeze({
    periodwiseEmployees,
    async departments({ signal } = {}) {
      const { data } = await client.get(`${PERIODWISE_BASE}/lookups/departments`, { signal })
      return readReportDepartments(data)
    },
    // Every row of the filtered set (CSV export and printing); pages after the first are read a
    // few at a time.
    async allRows(filters, { signal } = {}) {
      const rows = await readAllPages(
        (page) => periodwiseEmployees({ ...filters, page, pageSize: EXPORT_PAGE_SIZE }, { signal }),
        {
          itemsOf: (result) => result.rows,
          maxPages: EXPORT_MAX_PAGES,
          tooLarge: () =>
            new ApiError('The report is too large to export at once; narrow the filters.', {
              code: 'REPORT_TOO_LARGE',
            }),
        },
      )
      return Object.freeze(rows)
    },
  })
}

// The one switch between demo data and the real API.
// Demo adapter: loaded only when demo mode is on (a separate chunk), see lazyClient.js.
const createDemoClient = () =>
  createLazyClient(() => import('./demo/demoClient.js').then((mod) => mod.createDemoClient()))

export function selectClient({ demo, api = apiClient, createDemo = createDemoClient } = {}) {
  return demo ? createDemo() : api
}

// `onboardingClient` serves the session-only report, legacy suggestions and
// employee search. Orientation, probation and the three recruitment forms use
// authenticated API clients.
export function createHrRecruitmentServices({
  client,
  requisitionClient = client,
  interviewClient = client,
  offerClient = client,
  onboardingClient = client,
  probationClient = client,
  orientationClient = client,
}) {
  return Object.freeze({
    client,
    onboardingClient,
    // All recruitment forms use the authenticated API, including in dev.
    requisitions: createBackendRequisitionService({
      client: requisitionClient,
    }),
    interviews: createInterviewService({ client: interviewClient }),
    offers: createOfferService({ client: offerClient }),
    // Suggestions/report lookup and employee search remain on the onboarding adapter.
    orientations: createOrientationService({ client: orientationClient }),
    employeeReport: createEmployeeReportService({ client }),
    probations: createProbationService({ client: probationClient }),
    reports: createReportService({ client: onboardingClient }),
  })
}

// The demo adapter cannot see the session, so the signed-in user's name is
// passed to it for the server-assigned "scheduled by" and "prepared by"
// values. The real API takes them from the session; this is a no-op for any
// client without `identify`.
export function identifyDemoUser(name, client = hrRecruitmentServices.onboardingClient) {
  client.identify?.(typeof name === 'string' && name.trim() ? name.trim() : null)
}

export const hrRecruitmentServices = createHrRecruitmentServices({
  client: apiClient,
  requisitionClient: apiClient,
  interviewClient: apiClient,
  offerClient: apiClient,
  onboardingClient: selectClient({ demo: hrRecruitmentConfig.demo }),
  probationClient: apiClient,
  orientationClient: apiClient,
})
// The onboarding screens show a "Demo data" badge while they use the demo adapter.
export const hrRecruitmentDemo = hrRecruitmentConfig.demo
export const attachmentsSupported = true
