// Contractors (CI3 /contractor…, /contractor/employees…; ported from the standalone
// modules/contractors/routes.ts):
//   Contractors           POST /contractors/list|export, GET /contractors/choices|lookup,
//                         POST /contractors, PUT|DELETE /contractors/:id
//   Contractor employees  POST /contractor-employees/list|export, GET /contractor-employees/options,
//                         POST /contractor-employees, PUT|DELETE /contractor-employees/:id
// Reads need CONTRACTORS:VIEW, exports VIEW + EXPORT, writes MANAGE (and the router's CSRF).
// The tables are ADW-owned (decision D5): see data/contractors.repository.js.
import { AppError } from '../../../shared/errors/AppError.js';
import { logger } from '../../../shared/logger/index.js';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { PERMISSIONS } from '../attendance.constants.js';
import { dash, dMY } from '../attendance.format.js';
import { validate } from '../attendance.validation.js';
import {
  conEmployeeFilters,
  conEmployeeInputSchema,
  contractorFilters,
  contractorInputSchema,
  contractorLookupSchema,
} from '../contractors.validation.js';
import { isMissingMirror } from '../data/ebsSource.js';
import { endBeforeStart, idParamSchema } from '../setup.validation.js';
import { registerReportRoutes } from './report.js';

/** CI3 export: the 14 keys of Contractor::serializeContractor, in order. */
export const CONTRACTOR_EXPORT = Object.freeze({
  filePrefix: 'contractor_data',
  emptyMessage: 'No contractor data found to export.',
  columns: [
    { label: 'id', value: (r) => r.id },
    { label: 'con_number', value: (r) => r.conNumber },
    { label: 'con_name', value: (r) => r.conName },
    { label: 'rate', value: (r) => r.rate },
    { label: 'status', value: (r) => r.status },
    { label: 'status_display', value: (r) => dash(r.status) },
    { label: 'start_date', value: (r) => r.startDate },
    { label: 'end_date', value: (r) => r.endDate },
    { label: 'start_date_display', value: (r) => dash(dMY(r.startDate)) },
    { label: 'end_date_display', value: (r) => dash(dMY(r.endDate)) },
    { label: 'created_by', value: (r) => r.createdBy },
    { label: 'created_date', value: (r) => r.createdDate },
    { label: 'updated_by', value: (r) => r.updatedBy },
    { label: 'updated_date', value: (r) => r.updatedDate },
  ],
});

/** CI3 export: the 30 keys of Contractor::serializeEmployee (division = the list's label). */
export const CON_EMPLOYEE_EXPORT = Object.freeze({
  filePrefix: 'contractor_employee_data',
  emptyMessage: 'No employee data found to export.',
  columns: [
    { label: 'id', value: (r) => r.id },
    { label: 'division', value: (r) => r.division },
    { label: 'con_number', value: (r) => r.conNumber },
    { label: 'con_name', value: (r) => r.conName },
    { label: 'employee_number', value: (r) => r.employeeNumber },
    { label: 'employee_name', value: (r) => r.employeeName },
    { label: 'iqamah', value: (r) => r.iqamah },
    { label: 'department', value: (r) => r.department },
    { label: 'prod_dep', value: (r) => r.prodDep },
    { label: 'direct_boss', value: (r) => r.directBoss },
    { label: 'direct_boss_id', value: (r) => r.directBossId },
    { label: 'job', value: (r) => r.job },
    { label: 'job_title', value: (r) => r.jobTitle },
    { label: 'place', value: (r) => r.place },
    { label: 'replacement', value: (r) => r.replacement },
    { label: 'rate', value: (r) => r.rate },
    { label: 'start_date', value: (r) => r.startDate },
    { label: 'end_date', value: (r) => r.endDate },
    { label: 'start_date_display', value: (r) => dash(dMY(r.startDate)) },
    { label: 'end_date_display', value: (r) => dash(dMY(r.endDate)) },
    { label: 'status', value: (r) => r.status },
    { label: 'status_display', value: (r) => dash(r.status) },
    { label: 'ajeer', value: (r) => r.ajeer },
    { label: 'sfda', value: (r) => r.sfda },
    { label: 'blacklist', value: (r) => r.blacklist },
    { label: 'remark', value: (r) => r.remark },
    { label: 'created_by', value: (r) => r.createdBy },
    { label: 'created_date', value: (r) => r.createdDate },
    { label: 'updated_by', value: (r) => r.updatedBy },
    { label: 'updated_date', value: (r) => r.updatedDate },
  ],
});

/** Form lists read through the EBS mirror (jobs, bosses, production departments). */
const MIRROR_LISTS = Object.freeze(['jobs', 'bosses', 'productionDepartments']);

const guard = (authorize, permission) => authorize(permission.resource, permission.action);

/**
 * @param {object} deps
 * @param {import('express').Router} deps.router
 * @param {Function} deps.authorize
 * @param {{ contractors: object, contractorList: object, employees: object, employeeList: object }} deps.contractors
 */
export function registerContractorRoutes({ router, authorize, contractors: services }) {
  const P = PERMISSIONS;
  const { contractors, contractorList, employees, employeeList } = services;
  const canView = guard(authorize, P.CONTRACTORS_VIEW);
  const canManage = guard(authorize, P.CONTRACTORS_MANAGE);
  const byId = validate({ params: idParamSchema });
  /** CI3 CREATEB_BY / UPDATED_BY: the signed-in user's id. */
  const userIdOf = (req) => req.auth?.userId ?? null;

  /* ---- Contractors ---- */
  registerReportRoutes({
    router,
    authorize,
    path: '/contractors',
    permissions: { view: P.CONTRACTORS_VIEW, export: P.CONTRACTORS_EXPORT },
    filters: contractorFilters,
    repository: contractorList,
    csv: CONTRACTOR_EXPORT,
  });

  router.get('/contractors/choices', canView, async (_req, res) => {
    sendSuccess(res, await contractors.choices());
  });

  router.get(
    '/contractors/lookup',
    canView,
    validate({ query: contractorLookupSchema }),
    async (req, res) => {
      const contractor = await contractors.findByNumber(req.query.conNumber);
      if (!contractor) throw new AppError(404, 'NOT_FOUND', 'Contractor not found.');
      sendSuccess(res, { message: 'Contractor fetched successfully.', contractor });
    },
  );

  const validContractor = validate({ body: contractorInputSchema });
  const contractorDates = (input) =>
    endBeforeStart(input, 'startDate', 'endDate', 'End Date must be on or after Start Date.');

  router.post('/contractors', canManage, validContractor, async (req, res) => {
    const contractor = await contractors.insert(contractorDates(req.body), userIdOf(req));
    sendSuccess(res, { message: 'Contractor added successfully.', contractor }, 201);
  });

  router.put('/contractors/:id', canManage, byId, validContractor, async (req, res) => {
    const { contractor, changed } = await contractors.update(
      req.params.id,
      contractorDates(req.body),
      userIdOf(req),
    );
    sendSuccess(res, {
      message: changed ? 'Contractor updated successfully.' : 'No changes detected.',
      contractor,
      changed,
    });
  });

  router.delete('/contractors/:id', canManage, byId, async (req, res) => {
    await contractors.remove(req.params.id);
    sendSuccess(res, { message: 'Contractor deleted successfully.', id: req.params.id });
  });

  /* ---- Contractor employees ---- */
  registerReportRoutes({
    router,
    authorize,
    path: '/contractor-employees',
    permissions: { view: P.CONTRACTORS_VIEW, export: P.CONTRACTORS_EXPORT },
    filters: conEmployeeFilters,
    repository: employeeList,
    csv: CON_EMPLOYEE_EXPORT,
  });

  // The ADW-owned lists must load; a mirror list comes back empty (and is named in
  // `unavailable`) only while its EBS mirror table does not exist (ORA-00942), so the page works.
  router.get('/contractor-employees/options', canView, async (_req, res) => {
    const [departments, choices, ...mirror] = await Promise.all([
      employees.departments(),
      contractors.choices(),
      ...MIRROR_LISTS.map((name) =>
        employees[name]().then(
          (items) => ({ name, items }),
          (error) => {
            if (!isMissingMirror(error)) throw error;
            return { name, items: [], error };
          },
        ),
      ),
    ]);
    const unavailable = mirror.filter((m) => m.error).map((m) => m.name);
    if (unavailable.length) {
      logger.warn(
        { lists: unavailable },
        'Attendance contractor form lists unavailable (EBS mirror tables)',
      );
    }
    sendSuccess(res, {
      departments,
      contractors: choices,
      ...Object.fromEntries(mirror.map((m) => [m.name, m.items])),
      unavailable,
    });
  });

  const validEmployee = validate({ body: conEmployeeInputSchema });

  router.post('/contractor-employees', canManage, validEmployee, async (req, res) => {
    const employee = await employees.insert(req.body, userIdOf(req));
    sendSuccess(res, { message: 'Employee added successfully.', employee }, 201);
  });

  router.put('/contractor-employees/:id', canManage, byId, validEmployee, async (req, res) => {
    const { employee, changed } = await employees.update(req.params.id, req.body, userIdOf(req));
    sendSuccess(res, {
      message: changed ? 'Employee updated successfully.' : 'No changes detected.',
      employee,
      changed,
    });
  });

  router.delete('/contractor-employees/:id', canManage, byId, async (req, res) => {
    await employees.remove(req.params.id);
    sendSuccess(res, { message: 'Employee deleted successfully.', id: req.params.id });
  });
}
