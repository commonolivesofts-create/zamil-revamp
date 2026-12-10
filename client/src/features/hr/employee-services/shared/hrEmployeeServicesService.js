// Services of the HR employee services screens. Personal Status Change uses
// its real backend routes; transfer and appraisal use the shared API client or
// the in-memory demo adapter selected by VITE_HR_EMPLOYEE_SERVICES_DEMO.
import { ApiError, apiClient, isOutcomeUnknown } from '../../../../services/api/apiClient.js'
import { postCounts } from '../../../../services/api/listCounts.js'
import { readAllPages } from '../../../../services/api/readAllPages.js'
import { createLazyClient } from '../../../../services/api/lazyClient.js'
import { hrEmployeeServicesConfig } from './hrEmployeeServicesConfig.js'
import {
  ID_PATTERN,
  readEmployeeServicesLookups,
  readPage,
  readRecordChange,
  readRecordChangeListItem,
  readServiceEmployee,
  readTransfer,
  readTransferListItem,
  readAppraisal,
  readAppraisalListItem,
  readAppraisalTeam,
  readPerformanceLookups,
} from './hrEmployeeServicesContract.js'
import { familyStatusCode } from '../personal-status-change/recordChangeModel.js'
import { employeePage } from './employeeList.js'

export const EMPLOYEE_SERVICES_BASE = '/hr/employee-services'
export const PERFORMANCE_BASE = '/hr/performance'
export const PERSONNEL_RECORD_CHANGES_BASE = '/hr/personnel-record-changes'
export const TRANSFER_REQUESTS_BASE = '/hr/transfer-requests'
export const PERFORMANCE_APPRAISALS_BASE = '/hr/performance-appraisals'
// List views load one page of this size and search, filter and sort it in the browser.
export const LIST_LIMIT = 100

export function segment(value) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw new ApiError('The selected record is invalid.', { code: 'INVALID_ID' })
  }
  return value
}

// A create (no id) is a POST; a change of an existing record is a PUT.
const write = (client, base, id, body) =>
  id ? client.put(`${base}/${segment(id)}`, body) : client.post(base, body)

// list, getById, save (create or change a draft) and submit of one record type.
function createRecordService({ client, base, readRecord, readListItem }) {
  return Object.freeze({
    list: async ({ signal } = {}) =>
      readPage(
        await client.get(base, { params: { page: 1, limit: LIST_LIMIT }, signal }),
        readListItem,
      ),
    getById: async (id, { signal } = {}) =>
      readRecord((await client.get(`${base}/${segment(id)}`, { signal })).data),
    save: async (id, body) => readRecord((await write(client, base, id, body)).data),
    submit: async (id) => readRecord((await client.post(`${base}/${segment(id)}/submit`, {})).data),
  })
}

const POSITION_CODE_PREFIX = 'POS_'
const positionCode = (name) => {
  let hash = 2166136261
  for (const char of String(name ?? '')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return `${POSITION_CODE_PREFIX}${(hash >>> 0).toString(36).toUpperCase()}`
}
const textValue = (value) => (value == null ? '' : String(value))
const amountValue = (value) => {
  if (value == null) return ''
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount < 0)
    throw new ApiError('The server returned an invalid employee amount.', {
      code: 'INVALID_RESPONSE',
    })
  return amount
}
// Grade and level are free text (NEW_GRADE / NEW_LEVEL); family status is read as S or M.
const toFrontRecordValues = (source = {}) => ({
  positionCode: source.position ? positionCode(source.position) : '',
  positionName: textValue(source.position),
  basic: amountValue(source.basicSal),
  house: amountValue(source.houseAll),
  transport: amountValue(source.transAll),
  other: amountValue(source.otherAll),
  communication: amountValue(source.communAll),
  car: amountValue(source.carAll),
  gradeCode: textValue(source.grade),
  levelCode: textValue(source.level),
  familyStatusCode: familyStatusCode(source.maritalStatus),
})
// Legacy signature block: HR_ADMIN / PRESIDENT hold APPROVED or REJECTED, *_SIGN the date.
const signatureState = (value) => {
  const state = String(value ?? '').toUpperCase()
  return state === 'APPROVED' || state === 'REJECTED' ? state : 'DRAFT'
}
const fromApiStatus = (value) => String(value ?? '').toUpperCase()

function personalStatusEmployee(source) {
  if (
    !source ||
    typeof source !== 'object' ||
    !/^\d{1,19}$/.test(String(source.empNo ?? '')) ||
    !source.old
  ) {
    throw new ApiError('The server returned an unexpected personal status employee.', {
      code: 'INVALID_RESPONSE',
    })
  }
  const number = String(source.empNo)
  return Object.freeze({
    employeeId: number,
    employeeNumber: number,
    name: textValue(source.empName) || number,
    nationality: textValue(source.nationality),
    departmentCode: '',
    departmentName: textValue(source.department),
    sectionCode: '',
    sectionName: textValue(source.section),
    startDate: textValue(source.startDate),
    jobTitleCode: '',
    bloodType: null,
    current: Object.freeze(toFrontRecordValues(source.old)),
  })
}

// A row of the Emp# lookup: the number the request saves plus the name and section the picker
// shows. A row without a usable number is skipped, so one bad master row cannot empty the list.
function personalStatusLookupEmployee(source) {
  const number = String(source?.empNo ?? '').trim()
  if (!/^\d{1,19}$/.test(number)) return null
  const section = textValue(source?.section)
  return Object.freeze({
    employeeId: number,
    employeeNumber: number,
    name: textValue(source?.name) || number,
    position: textValue(source?.position),
    section,
    departmentName: section,
  })
}

function personalStatusRecord(source) {
  if (
    !source ||
    typeof source !== 'object' ||
    !/^\d{1,19}$/.test(String(source.headerId ?? '')) ||
    !/^\d{1,19}$/.test(String(source.empNo ?? ''))
  ) {
    throw new ApiError('The server returned an unexpected personal status record.', {
      code: 'INVALID_RESPONSE',
    })
  }
  const employee = personalStatusEmployee({
    empNo: source.empNo,
    empName: source.empName,
    nationality: source.nationality,
    department: source.department,
    section: source.section,
    startDate: source.startDate,
    old: source.old,
  })
  const signature = source.signatures ?? {}
  const approvals = [
    {
      role: 'NOTED_BY',
      state: signatureState(signature.hrAdmin),
      date: signature.hrAdminSign ?? null,
    },
    {
      role: 'APPROVED_BY',
      state: signatureState(signature.president),
      date: signature.presidentSign ?? null,
    },
  ]
  const updatedAt = source.updatedAt ?? source.createdAt ?? `${source.formDate}T00:00:00.000Z`
  return Object.freeze({
    requestId: String(source.headerId),
    requestNumber: textValue(source.refNo),
    status: fromApiStatus(source.status),
    requestDate: textValue(source.formDate),
    arbDate: textValue(source.arbDate),
    requestedBy: Object.freeze({ name: '', employeeNumber: '' }),
    employee,
    currentFamilyStatus: familyStatusCode(source.old?.maritalStatus),
    effectiveDate: textValue(source.effectiveDate) || null,
    revised: Object.freeze(toFrontRecordValues(source.new)),
    remarks: textValue(source.remarks),
    views: textValue(source.views),
    attachments: Object.freeze([]),
    approvals: Object.freeze(approvals.map((item) => Object.freeze(item))),
    updatedAt,
  })
}

function personalStatusListItem(source) {
  if (
    !source ||
    typeof source !== 'object' ||
    !/^\d{1,19}$/.test(String(source.headerId ?? '')) ||
    !/^\d{1,19}$/.test(String(source.empNo ?? ''))
  ) {
    throw new ApiError('The server returned an unexpected personal status report row.', {
      code: 'INVALID_RESPONSE',
    })
  }
  const oldTotal = source.oldTotal == null ? null : Number(source.oldTotal)
  const newTotal = source.newTotal == null ? null : Number(source.newTotal)
  if (
    (oldTotal !== null && !Number.isFinite(oldTotal)) ||
    (newTotal !== null && !Number.isFinite(newTotal))
  ) {
    throw new ApiError('The server returned an unexpected personal status report row.', {
      code: 'INVALID_RESPONSE',
    })
  }
  return Object.freeze({
    requestId: String(source.headerId),
    requestNumber: textValue(source.refNo),
    status: fromApiStatus(source.status),
    employeeName: textValue(source.empName),
    employeeNumber: String(source.empNo),
    effectiveDate: source.effectiveDate ?? null,
    changeTypes: Object.freeze([]),
    position: textValue(source.position),
    // Legacy report columns.
    section: textValue(source.section),
    department: textValue(source.department),
    oldTotal,
    newTotal,
    remarks: textValue(source.remarks),
    requestor: textValue(source.requestor),
    pendingAt: textValue(source.pendingAt),
    totalChange:
      oldTotal === null || newTotal === null ? null : Math.round((newTotal - oldTotal) * 100) / 100,
    requestDate: textValue(source.formDate),
  })
}

const transferCode = (prefix, value) => {
  let hash = 2166136261
  for (const char of String(value ?? '')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return `${prefix}_${(hash >>> 0).toString(36).toUpperCase()}`
}
const transferStatus = (value) =>
  ({ DRAFT: 'DRAFT', INPROCESS: 'INPROCESS', APPROVED: 'APPROVED', REJECTED: 'REJECTED' })[
    String(value ?? '')
      .replace(/\s+/g, '')
      .toUpperCase()
  ] ?? 'DRAFT'
const approvalStatus = (value) =>
  ({ APPROVED: 'APPROVED', INPROCESS: 'PENDING', REJECTED: 'REJECTED' })[
    String(value ?? '')
      .replace(/\s+/g, '')
      .toUpperCase()
  ] ?? 'DRAFT'

function createTransferRequestService({ client }) {
  let lookups = null
  let employeeNames = null
  let requestor = null
  const codeFor = (prefix, name) => transferCode(prefix, name)
  const findName = (items, code) => items.find((item) => item.code === code)?.name ?? ''
  const mappedJobCode = (item) =>
    codeFor('JOB', [item.jobId, item.departmentId, item.sectionId].join('|'))
  const sameOrg = (left, right) => {
    const normalize = (value) =>
      String(value ?? '')
        .toLocaleLowerCase()
        .replace(/\b(department|section)\b/g, '')
        .replace(/[^a-z0-9]/g, '')
    return normalize(left) === normalize(right)
  }
  const employeeFromApi = (data, name = data.empName) => {
    // Use the current employee-master assignment when it is available. Saved legacy rows
    // still provide their stored department/section names and are resolved against that map.
    const deptName = textValue(data.deptName).trim()
    const savedDept = textValue(data.department ?? data.dept).trim()
    const sectionName =
      textValue(data.section).trim() ||
      textValue(data.sectionName).trim() ||
      deptName ||
      (savedDept ? `${savedDept} Section` : '')
    const departmentName = savedDept || deptName.replace(/\s*Section\s*$/i, '').trim()
    const jobTitle = textValue(data.jobTitle).trim()
    const departments = lookups?.departments ?? []
    const department = departments.find(
      (item) =>
        sameOrg(item.name, departmentName) &&
        (!data.departmentId || item.departmentId === String(data.departmentId)),
    )
    const section = department?.sections.find((item) => sameOrg(item.name, sectionName))
    const mappedJob = lookups?.jobTitles.find(
      (item) =>
        sameOrg(item.name, jobTitle) &&
        sameOrg(item.departmentName, departmentName) &&
        sameOrg(item.sectionName, sectionName) &&
        (!data.jobId || item.jobId === String(data.jobId)),
    )
    return Object.freeze({
      employeeId: textValue(data.personId ?? data.empNo),
      employeeNumber: textValue(data.empNo),
      name: textValue(name) || textValue(data.empNo),
      nationality: '',
      departmentCode: department?.code ?? '',
      departmentName: department?.name ?? departmentName,
      sectionCode: section?.code ?? '',
      sectionName,
      startDate: textValue(data.dateOfJoining),
      jobTitleCode: mappedJob?.code ?? '',
      bloodType: null,
      current: Object.freeze({
        positionCode: jobTitle ? codeFor('JOB', jobTitle) : '',
        basic: 0,
        house: 0,
        transport: 0,
        other: 0,
        communication: 0,
        car: 0,
        gradeCode: '',
        levelCode: '',
        familyStatusCode: '',
      }),
    })
  }
  const apiEmployee = async (employee, { signal } = {}) => {
    const { data } = await client.get(
      `${TRANSFER_REQUESTS_BASE}/lookups/employees/${encodeURIComponent(employee)}`,
      { signal },
    )
    return employeeFromApi(data, data.empName || employee)
  }
  // Overlapping callers (opening a saved transfer asks from both the loader's lookups and the
  // record) share one set of lookup requests. It is not tied to one caller's signal, so one
  // page leaving cannot abort it for another; a failure is asked again next time.
  let lookupsRequest = null
  const ensureLookups = () => {
    if (lookups) return Promise.resolve(lookups)
    lookupsRequest ??= loadLookups().finally(() => {
      lookupsRequest = null
    })
    return lookupsRequest
  }
  const loadLookups = async () => {
    const [jobs, departments, directors, bloodTypes, requestors] = await Promise.all([
      client.get(`${TRANSFER_REQUESTS_BASE}/lookups/jobs`),
      client.get(`${TRANSFER_REQUESTS_BASE}/lookups/departments`),
      client.get(`${TRANSFER_REQUESTS_BASE}/lookups/directors`),
      client.get(`${TRANSFER_REQUESTS_BASE}/lookups/blood-types`),
      client.get(`${TRANSFER_REQUESTS_BASE}/lookups/requestor`),
    ])
    const departmentOptions = (departments.data ?? []).map((item) => {
      const name = String(item.name ?? '')
      const sections = (item.sections ?? []).map((section) =>
        Object.freeze({
          code: codeFor('SECTION', section.sectionId ?? section.name),
          name: String(section.name ?? ''),
        }),
      )
      return Object.freeze({
        code: codeFor('DEPT', item.departmentId ?? name),
        departmentId: String(item.departmentId ?? ''),
        name,
        sections: Object.freeze(sections),
      })
    })
    // Blood types are a fixed set; accept whatever shape the lookup returns and fall back
    // to the standard eight when it is empty, so the dropdown always lists them all.
    const STANDARD_BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
    const bloodTypeOptions = (bloodTypes.data ?? [])
      .map((item) => {
        const code =
          typeof item === 'string' ? item : (item.code ?? item.CODE ?? item.name ?? item.NAME)
        return code == null || String(code).trim() === ''
          ? null
          : Object.freeze({ code: String(code), name: String(code) })
      })
      .filter(Boolean)
    if (!bloodTypeOptions.length)
      bloodTypeOptions.push(
        ...STANDARD_BLOOD_TYPES.map((code) => Object.freeze({ code, name: code })),
      )
    lookups = Object.freeze({
      positions: Object.freeze([]),
      grades: Object.freeze([]),
      levels: Object.freeze([]),
      familyStatuses: Object.freeze([]),
      departments: Object.freeze(departmentOptions),
      jobTitles: Object.freeze(
        (jobs.data ?? []).map((item) => {
          const departmentCode = codeFor('DEPT', item.departmentId)
          const sectionCode = codeFor('SECTION', item.sectionId)
          return Object.freeze({
            code: mappedJobCode(item),
            jobId: String(item.jobId),
            name: item.name,
            departmentId: String(item.departmentId),
            departmentName: item.departmentName,
            departmentCode,
            sectionId: String(item.sectionId),
            sectionName: item.sectionName,
            sectionCode,
          })
        }),
      ),
      directors: Object.freeze(
        (directors.data ?? []).map((item) =>
          Object.freeze({ directorId: String(item.empNo), name: item.name, area: '' }),
        ),
      ),
      bloodTypes: Object.freeze(bloodTypeOptions),
      companies: Object.freeze(
        ['Zamil Plastic Non-Food', 'Zamil Plastic Food'].map((name) =>
          Object.freeze({ code: codeFor('PLANT', name), name }),
        ),
      ),
      transferDocument: Object.freeze({
        title: 'Transfer Request Form',
        controlNumber: 'ZPI.TCN.FM.01',
        version: '',
        issueDate: '',
        pages: '',
      }),
    })
    requestor = (requestors.data ?? [])[0] ?? null
    return lookups
  }
  const getLookups = async ({ signal } = {}) => ensureLookups(signal)
  // Employee numbers and names, loaded with the form; the picker narrows locally and the
  // selected employee's snapshot is fetched by the unique employee number.
  const loadNames = () => {
    if (!employeeNames) {
      employeeNames = client
        // This list is shared between form loads and picker searches. A page's
        // abort signal must not cancel the cached promise for its next caller.
        .get(`${TRANSFER_REQUESTS_BASE}/lookups/employees`)
        .then(({ data }) =>
          Object.freeze(
            (data ?? [])
              .map((item) => ({
                employeeId: String(item.empNo ?? item.employeeNumber ?? item.name ?? ''),
                employeeNumber: String(item.empNo ?? item.employeeNumber ?? ''),
                name: String(item.name ?? ''),
                position: '',
                section: '',
                jobTitleCode: '',
                bloodType: null,
              }))
              .filter((item) => item.employeeId && item.name),
          ),
        )
        .catch((error) => {
          employeeNames = null
          throw error
        })
    }
    return employeeNames
  }
  const searchEmployees = async (search = '', { signal } = {}) => {
    const term = String(search).trim().toLocaleLowerCase()
    const employees = await loadNames({ signal })
    const matches = term
      ? employees.filter(
          (item) =>
            item.name.toLocaleLowerCase().includes(term) ||
            item.employeeNumber.toLocaleLowerCase().includes(term),
        )
      : employees
    return employeePage(matches)
  }
  const makeRecord = async (data, { signal } = {}) => {
    await ensureLookups(signal)
    const current = data.current ?? {}
    const transfer = data.transfer ?? {}
    const employee = employeeFromApi({ ...current, empName: current.empName })
    const byStatus = (value) => approvalStatus(value)
    const approvals = [
      ['NEW_DEPARTMENT_HEAD', data.approvals?.transferDeptHead],
      ['OLD_DEPARTMENT_HEAD', data.approvals?.adminSignature],
      ['NEW_DIRECTOR', data.approvals?.president],
      ['HR_ADMIN_MANAGER', data.approvals?.hrManager],
      ['GENERAL_MANAGER', data.approvals?.generalManager],
    ].map(([role, value]) => Object.freeze({ role, state: byStatus(value) }))
    const office = [
      ['HR_SUPERVISOR', data.itHr?.hrSignature, data.itHr?.hrDate],
      ['IT', data.itHr?.itSignature, data.itHr?.itDate],
      ['ADMIN_MANAGER', data.itHr?.adminSignature, data.itHr?.adminDate],
    ].map(([role, signature, date]) =>
      Object.freeze({ role, state: signature ? 'APPROVED' : 'WAITING', date: date || null }),
    )
    const date = textValue(data.mgrDate)
    return Object.freeze({
      transferId: String(data.headerId),
      transferNumber: String(data.headerId),
      status: transferStatus(data.status),
      requestDate: date,
      requestedBy: Object.freeze({
        name: textValue(data.requestedBy) || textValue(requestor?.fullName),
        employeeNumber: textValue(requestor?.empNo),
      }),
      companyCode: codeFor('PLANT', data.plant),
      employee,
      to: Object.freeze({
        jobTitleCode:
          lookups.jobTitles.find(
            (item) =>
              sameOrg(item.name, transfer.jobTitle) &&
              sameOrg(item.departmentName, transfer.dept) &&
              sameOrg(item.sectionName, transfer.section),
          )?.code ?? null,
        departmentCode:
          lookups.departments.find((item) => sameOrg(item.name, transfer.dept))?.code ?? null,
        sectionCode:
          lookups.departments
            .find((item) => sameOrg(item.name, transfer.dept))
            ?.sections.find((item) => sameOrg(item.name, transfer.section))?.code ?? null,
      }),
      effectiveDate: transfer.effectiveDate || null,
      bloodType: transfer.bloodType || null,
      directorId: transfer.superiorNo == null ? null : String(transfer.superiorNo),
      salaryChange: transfer.changeSalary?.toUpperCase() ?? null,
      budgetedSalary: transfer.budgetedSalary?.toUpperCase() ?? null,
      approvals: Object.freeze(approvals),
      office: Object.freeze(office),
    })
  }
  const bodyForApi = (body, employee) => {
    const selectedDirector = lookups.directors.find((item) => item.directorId === body.directorId)
    return {
      plant: findName(lookups.companies, body.companyCode),
      current: {
        empNo: employee.employeeNumber,
        empName: employee.name,
        dateOfJoining: employee.startDate,
        jobTitle: findName(lookups.jobTitles, employee.jobTitleCode),
        dept: employee.departmentName,
        section: employee.sectionName,
      },
      transfer: {
        jobTitle: findName(lookups.jobTitles, body.to.jobTitleCode),
        dept: findName(lookups.departments, body.to.departmentCode),
        // The section picker stores a stable code for the server's exact organization name.
        section:
          findName(
            lookups.departments.find((item) => item.code === body.to.departmentCode)?.sections ??
              [],
            body.to.sectionCode,
          ) ||
          body.to.sectionCode ||
          '',
        effectiveDate: body.effectiveDate,
        bloodType: body.bloodType,
        superiorNo: selectedDirector?.directorId,
        changeSalary: body.salaryChange === 'YES' ? 'Yes' : body.salaryChange === 'NO' ? 'No' : '',
        budgetedSalary:
          body.budgetedSalary === 'YES' ? 'Yes' : body.budgetedSalary === 'NO' ? 'No' : '',
      },
    }
  }
  return Object.freeze({
    getLookups,
    preloadEmployees: (options) => loadNames(options),
    searchEmployees,
    // The auto-filled snapshot behind a name (also the transfer's "current" record).
    async employee(employee, { signal } = {}) {
      await ensureLookups(signal)
      return apiEmployee(employee, { signal })
    },
    // The report rows need none of the form lookups, so it does not wait for them.
    async list({ signal } = {}) {
      let total = 0
      const rows = await readAllPages(
        async (page) => {
          const { data } = await client.get(TRANSFER_REQUESTS_BASE, {
            params: { page, pageSize: 100, sort: 'headerId', order: 'desc' },
            signal,
          })
          if (
            !data ||
            !Array.isArray(data.rows) ||
            !Number.isInteger(data.meta?.total) ||
            !Number.isInteger(data.meta?.pageSize)
          ) {
            throw new ApiError('The server returned an unexpected transfer report.', {
              code: 'INVALID_RESPONSE',
            })
          }
          if (page === 1) total = data.meta.total
          return data
        },
        {
          pageCountOf: (data) =>
            data.meta.pageSize > 0 ? Math.ceil(data.meta.total / data.meta.pageSize) : null,
          hasMoreAfter: () => false,
          itemsOf: (data) => data.rows,
        },
      )
      const items = rows.map((item) => ({
        transferId: String(item.headerId),
        transferNumber: String(item.headerId),
        status: transferStatus(item.status),
        employeeName: textValue(item.empName),
        employeeNumber: String(item.empNo ?? ''),
        fromDepartmentName: textValue(item.currentDept),
        toDepartmentName: item.transferDept ?? null,
        toSectionName: null,
        effectiveDate: item.effectiveDate ?? null,
        salaryChange: null,
        budgetedSalary: null,
        requestDate: item.mgrDate,
      }))
      return Object.freeze({
        items: Object.freeze(items),
        pagination: Object.freeze({
          page: 1,
          limit: items.length,
          total,
          totalPages: Math.ceil(total / 100),
          hasNextPage: false,
          hasPreviousPage: false,
        }),
      })
    },
    async getById(id, { signal } = {}) {
      const { data } = await client.get(`${TRANSFER_REQUESTS_BASE}/${segment(id)}`, { signal })
      return makeRecord(data, { signal })
    },
    async save(id, body, employee = body.employee) {
      await ensureLookups()
      const payload = bodyForApi(body, employee)
      const result = id
        ? await client.put(`${TRANSFER_REQUESTS_BASE}/${segment(id)}`, payload)
        : await client.post(TRANSFER_REQUESTS_BASE, payload)
      const recordId = result.data.headerId ?? id
      const { data } = await client.get(`${TRANSFER_REQUESTS_BASE}/${segment(recordId)}`)
      return makeRecord(data)
    },
    async delete(id) {
      await client.delete(`${TRANSFER_REQUESTS_BASE}/${segment(id)}`)
    },
  })
}

// The personal-status API has its own routes and DTOs. Translate those into
// the existing form model so the current UI can stay unchanged.
function createPersonalStatusRecordService({ client }) {
  let positions = Object.freeze([])
  // The legacy Emp# datalist: every employee number from XX_DIGI_EMP_MASTER, loaded once.
  let employeeLookup = null
  const positionName = (code) => positions.find((item) => item.code === code)?.name ?? ''
  const valuesForApi = (values = {}, current = {}) => {
    const result = {}
    const position =
      positionName(values.positionCode) ||
      values.positionName ||
      (values.positionCode && values.positionCode === current.positionCode
        ? current.positionName
        : '')
    if (position) result.position = position
    const fields = {
      basic: 'basicSal',
      house: 'houseAll',
      transport: 'transAll',
      other: 'otherAll',
      communication: 'communAll',
      car: 'carAll',
    }
    for (const [key, field] of Object.entries(fields)) {
      if (values[key] !== '' && values[key] != null) result[field] = Number(values[key])
    }
    const amounts = Object.keys(fields).map((key) =>
      values[key] === '' || values[key] == null ? null : Number(values[key]),
    )
    if (amounts.every((value) => value !== null && Number.isFinite(value)))
      result.total = Math.round(amounts.reduce((sum, value) => sum + value, 0) * 100) / 100
    if (values.familyStatusCode) result.maritalStatus = values.familyStatusCode
    result.grade = values.gradeCode || null
    result.level = values.levelCode || null
    return result
  }
  // Only the requester's answers: the server computes the employee snapshot, the form date, the
  // Hijri date, the reference number and the totals.
  const payloadForApi = (body, employee) => ({
    empNo: employee?.employeeNumber ?? body.employeeId,
    effectiveDate: body.effectiveDate,
    old: { maritalStatus: body.currentFamilyStatus || null },
    new: valuesForApi(body.revised, employee?.current),
    remarks: body.remarks ?? '',
    views: body.views ?? '',
  })
  const record = (response) => personalStatusRecord(response)
  // The positions and the whole employee master list are loaded once and reused by every later
  // open of the form (as the other forms' employee lists are). The shared request is not tied to
  // one page's signal; a failed load is forgotten so the next open retries.
  let lookupRequest = null
  const loadLookupRows = () => {
    lookupRequest ??= Promise.all([
      client.get(`${PERSONNEL_RECORD_CHANGES_BASE}/lookups/positions`),
      client.get(`${PERSONNEL_RECORD_CHANGES_BASE}/lookups/employees`),
    ]).catch((error) => {
      lookupRequest = null
      throw error
    })
    return lookupRequest
  }
  return Object.freeze({
    async getLookups() {
      const [positionResult, employeeResult] = await loadLookupRows()
      if (!Array.isArray(positionResult.data) || !Array.isArray(employeeResult.data)) {
        lookupRequest = null
        throw new ApiError('The server returned unexpected personal status form options.', {
          code: 'INVALID_RESPONSE',
        })
      }
      positions = Object.freeze(
        positionResult.data
          .filter((item) => typeof item?.name === 'string' && item.name.trim())
          .map((item) =>
            Object.freeze({
              code: positionCode(item.name),
              name: item.name,
              departmentName: String(item.departmentName ?? ''),
              sectionName: String(item.sectionName ?? ''),
            }),
          ),
      )
      // Every employee number in XX_DIGI_EMP_MASTER, as the legacy Emp# datalist had: loaded with
      // the form so opening Emp# lists them at once and typing narrows them without a request.
      employeeLookup = Object.freeze(
        employeeResult.data.map(personalStatusLookupEmployee).filter(Boolean),
      )
      return Object.freeze({
        positions,
        employees: employeeLookup,
        grades: Object.freeze([]),
        levels: Object.freeze([]),
        familyStatuses: Object.freeze([
          { code: 'S', name: 'Single' },
          { code: 'M', name: 'Married' },
        ]),
        departments: Object.freeze([]),
        jobTitles: Object.freeze([]),
        directors: Object.freeze([]),
        bloodTypes: Object.freeze([]),
        companies: Object.freeze([]),
        transferDocument: null,
      })
    },
    // The legacy Emp# datalist narrowed the loaded list as the user typed; the same list is
    // filtered here by employee number or name, so no request is made per keystroke.
    async searchEmployees(search = '', { signal } = {}) {
      const term = String(search).trim().toLowerCase()
      let rows = employeeLookup
      if (!rows) {
        const { data } = await client.get(`${PERSONNEL_RECORD_CHANGES_BASE}/lookups/employees`, {
          signal,
        })
        if (!Array.isArray(data)) {
          throw new ApiError('The server returned unexpected employee options.', {
            code: 'INVALID_RESPONSE',
          })
        }
        rows = Object.freeze(data.map(personalStatusLookupEmployee).filter(Boolean))
      }
      const items = Object.freeze(
        term
          ? rows.filter(
              (row) => row.employeeNumber.includes(term) || row.name.toLowerCase().includes(term),
            )
          : rows,
      )
      return Object.freeze({
        items,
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
    // The two-branch auto-fill (master row, or the latest approved request) for one employee.
    async employee(empNo, { signal } = {}) {
      const { data } = await client.get(
        `${PERSONNEL_RECORD_CHANGES_BASE}/lookups/employees/${segment(empNo)}`,
        { signal },
      )
      return personalStatusEmployee(data)
    },
    async list({ signal } = {}) {
      const fetchPage = async (page) => {
        const result = await client.get(PERSONNEL_RECORD_CHANGES_BASE, {
          params: { page, pageSize: 100, sort: 'headerId', order: 'desc' },
          signal,
        })
        const data = result.data
        if (
          !data ||
          !Array.isArray(data.rows) ||
          !data.meta ||
          !Number.isInteger(data.meta.total) ||
          data.meta.total < 0 ||
          !Number.isInteger(data.meta.pageSize) ||
          data.meta.pageSize < 1
        ) {
          throw new ApiError('The server returned an unexpected personal status report.', {
            code: 'INVALID_RESPONSE',
          })
        }
        return data
      }
      let first = null
      const rows = await readAllPages(
        async (page) => {
          const data = await fetchPage(page)
          if (page === 1) first = data
          return data
        },
        {
          pageCountOf: (data) => Math.ceil(data.meta.total / data.meta.pageSize),
          itemsOf: (data) => data.rows,
        },
      )
      const pageCount = Math.ceil(first.meta.total / first.meta.pageSize)
      return Object.freeze({
        items: Object.freeze(rows.map(personalStatusListItem)),
        pagination: Object.freeze({
          page: 1,
          limit: rows.length,
          total: first.meta.total,
          totalPages: pageCount,
          hasNextPage: false,
          hasPreviousPage: false,
        }),
      })
    },
    async getById(id, { signal } = {}) {
      const { data } = await client.get(`${PERSONNEL_RECORD_CHANGES_BASE}/${segment(id)}`, {
        signal,
      })
      return record(data)
    },
    async save(id, body, employee) {
      const payload = payloadForApi(body, employee)
      const response = id
        ? await client.put(`${PERSONNEL_RECORD_CHANGES_BASE}/${segment(id)}`, payload)
        : await client.post(PERSONNEL_RECORD_CHANGES_BASE, payload)
      return record(response.data)
    },
    async delete(id) {
      await client.delete(`${PERSONNEL_RECORD_CHANGES_BASE}/${segment(id)}`)
    },
  })
}

const APPRAISAL_CRITERIA = Object.freeze([
  'Quality / Accuracy of Work',
  'Quanitity of Work',
  'Dependability',
  'Attendance / Punctuality',
  'Professional Communication Skills with co-workers/Supervisors',
  'Customer-focused Communication Skills',
  'Ability to work as a member of a team; teamwork',
  'Demonstrates Positive Attitude',
  'Ability to work independently',
  'Open to feedback',
  'Willingness to take on additional responsibilities',
  'Complies with company policies and procedures',
  'Exhibits effective problem solving skills',
  'Eagerness to learn new-job related skills',
  'Ask questions and seek guidance as needed',
  'Makes progress towards professional development goals',
  'Demonstrates Zamil Group Core Values',
  'Initiative',
  'Developing Others',
  'Health Safety & Environment (HSE)',
])
// Every appraisal belongs to the company (the legacy form hard-coded it too).
const APPRAISAL_COMPANY_NAME = 'Zamil Plastic'
const APPRAISAL_GRADES = Object.freeze([
  {
    grade: 'A',
    min: 4.25,
    title: 'Consistently Exceeds',
    description: 'Consistently exceeds expectations.',
  },
  {
    grade: 'B',
    min: 3.5,
    title: 'Meets and Exceeds',
    description: 'Meets and exceeds expectations.',
  },
  {
    grade: 'C',
    min: 2.5,
    title: 'Successfully Meets',
    description: 'Successfully meets expectations.',
  },
  { grade: 'D', min: 1.6, title: 'Meets Some', description: 'Meets some expectations.' },
  { grade: 'E', min: 0, title: 'Below Expectations', description: 'Below expectations.' },
])

function createPerformanceAppraisalService({ client }) {
  const criteria = Object.freeze(
    APPRAISAL_CRITERIA.map((label, index) =>
      Object.freeze({ code: `C${String(index + 1).padStart(2, '0')}`, label }),
    ),
  )
  const yearOf = (value) => Number(value ?? new Date().getFullYear())
  const emptyPage = (total = 0) =>
    Object.freeze({
      page: 1,
      limit: 100,
      total,
      totalPages: Math.ceil(total / 100),
      hasNextPage: false,
      hasPreviousPage: false,
    })
  const periods = () =>
    Object.freeze(
      Array.from({ length: 6 }, (_, index) => {
        const year = new Date().getFullYear() - index
        return Object.freeze({
          code: String(year),
          label: String(year),
          from: `${year}-01-01`,
          to: `${year}-12-31`,
        })
      }),
    )
  const employee = (data) =>
    Object.freeze({
      employeeId: String(data.number),
      employeeNumber: String(data.number),
      personId: String(data.personId),
      name: data.name,
      jobTitle: data.jobTitle ?? '',
      grade: '',
      companyName: APPRAISAL_COMPANY_NAME,
      departmentName: data.department ?? '',
      joinedDate: data.hireDate ?? '',
      positionDate: '',
      yearsInCompany: data.yearsInCompany ?? null,
      yearsInPosition: data.yearsInPosition ?? null,
    })
  const readRecord = (data) => {
    const year = Number(data.period?.year)
    const ratingLines = Array.isArray(data.criteria) ? data.criteria : []
    const ratings = Object.fromEntries(
      criteria.map((item, index) => {
        // The legacy appraisal form (prfedit.php) pairs rating rows with criteria
        // BY POSITION, not by RATING_ID. Old records keep Oracle-generated ids,
        // so matching on `id` loses every rating; new records write ids 1..20.
        // Keep the id match as a fallback for those, then the competency name.
        const line =
          ratingLines[index] ??
          ratingLines.find((entry) => Number(entry.id) === Number(item.code.slice(1))) ??
          ratingLines.find(
            (entry) =>
              String(entry.name ?? '')
                .trim()
                .toLowerCase() ===
              String(item.label ?? '')
                .trim()
                .toLowerCase(),
          )
        return [
          item.code,
          {
            rating: line?.rating == null ? null : Number(line.rating),
            explanation: line?.justification ?? '',
          },
        ]
      }),
    )
    return Object.freeze({
      appraisalId: String(data.headerId),
      appraisalNumber: String(data.headerId),
      status:
        String(data.status).toUpperCase() === 'INPROCESS'
          ? 'INPROCESS'
          : String(data.status).toUpperCase(),
      periodCode: String(year),
      appraiser: Object.freeze({ name: data.appraiser?.evaluatedBy ?? '', employeeNumber: '' }),
      employee: Object.freeze({
        ...employee({
          ...data.employee,
          ...data.appraiser,
          number: data.employee?.number,
          name: data.employee?.name,
        }),
        grade: data.result?.grade ?? '',
      }),
      ratings: Object.freeze(ratings),
      goals: Object.freeze((data.development ?? []).map((item) => item.need)),
      training: Object.freeze((data.training ?? []).map((item) => item.objective)),
      employeeRemarks: data.remarks?.employee === '-' ? '' : (data.remarks?.employee ?? ''),
      appraiserRemarks: data.remarks?.appraiser === '-' ? '' : (data.remarks?.appraiser ?? ''),
      signatures: Object.freeze({ employee: null, appraiser: null }),
      rating: data.result?.rating == null ? null : Number(data.result.rating),
      grade: data.result?.grade ?? null,
      updatedAt: data.creationDate
        ? `${data.creationDate}T00:00:00.000Z`
        : new Date().toISOString(),
    })
  }
  const bodyForApi = (body, employeeItem) => ({
    year: yearOf(body.periodCode),
    employee: {
      name: employeeItem.name,
      number: employeeItem.employeeNumber,
      personId: employeeItem.personId,
    },
    criteria: criteria.map((item, index) => ({
      id: index + 1,
      rating: body.ratings[item.code]?.rating,
      justification: body.ratings[item.code]?.explanation ?? '',
    })),
    development: body.goals,
    training: body.training,
    remarks: { employee: body.employeeRemarks, appraiser: body.appraiserRemarks },
    formLanguage: 'English',
  })
  const createdRecord = (id, body, employeeItem, appraiserItem) => {
    const ratings = Object.fromEntries(
      criteria.map((item) => [
        item.code,
        {
          rating: body.ratings[item.code]?.rating ?? null,
          explanation: body.ratings[item.code]?.explanation ?? '',
        },
      ]),
    )
    const values = Object.values(ratings)
      .map((item) => item.rating)
      .filter(Number.isFinite)
    const rating =
      values.length === criteria.length
        ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100
        : null
    const grade =
      rating === null
        ? null
        : rating > 4.24
          ? 'A'
          : rating > 3.49
            ? 'B'
            : rating > 2.49
              ? 'C'
              : rating > 1.59
                ? 'D'
                : 'E'
    return Object.freeze({
      appraisalId: String(id),
      appraisalNumber: String(id),
      // Saved as a draft; Workflow Manager V2's "Submit for approval" moves it into process.
      status: 'DRAFT',
      periodCode: String(body.periodCode),
      appraiser: Object.freeze({
        name: appraiserItem?.name ?? '',
        employeeNumber: String(appraiserItem?.employeeNumber ?? ''),
      }),
      employee: Object.freeze({ ...employeeItem, grade: grade ?? employeeItem.grade ?? '' }),
      ratings: Object.freeze(ratings),
      goals: Object.freeze([...body.goals]),
      training: Object.freeze([...body.training]),
      employeeRemarks: body.employeeRemarks ?? '',
      appraiserRemarks: body.appraiserRemarks ?? '',
      signatures: Object.freeze({ employee: null, appraiser: null }),
      rating,
      grade,
      updatedAt: new Date().toISOString(),
    })
  }
  return Object.freeze({
    async lookups({ signal } = {}) {
      const [statsResponse] = await Promise.all([
        client.get(`${PERFORMANCE_APPRAISALS_BASE}/lookups/grade-stats`, { signal }),
      ])
      const stats = statsResponse.data
      const percent = stats?.quota?.percent
      if (
        !percent ||
        !stats?.quota?.target ||
        !stats?.quota?.allocated ||
        ['A', 'B', 'C', 'D', 'E'].some(
          (grade) =>
            ![percent[grade], stats.quota.target[grade], stats.quota.allocated[grade]].every(
              Number.isFinite,
            ),
        )
      ) {
        throw new ApiError('The server returned unexpected appraisal grade statistics.', {
          code: 'INVALID_RESPONSE',
        })
      }
      const scale = APPRAISAL_GRADES.map((item, index) => {
        const upper = index === 0 ? 5 : APPRAISAL_GRADES[index - 1].min - 0.01
        const range =
          index === APPRAISAL_GRADES.length - 1
            ? `< ${item.min.toFixed(2)}`
            : `${item.min.toFixed(2)}–${upper.toFixed(2)}`
        return Object.freeze({ ...item, range })
      })
      return Object.freeze({
        criteria,
        scale: Object.freeze(scale),
        distribution: Object.freeze({ ...percent }),
        periods: periods(),
        gradeStats: Object.freeze({
          percent: Object.freeze({ ...percent }),
          target: Object.freeze({ ...stats.quota.target }),
          allocated: Object.freeze({ ...stats.quota.allocated }),
        }),
      })
    },
    async team(periodCode, { signal } = {}) {
      const year = yearOf(periodCode)
      const [peopleResult, requestorResult] = await Promise.all([
        client.get(`${PERFORMANCE_APPRAISALS_BASE}/lookups/employees`, {
          params: { year },
          signal,
        }),
        client.get(`${PERFORMANCE_APPRAISALS_BASE}/lookups/requestor`, { signal }),
      ])
      if (!Array.isArray(peopleResult.data))
        throw new ApiError('The server returned unexpected appraisal employees.', {
          code: 'INVALID_RESPONSE',
        })
      const members = peopleResult.data
        .map((item) =>
          Object.freeze({
            employeeId: String(item.number),
            employeeNumber: String(item.number),
            personId: null,
            name: String(item.name ?? ''),
            jobTitle: '',
            grade: '',
            companyName: APPRAISAL_COMPANY_NAME,
            departmentName: '',
            joinedDate: '',
            positionDate: '',
            yearsInCompany: null,
            yearsInPosition: null,
            savedGrade: null,
          }),
        )
        .filter((item) => item.name && /^\d{1,19}$/.test(item.employeeId))
      const requestor = requestorResult.data ?? {}
      return Object.freeze({
        appraiser: Object.freeze({
          name: requestor.fullName ?? '',
          employeeNumber: String(requestor.employeeNumber ?? ''),
        }),
        members: Object.freeze(members),
      })
    },
    async employee(name, year, { signal } = {}) {
      const response = await client.get(
        `${PERFORMANCE_APPRAISALS_BASE}/lookups/employees/${encodeURIComponent(name)}`,
        { params: { year: yearOf(year) }, signal },
      )
      return employee(response.data)
    },
    async list({ signal } = {}) {
      const year = new Date().getFullYear()
      const { data, pagination } = await client.get(PERFORMANCE_APPRAISALS_BASE, {
        params: { year, page: 1, pageSize: 100, sort: 'headerId', order: 'desc' },
        signal,
      })
      const items = (data ?? []).map((item) =>
        Object.freeze({
          appraisalId: String(item.headerId),
          appraisalNumber: String(item.headerId),
          status: String(item.status ?? '').toUpperCase(),
          employeeName: item.empName ?? '',
          periodCode: String(item.year),
          rating: item.rating == null ? null : Number(item.rating),
          grade: item.grade ?? null,
          updatedAt: item.creationDate
            ? `${item.creationDate}T00:00:00.000Z`
            : new Date().toISOString(),
        }),
      )
      return Object.freeze({
        items: Object.freeze(items),
        pagination: Object.freeze(pagination ?? emptyPage(items.length)),
      })
    },
    // The list totals of many { year, status, grade } sets in one request (the dashboard).
    counts: (queries, options) => postCounts(client, PERFORMANCE_APPRAISALS_BASE, queries, options),
    // The number of appraisals matching a year, status and grade (one-row page; the dashboard).
    async total({ year, status, grade } = {}, { signal } = {}) {
      const { pagination } = await client.get(PERFORMANCE_APPRAISALS_BASE, {
        params: { year, status, grade, page: 1, pageSize: 1 },
        signal,
      })
      if (!Number.isInteger(pagination?.total) || pagination.total < 0)
        throw new ApiError('The server returned an unexpected appraisal count.', {
          code: 'INVALID_RESPONSE',
        })
      return pagination.total
    },
    // The signed-in appraiser's team this year and the grades given against the quota.
    async teamStats({ signal } = {}) {
      const { data } = await client.get(`${PERFORMANCE_APPRAISALS_BASE}/lookups/grade-stats`, {
        signal,
      })
      if (
        !Number.isInteger(data?.totalEmployees) ||
        ['A', 'B', 'C', 'D', 'E'].some(
          (grade) =>
            !Number.isFinite(data.quota?.target?.[grade]) ||
            !Number.isFinite(data.quota?.allocated?.[grade]),
        )
      )
        throw new ApiError('The server returned unexpected appraisal grade statistics.', {
          code: 'INVALID_RESPONSE',
        })
      return Object.freeze({
        totalEmployees: data.totalEmployees,
        target: Object.freeze({ ...data.quota.target }),
        allocated: Object.freeze({ ...data.quota.allocated }),
      })
    },
    async getById(id, { signal } = {}) {
      const { data } = await client.get(`${PERFORMANCE_APPRAISALS_BASE}/${segment(id)}`, { signal })
      return readRecord(data)
    },
    async save(id, body, selectedEmployee, selectedAppraiser) {
      const employeeItem = selectedEmployee
      if (!employeeItem?.personId)
        throw new ApiError('Select an eligible employee before saving.', {
          code: 'EMPLOYEE_REQUIRED',
        })
      const payload = bodyForApi(body, employeeItem)
      let recordId = id
      let createConfirmed = false
      if (id) {
        await client.put(`${PERFORMANCE_APPRAISALS_BASE}/${segment(id)}`, payload)
      } else {
        try {
          const response = await client.post(PERFORMANCE_APPRAISALS_BASE, payload)
          recordId = response.data?.headerId
          createConfirmed = Boolean(recordId)
        } catch (error) {
          if (!isOutcomeUnknown(error)) throw error
          // A timed-out POST may have committed. Reconcile against the user's
          // appraisal for this employee and year before asking them to submit again.
          try {
            const { data = [] } = await client.get(PERFORMANCE_APPRAISALS_BASE, {
              params: {
                year: yearOf(body.periodCode),
                search: employeeItem.employeeNumber,
                page: 1,
                pageSize: 100,
                sort: 'headerId',
                order: 'desc',
              },
            })
            const existing = data.find(
              (item) =>
                String(item.empNumber) === String(employeeItem.employeeNumber) &&
                Number(item.year) === yearOf(body.periodCode),
            )
            if (!existing?.headerId) throw error
            recordId = existing.headerId
            createConfirmed = true
          } catch {
            throw error
          }
        }
      }
      if (!recordId)
        throw new ApiError('The server did not return the created appraisal number.', {
          code: 'INVALID_RESPONSE',
        })
      recordId = segment(String(recordId))
      try {
        return await this.getById(String(recordId))
      } catch (error) {
        if (!createConfirmed) throw error
        // The POST or reconciliation list confirmed persistence. Keep the
        // saved ID and answers available even if the detail read is transiently unavailable.
        return createdRecord(recordId, body, employeeItem, selectedAppraiser)
      }
    },
    submit() {
      throw new ApiError('The appraisal API creates the request in process when it is saved.', {
        code: 'SUBMIT_UNSUPPORTED',
      })
    },
    async delete(id) {
      await client.delete(`${PERFORMANCE_APPRAISALS_BASE}/${segment(id)}`)
    },
  })
}

export function createEmployeeServices({
  client,
  recordChangeClient,
  transferClient,
  appraisalClient,
}) {
  return Object.freeze({
    client,
    lookups: Object.freeze({
      get: async ({ signal } = {}) =>
        readEmployeeServicesLookups(
          (await client.get(`${EMPLOYEE_SERVICES_BASE}/lookups`, { signal })).data,
        ),
    }),
    employees: Object.freeze({
      search: async (search, { signal, limit = 10 } = {}) =>
        readPage(
          await client.get(`${EMPLOYEE_SERVICES_BASE}/employees`, {
            params: { search: String(search ?? '').trim(), page: 1, limit },
            signal,
          }),
          readServiceEmployee,
        ),
    }),
    recordChanges: recordChangeClient
      ? createPersonalStatusRecordService({ client: recordChangeClient })
      : createRecordService({
          client,
          base: `${EMPLOYEE_SERVICES_BASE}/record-change-requests`,
          readRecord: readRecordChange,
          readListItem: readRecordChangeListItem,
        }),
    transfers: transferClient
      ? createTransferRequestService({ client: transferClient })
      : client?.identify
        ? createRecordService({
            client,
            base: `${EMPLOYEE_SERVICES_BASE}/transfers`,
            readRecord: readTransfer,
            readListItem: readTransferListItem,
          })
        : createTransferRequestService({ client }),
    performance: appraisalClient
      ? (() => {
          const service = createPerformanceAppraisalService({ client: appraisalClient })
          return Object.freeze({
            lookups: service.lookups,
            team: service.team,
            employee: service.employee,
          })
        })()
      : Object.freeze({
          lookups: async ({ signal } = {}) =>
            readPerformanceLookups(
              (await client.get(`${PERFORMANCE_BASE}/lookups`, { signal })).data,
            ),
          team: async (periodCode, { signal } = {}) =>
            readAppraisalTeam(
              (await client.get(`${PERFORMANCE_BASE}/team`, { params: { periodCode }, signal }))
                .data,
            ),
        }),
    appraisals: appraisalClient
      ? createPerformanceAppraisalService({ client: appraisalClient })
      : createRecordService({
          client,
          base: `${PERFORMANCE_BASE}/appraisals`,
          readRecord: readAppraisal,
          readListItem: readAppraisalListItem,
        }),
  })
}

// Demo adapter: loaded only when demo mode is on (a separate chunk), see lazyClient.js.
const createEmployeeServicesDemoClient = () =>
  createLazyClient(() =>
    import('./demo/employeeServicesDemoClient.js').then((mod) =>
      mod.createEmployeeServicesDemoClient(),
    ),
  )

// The one switch between demo data and the real API.
export function selectEmployeeServicesClient({
  demo,
  api = apiClient,
  createDemo = createEmployeeServicesDemoClient,
} = {}) {
  return demo ? createDemo() : api
}

export const hrEmployeeServices = createEmployeeServices({
  client: selectEmployeeServicesClient({ demo: hrEmployeeServicesConfig.demo }),
  recordChangeClient: apiClient,
  transferClient: apiClient,
  appraisalClient: apiClient,
})
export const employeeServicesDemo = hrEmployeeServicesConfig.demo

// Demo only: the adapter records the signed-in user as requester or appraiser
// (a real backend takes them from the session). A no-op for apiClient.
export function identifyEmployeeServicesUser(user, client = hrEmployeeServices.client) {
  const name = typeof user?.fullName === 'string' ? user.fullName.trim() : ''
  client.identify?.(name ? { name, employeeNumber: String(user.employeeNumber ?? '') } : null)
}
