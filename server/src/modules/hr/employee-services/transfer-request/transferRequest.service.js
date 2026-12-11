import { randomUUID } from 'node:crypto';
import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../../database/oracle.js';
import { cachedLookup } from '../../../../shared/cache/cachedLookup.js';
import { AppError } from '../../../../shared/errors/AppError.js';
import { isValidIsoDate, utcTodayIso } from '../../../../shared/utils/date.js';
import * as defaultRepository from './transferRequest.repository.js';
import { PLANTS } from './transferRequest.validation.js';

const today = utcTodayIso;
const dateValid = isValidIsoDate;
const required = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const fail = (code, field, message) => new AppError(400, code, message, [{ field, message }]);
const notFound = (message = 'Transfer request not found') =>
  new AppError(404, 'RESOURCE_NOT_FOUND', message);
const conflict = (message) => new AppError(409, 'TRANSFER_REQUEST_LOCKED', message);
const num = (v) => (v === undefined || v === null || v === '' ? null : String(v));

export function createTransferRequestService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  // Reference data shared by every user (organization, directors, blood types).
  lookupCache = null,
} = {}) {
  const read = (work) => withConnection(POOLS.LOW, work);
  const lookup = (key, work) => cachedLookup(lookupCache, `transfer:${key}`, () => read(work));
  const organizationAssignments = () =>
    lookup('organization', (c) => repository.listOrganizationAssignments(c));
  const same = (a, b) => a !== undefined && a !== null && String(a) === String(b);
  // Record scope by ID, the same as the list's: HR sees every request, others the ones they
  // created. Anything else is reported as not found, like an unknown ID. HR is resolved on the
  // caller's connection, so no second pool connection is taken.
  async function assertInScope(connection, actor, createdBy) {
    if (same(createdBy, actor.userId) || same(createdBy, actor.employeeNumber)) return;
    if (await repository.isHrUser(connection, actor.userId)) return;
    throw notFound();
  }
  const locked = (status) => ['INPROCESS', 'APPROVED'].includes(String(status ?? '').toUpperCase());

  async function prepare(actor, body, connection, existing = null) {
    if (!PLANTS.includes(body.plant)) throw fail('PLANT_INVALID', 'plant', 'plant is invalid');
    const current = body.current ?? {};
    const transfer = body.transfer ?? {};
    if (!required(current.empName))
      throw fail('EMP_NOT_FOUND', 'current.empName', 'Employee was not found');
    const employee = await repository.findEmployeeDetails(connection, current.empName);
    if (!employee) throw fail('EMP_NOT_FOUND', 'current.empName', 'Employee was not found');
    const assignments = await repository.listOrganizationAssignments(connection);
    const same = (left, right) =>
      String(left ?? '')
        .trim()
        .toLocaleUpperCase() ===
      String(right ?? '')
        .trim()
        .toLocaleUpperCase();
    if (
      !required(transfer.jobTitle) ||
      !assignments.some((item) => same(item.JOB_NAME, transfer.jobTitle))
    ) {
      throw fail('JOB_TITLE_INVALID', 'transfer.jobTitle', 'Job title is invalid');
    }
    if (!assignments.some((item) => same(item.DEPARTMENT_NAME, transfer.dept)))
      throw fail('DEPT_INVALID', 'transfer.dept', 'Department is invalid');
    if (
      !required(transfer.section) ||
      !assignments.some(
        (item) =>
          same(item.DEPARTMENT_NAME, transfer.dept) && same(item.SECTION_NAME, transfer.section),
      )
    ) {
      throw fail('SECTION_INVALID', 'transfer.section', 'Section is invalid');
    }
    if (
      !assignments.some(
        (item) =>
          same(item.JOB_NAME, transfer.jobTitle) &&
          same(item.DEPARTMENT_NAME, transfer.dept) &&
          same(item.SECTION_NAME, transfer.section),
      )
    ) {
      throw fail(
        'ORG_MAPPING_INVALID',
        'transfer.jobTitle',
        'Job title is not mapped to the selected department and section',
      );
    }
    if (!dateValid(transfer.effectiveDate))
      throw fail(
        'EFFECTIVE_DATE_REQUIRED',
        'transfer.effectiveDate',
        'A valid effective date is required',
      );
    // Blood types are a fixed set of eight; the lookup can be empty in some databases, so
    // the standard values are accepted alongside whatever the lookup returns. "Not
    // recorded" is also accepted so an unknown blood type does not block the request.
    const STANDARD_BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
    const NOT_RECORDED_BLOOD_TYPES = ['NOT_RECORDED', 'Not recorded'];
    if (
      !required(transfer.bloodType) ||
      !(
        STANDARD_BLOOD_TYPES.includes(transfer.bloodType) ||
        NOT_RECORDED_BLOOD_TYPES.includes(transfer.bloodType) ||
        (await repository.listBloodTypes(connection)).some(
          (x) => String(x.code) === transfer.bloodType,
        )
      )
    ) {
      throw fail('BLOOD_TYPE_INVALID', 'transfer.bloodType', 'Blood type is invalid');
    }
    const directors = await repository.listDirectors(connection);
    const director = directors.find((x) => String(x.empNo) === String(transfer.superiorNo));
    if (!required(transfer.superiorNo) || !director)
      throw fail('SUPERIOR_INVALID', 'transfer.superiorNo', 'Superior is invalid');
    if (
      !['Yes', 'No'].includes(transfer.changeSalary) ||
      !['Yes', 'No'].includes(transfer.budgetedSalary)
    ) {
      throw fail('SALARY_FLAG_INVALID', 'transfer.changeSalary', 'Salary flags must be Yes or No');
    }
    const requestors = await repository.findRequestor(connection, actor.employeeNumber);
    const requestor = requestors[0] ?? {};
    const mgrDate =
      required(body.mgrDate) && dateValid(body.mgrDate)
        ? body.mgrDate
        : body.mgrDate
          ? null
          : today();
    if (!mgrDate) throw fail('VALIDATION_ERROR', 'mgrDate', 'mgrDate must be YYYY-MM-DD');
    const dateOrNull = (v) => (required(v) && dateValid(v) ? v : null);
    if (
      [body.itHr?.hrDate, body.itHr?.itDate, body.itHr?.adminDate].some(
        (v) => required(v) && !dateValid(v),
      )
    ) {
      throw fail('VALIDATION_ERROR', 'itHr', 'Signature dates must be YYYY-MM-DD');
    }
    return {
      uuid: null,
      plant: body.plant,
      requestedBy:
        existing?.requestedBy ??
        (required(body.requestedBy) ? body.requestedBy : (requestor.fullName ?? null)),
      deptMgrNo: num(requestor.empNo),
      mgrDate,
      cEmpNo: num(current.empNo ?? employee.empNo),
      cEmpName: current.empName,
      cDateOfJoining:
        dateOrNull(current.dateOfJoining ?? employee.dateOfJoining) ??
        (existing ? null : '2000-01-01'),
      cJobTitle: current.jobTitle ?? employee.jobTitle ?? null,
      cDept: current.dept ?? (employee.deptName ? employee.deptName.replace('Section', '') : null),
      cSection: current.section ?? employee.deptName ?? null,
      tJobTitle: transfer.jobTitle,
      tDept: transfer.dept,
      tSection: transfer.section,
      tEffectiveDate: transfer.effectiveDate,
      tBloodType: transfer.bloodType === 'NOT_RECORDED' ? 'Not recorded' : transfer.bloodType,
      tSuperiorNo: num(director.empNo),
      tSuperiorName: director.name,
      tChangeSalary: transfer.changeSalary,
      tBudgetSalary: transfer.budgetedSalary,
      hrSignature: body.itHr?.hrSignature ?? null,
      itSignature: body.itHr?.itSignature ?? null,
      hrDate: dateOrNull(body.itHr?.hrDate),
      itDate: dateOrNull(body.itHr?.itDate),
      adminDate: dateOrNull(body.itHr?.adminDate),
      createdBy: actor.employeeNumber ?? actor.userId,
    };
  }

  return {
    async create(actor, body) {
      return withTransaction(POOLS.LOW, async (c) => {
        const binds = await prepare(actor, body, c);
        binds.uuid = randomUUID();
        const headerId = await repository.insertRequest(c, binds);
        if (!headerId)
          throw new AppError(
            500,
            'TRANSFER_REQUEST_ID_UNAVAILABLE',
            'Transfer request could not be created',
          );
        return { headerId: String(headerId), uuid: binds.uuid };
      });
    },
    async list(actor, query) {
      const isHr = await read((c) => repository.isHrUser(c, actor.userId));
      const { page, pageSize, sort, order, ...filters } = query;
      const result = await read((c) =>
        repository.listRequests(c, {
          filters,
          page,
          pageSize,
          sort,
          order,
          userId: actor.userId,
          employeeNumber: actor.employeeNumber,
          isHr,
        }),
      );
      return {
        meta: {
          page: query.page,
          pageSize: query.pageSize,
          total: result.total,
          sort: query.sort,
          order: query.order,
        },
        rows: result.rows,
      };
    },
    async get(actor, headerId) {
      return read(async (c) => {
        const record = await repository.findRequest(c, headerId);
        if (!record) throw notFound();
        await assertInScope(c, actor, record.createdBy);
        return record;
      });
    },
    async update(actor, headerId, body) {
      return withTransaction(POOLS.LOW, async (c) => {
        const existing = await repository.findStatusForUpdate(c, headerId);
        if (!existing) throw notFound();
        await assertInScope(c, actor, existing.createdBy);
        if (locked(existing.status)) throw conflict('Cannot update request while it is In Process');
        const binds = await prepare(actor, body, c, existing);
        const updated = await repository.updateRequest(c, { ...binds, headerId });
        if (!updated) throw notFound();
        return { headerId: String(headerId) };
      });
    },
    async remove(actor, headerId) {
      return withTransaction(POOLS.LOW, async (c) => {
        const existing = await repository.findStatusForUpdate(c, headerId);
        if (!existing) throw notFound();
        await assertInScope(c, actor, existing.createdBy);
        if (locked(existing.status))
          throw conflict('Cannot delete a request that is not Draft or Rejected');
        if (!(await repository.deleteRequest(c, headerId))) throw notFound();
        return { headerId: String(headerId) };
      });
    },
    // The whole current-employee list (legacy datalist), the same for every caller.
    employees: async () => [...(await lookup('employees', (c) => repository.listEmployeeNames(c)))],
    employeeDetails: (name) =>
      read(async (c) => {
        const result = await repository.findEmployeeDetails(c, name);
        if (!result) throw notFound('Employee not found');
        return result;
      }),
    jobs: async () =>
      (await organizationAssignments()).map((item) => ({
        jobId: String(item.JOB_ID),
        name: item.JOB_NAME,
        departmentId: String(item.DEPARTMENT_ID),
        departmentName: item.DEPARTMENT_NAME,
        sectionId: String(item.SECTION_ID),
        sectionName: item.SECTION_NAME,
      })),
    sections: async () => {
      const assignments = await organizationAssignments();
      return [
        ...new Map(
          assignments.map((item) => [
            String(item.SECTION_ID),
            {
              sectionId: String(item.SECTION_ID),
              name: item.SECTION_NAME,
            },
          ]),
        ).values(),
      ].sort((a, b) => a.name.localeCompare(b.name));
    },
    departments: async () => {
      const assignments = await organizationAssignments();
      const departments = new Map();
      for (const item of assignments) {
        const id = String(item.DEPARTMENT_ID);
        let department = departments.get(id);
        if (!department) {
          department = { departmentId: id, name: item.DEPARTMENT_NAME, sections: new Map() };
          departments.set(id, department);
        }
        department.sections.set(String(item.SECTION_ID), {
          sectionId: String(item.SECTION_ID),
          name: item.SECTION_NAME,
        });
      }
      return [...departments.values()]
        .map((item) => ({
          departmentId: item.departmentId,
          name: item.name,
          sections: [...item.sections.values()].sort((a, b) => a.name.localeCompare(b.name)),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    directors: async () => [...(await lookup('directors', (c) => repository.listDirectors(c)))],
    bloodTypes: async () => [...(await lookup('blood-types', (c) => repository.listBloodTypes(c)))],
    requestor: (actor) => read((c) => repository.findRequestor(c, actor.employeeNumber)),
  };
}
