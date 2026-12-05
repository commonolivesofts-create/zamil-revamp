// Response readers for the HR employee services API (proposed contract, see
// the feature README). Each reader keeps only documented fields, keeps Oracle
// IDs as decimal strings and rejects a malformed response as a whole. The demo
// adapter returns the same shapes and is read through the same functions.
import { ApiError } from '../../../../services/api/apiClient.js'
import { isIsoDate } from '../../recruitment/shared/hrFormat.js'
import {
  CHANGE_TYPES,
  PAY_KEYS,
  RECORD_CHANGE_ROUTE,
  RECORD_CHANGE_STATUSES,
} from '../personal-status-change/recordChangeModel.js'
import { APPROVAL_STATES } from './approvals.js'
import {
  OFFICE_APPROVALS,
  TRANSFER_ROUTE,
  TRANSFER_STATUSES,
  YES_NO,
} from '../transfer-request/transferModel.js'
import {
  APPRAISAL_STATUSES,
  CRITERIA_COUNT,
  EXPLANATION_MAX,
  GRADES,
  RATINGS,
} from '../../talent-management/performance-appraisal/appraisalModel.js'

export const ID_PATTERN = /^[1-9][0-9]{0,18}$/
export const LOOKUP_CODE = /^[A-Za-z0-9_+-]{1,40}$/
// Director employee IDs, e.g. D-1004.
const DIRECTOR_ID = /^[A-Za-z0-9-]{1,20}$/

function invalid() {
  throw new ApiError('The server returned an unexpected response.', { code: 'INVALID_RESPONSE' })
}
const check = (condition) => {
  if (!condition) invalid()
}
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const id = (value) => {
  check(typeof value === 'string' && ID_PATTERN.test(value))
  return value
}
const text = (value, max = 4000) => {
  check(typeof value === 'string' && value.length <= max)
  return value
}
const date = (value) => {
  check(isIsoDate(value))
  return value
}
const nullableDate = (value) => (value === null ? null : date(value))
const instant = (value) => {
  check(typeof value === 'string' && !Number.isNaN(Date.parse(value)))
  return value
}
const code = (value) => {
  check(typeof value === 'string' && LOOKUP_CODE.test(value))
  return value
}
const nullableCode = (value) => (value === null ? null : code(value))
const amount = (value) => {
  check(typeof value === 'number' && Number.isFinite(value) && value >= 0)
  return value
}
const nullableAmount = (value) => (value === null ? null : amount(value))
const oneOf = (value, allowed) => {
  check(allowed.includes(value))
  return value
}
const list = (value, read) => {
  check(Array.isArray(value))
  return Object.freeze(value.map(read))
}

const option = (item) => {
  check(isObject(item))
  return Object.freeze({ code: code(item.code), name: text(item.name, 200) })
}
const options = (value) => list(value, option)
const person = (value) => {
  check(isObject(value))
  return Object.freeze({
    name: text(value.name, 200),
    employeeNumber: text(value.employeeNumber, 40),
  })
}
const attachment = (item) => {
  check(isObject(item))
  check(Number.isInteger(item.sizeBytes) && item.sizeBytes >= 0)
  return Object.freeze({ fileName: text(item.fileName, 255), sizeBytes: item.sizeBytes })
}

// The current (or revised) employee record: position, the six monthly pay
// items, grade, level and family status.
function readRecordValues(value, { nullable }) {
  check(isObject(value))
  const pay = nullable ? nullableAmount : amount
  const coded = nullable ? (item) => (item === null ? null : code(item)) : code
  return Object.freeze({
    positionCode: coded(value.positionCode),
    ...Object.fromEntries(PAY_KEYS.map((key) => [key, pay(value[key])])),
    gradeCode: coded(value.gradeCode),
    levelCode: coded(value.levelCode),
    familyStatusCode: coded(value.familyStatusCode),
  })
}

const department = (item) => {
  check(isObject(item))
  return Object.freeze({ ...option(item), sections: options(item.sections) })
}
const director = (item) => {
  check(isObject(item) && typeof item.directorId === 'string' && DIRECTOR_ID.test(item.directorId))
  return Object.freeze({
    directorId: item.directorId,
    name: text(item.name, 200),
    area: text(item.area, 200),
  })
}
// The controlled-document strip of the transfer form.
const transferDocument = (value) => {
  check(isObject(value))
  return Object.freeze({
    title: text(value.title, 200),
    controlNumber: text(value.controlNumber, 40),
    version: text(value.version, 20),
    issueDate: date(value.issueDate),
    pages: text(value.pages, 40),
  })
}

// GET /hr/employee-services/lookups
export function readEmployeeServicesLookups(data) {
  check(isObject(data))
  return Object.freeze({
    positions: options(data.positions),
    grades: options(data.grades),
    levels: options(data.levels),
    familyStatuses: options(data.familyStatuses),
    departments: list(data.departments, department),
    jobTitles: options(data.jobTitles),
    directors: list(data.directors, director),
    bloodTypes: options(data.bloodTypes),
    companies: options(data.companies),
    transferDocument: transferDocument(data.transferDocument),
  })
}

// One employee from GET /hr/employee-services/employees, with the current record.
export function readServiceEmployee(item) {
  check(isObject(item))
  return Object.freeze({
    employeeId: id(item.employeeId),
    employeeNumber: text(item.employeeNumber, 40),
    name: text(item.name, 200),
    nationality: text(item.nationality, 100),
    departmentCode: code(item.departmentCode),
    departmentName: text(item.departmentName, 200),
    sectionCode: code(item.sectionCode),
    sectionName: text(item.sectionName, 200),
    startDate: date(item.startDate),
    jobTitleCode: code(item.jobTitleCode),
    bloodType: nullableCode(item.bloodType),
    current: readRecordValues(item.current, { nullable: false }),
  })
}

const approval = (allowedRoles) => (item) => {
  check(isObject(item))
  return Object.freeze({
    role: oneOf(item.role, allowedRoles),
    state: oneOf(item.state, APPROVAL_STATES),
  })
}

// One personnel record change request.
export function readRecordChange(data) {
  check(isObject(data))
  const approvals = list(data.approvals, approval(RECORD_CHANGE_ROUTE))
  check(approvals.length === RECORD_CHANGE_ROUTE.length)
  return Object.freeze({
    requestId: id(data.requestId),
    requestNumber: text(data.requestNumber, 40),
    status: oneOf(data.status, RECORD_CHANGE_STATUSES),
    requestDate: date(data.requestDate),
    requestedBy: person(data.requestedBy),
    employee: readServiceEmployee(data.employee),
    effectiveDate: nullableDate(data.effectiveDate),
    revised: readRecordValues(data.revised, { nullable: true }),
    remarks: text(data.remarks, 2000),
    views: text(data.views, 2000),
    attachments: list(data.attachments, attachment),
    approvals,
    updatedAt: instant(data.updatedAt),
  })
}

const yesNo = (value) => (value === null ? null : oneOf(value, YES_NO))
const destination = (value) => {
  check(isObject(value))
  return Object.freeze({
    jobTitleCode: nullableCode(value.jobTitleCode),
    departmentCode: nullableCode(value.departmentCode),
    sectionCode: nullableCode(value.sectionCode),
  })
}
const officeApproval = (item) => {
  check(isObject(item))
  return Object.freeze({
    role: oneOf(item.role, OFFICE_APPROVALS),
    state: oneOf(item.state, APPROVAL_STATES),
    date: nullableDate(item.date),
  })
}

// One transfer request.
export function readTransfer(data) {
  check(isObject(data))
  const approvals = list(data.approvals, approval(TRANSFER_ROUTE))
  const office = list(data.office, officeApproval)
  check(approvals.length === TRANSFER_ROUTE.length && office.length === OFFICE_APPROVALS.length)
  return Object.freeze({
    transferId: id(data.transferId),
    transferNumber: text(data.transferNumber, 40),
    status: oneOf(data.status, TRANSFER_STATUSES),
    requestDate: date(data.requestDate),
    requestedBy: person(data.requestedBy),
    companyCode: code(data.companyCode),
    employee: readServiceEmployee(data.employee),
    to: destination(data.to),
    effectiveDate: nullableDate(data.effectiveDate),
    bloodType: nullableCode(data.bloodType),
    directorId:
      data.directorId === null
        ? null
        : director({ directorId: data.directorId, name: '', area: '' }).directorId,
    salaryChange: yesNo(data.salaryChange),
    budgetedSalary: yesNo(data.budgetedSalary),
    approvals,
    office,
    updatedAt: instant(data.updatedAt),
  })
}

export function readTransferListItem(item) {
  check(isObject(item))
  return Object.freeze({
    transferId: id(item.transferId),
    transferNumber: text(item.transferNumber, 40),
    status: oneOf(item.status, TRANSFER_STATUSES),
    employeeName: text(item.employeeName, 200),
    employeeNumber: text(item.employeeNumber, 40),
    fromDepartmentName: text(item.fromDepartmentName, 200),
    toDepartmentName: item.toDepartmentName === null ? null : text(item.toDepartmentName, 200),
    toSectionName: item.toSectionName === null ? null : text(item.toSectionName, 200),
    effectiveDate: nullableDate(item.effectiveDate),
    salaryChange: yesNo(item.salaryChange),
    budgetedSalary: yesNo(item.budgetedSalary),
    requestDate: date(item.requestDate),
    updatedAt: instant(item.updatedAt),
  })
}

export function readRecordChangeListItem(item) {
  check(isObject(item))
  check(typeof item.totalChange === 'number' && Number.isFinite(item.totalChange))
  return Object.freeze({
    requestId: id(item.requestId),
    requestNumber: text(item.requestNumber, 40),
    status: oneOf(item.status, RECORD_CHANGE_STATUSES),
    employeeName: text(item.employeeName, 200),
    employeeNumber: text(item.employeeNumber, 40),
    effectiveDate: nullableDate(item.effectiveDate),
    changeTypes: list(item.changeTypes, (type) => oneOf(type, CHANGE_TYPES)),
    totalChange: item.totalChange,
    requestDate: date(item.requestDate),
    updatedAt: instant(item.updatedAt),
  })
}

// `result` is the client result: { data, pagination } (pagination already validated).
export function readPage(result, reader) {
  if (!Array.isArray(result?.data) || !result.pagination) invalid()
  return Object.freeze({
    items: Object.freeze(result.data.map(reader)),
    pagination: result.pagination,
  })
}

// ------------------------------------------------------------ performance appraisal

const band = (item) => {
  check(
    isObject(item) &&
      typeof item.min === 'number' &&
      Number.isFinite(item.min) &&
      item.min >= 0 &&
      item.min <= 5,
  )
  return Object.freeze({
    min: item.min,
    grade: oneOf(item.grade, GRADES),
    title: text(item.title, 100),
    range: text(item.range, 40),
    description: text(item.description, 400),
  })
}
const period = (item) => {
  check(isObject(item))
  const value = Object.freeze({
    code: code(item.code),
    label: text(item.label, 200),
    from: date(item.from),
    to: date(item.to),
  })
  check(value.from <= value.to)
  return value
}

// GET /hr/performance/lookups: the 20 criteria, the rating scale with its
// grade letters, the grade distribution (percent per grade, 100 in total)
// and the review periods.
export function readPerformanceLookups(data) {
  check(isObject(data) && isObject(data.distribution))
  const criteria = list(data.criteria, (item) => {
    check(isObject(item))
    return Object.freeze({ code: code(item.code), label: text(item.label, 200) })
  })
  check(
    criteria.length === CRITERIA_COUNT &&
      new Set(criteria.map((item) => item.code)).size === CRITERIA_COUNT,
  )
  const scale = list(data.scale, band)
  check(
    GRADES.every((grade) => scale.some((item) => item.grade === grade)) &&
      scale.some((item) => item.min === 0),
  )
  const distribution = Object.freeze(
    Object.fromEntries(
      GRADES.map((grade) => {
        const value = data.distribution[grade]
        check(typeof value === 'number' && value >= 0 && value <= 100)
        return [grade, value]
      }),
    ),
  )
  check(GRADES.reduce((sum, grade) => sum + distribution[grade], 0) === 100)
  const periods = list(data.periods, period)
  check(periods.length > 0)
  return Object.freeze({ criteria, scale, distribution, periods })
}

const teamMember = (item) => {
  check(isObject(item))
  return Object.freeze({
    employeeId: id(item.employeeId),
    employeeNumber: text(item.employeeNumber, 40),
    name: text(item.name, 200),
    jobTitle: text(item.jobTitle, 200),
    grade: text(item.grade, 40),
    companyName: text(item.companyName, 200),
    departmentName: text(item.departmentName, 200),
    joinedDate: date(item.joinedDate),
    positionDate: date(item.positionDate),
    savedGrade: item.savedGrade === null ? null : oneOf(item.savedGrade, GRADES),
  })
}

// GET /hr/performance/team?periodCode=: the signed-in appraiser and the team
// with the grades already given in that period.
export function readAppraisalTeam(data) {
  check(isObject(data))
  return Object.freeze({
    appraiser: person(data.appraiser),
    members: list(data.members, teamMember),
  })
}

const rating = (value) => {
  check(isObject(value))
  check(value.rating === null || RATINGS.includes(value.rating))
  return Object.freeze({
    rating: value.rating,
    explanation: text(value.explanation, EXPLANATION_MAX),
  })
}
const lines = (value, max) => {
  const items = list(value, (item) => text(item, 300))
  check(items.length <= max)
  return items
}

export function readAppraisal(data) {
  check(isObject(data) && isObject(data.ratings) && isObject(data.signatures))
  check(
    data.rating === null ||
      (typeof data.rating === 'number' && data.rating >= 1 && data.rating <= 5),
  )
  return Object.freeze({
    appraisalId: id(data.appraisalId),
    appraisalNumber: text(data.appraisalNumber, 40),
    status: oneOf(data.status, APPRAISAL_STATUSES),
    periodCode: code(data.periodCode),
    appraiser: person(data.appraiser),
    employee: teamMember(data.employee),
    ratings: Object.freeze(
      Object.fromEntries(
        Object.entries(data.ratings).map(([key, value]) => [code(key), rating(value)]),
      ),
    ),
    goals: lines(data.goals, 5),
    training: lines(data.training, 6),
    employeeRemarks: text(data.employeeRemarks, 2000),
    appraiserRemarks: text(data.appraiserRemarks, 2000),
    signatures: Object.freeze({
      employee: nullableDate(data.signatures.employee),
      appraiser: nullableDate(data.signatures.appraiser),
    }),
    rating: data.rating,
    grade: data.grade === null ? null : oneOf(data.grade, GRADES),
    updatedAt: instant(data.updatedAt),
  })
}

export function readAppraisalListItem(item) {
  check(isObject(item))
  check(
    item.rating === null ||
      (typeof item.rating === 'number' && item.rating >= 1 && item.rating <= 5),
  )
  return Object.freeze({
    appraisalId: id(item.appraisalId),
    appraisalNumber: text(item.appraisalNumber, 40),
    status: oneOf(item.status, APPRAISAL_STATUSES),
    employeeName: text(item.employeeName, 200),
    periodCode: code(item.periodCode),
    rating: item.rating,
    grade: item.grade === null ? null : oneOf(item.grade, GRADES),
    updatedAt: instant(item.updatedAt),
  })
}
