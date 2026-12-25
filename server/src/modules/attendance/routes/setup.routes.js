// Setup data (CI3 Shifts, Shift_details, Timetable, Occasion; ported from the standalone
// modules/{shifts,timetables,occasions}/routes.ts):
//   Shifts      POST /shifts/list|export, GET /shifts/choices, GET|PUT|DELETE /shifts/:uuid, POST /shifts
//   Sub Shifts  POST /shift-details/list, GET|PUT /shift-details/:uuid (the weekly editor)
//   Timetable   POST /timetables/list|export, GET /timetables/employee/:empNo, POST /timetables,
//               PUT|DELETE /timetables/:uuid (versioned saves)
//   Occasions   POST /occasions/list|export, POST /occasions, PUT|DELETE /occasions/:id
// Reads need the page's VIEW key, exports VIEW + EXPORT, writes MANAGE (and the router's CSRF).
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { AppError } from '../../../shared/errors/AppError.js';
import { PERMISSIONS } from '../attendance.constants.js';
import { dash, dMY, dMYTime } from '../attendance.format.js';
import { validate } from '../attendance.validation.js';
import {
  endBeforeStart,
  idParamSchema,
  lookupEmpNo,
  occasionFilters,
  occasionInputSchema,
  shiftDetailFilters,
  shiftFilters,
  shiftInputSchema,
  shiftWeekInputSchema,
  timetableFilters,
  timetableInputSchema,
  uuidParamSchema,
  weekIssues,
} from '../setup.validation.js';
import { registerReportRoutes } from './report.js';

const yesNo = (value) => (value === 'Y' ? 'Yes' : value === 'N' ? 'No' : '-');

/** CI3 export: the 19 keys of Shifts::serializeShift, in order, with its formats. */
export const SHIFT_EXPORT = Object.freeze({
  filePrefix: 'shift_data',
  emptyMessage: 'No shift data found to export.',
  columns: [
    { label: 'id', value: (r) => r.id },
    { label: 'uuid', value: (r) => r.uuid },
    { label: 'shift_name', value: (r) => r.shiftName },
    { label: 'start_date', value: (r) => r.startDate },
    { label: 'end_date', value: (r) => r.endDate },
    { label: 'status', value: (r) => r.status },
    { label: 'check_in', value: (r) => r.checkIn },
    { label: 'check_out', value: (r) => r.checkOut },
    { label: 'created_at', value: (r) => dMYTime(r.createdAt) },
    { label: 'updated_at', value: (r) => dMYTime(r.updatedAt) },
    { label: 'start_date_display', value: (r) => dash(dMY(r.startDate)) },
    { label: 'end_date_display', value: (r) => dash(dMY(r.endDate)) },
    { label: 'status_display', value: (r) => dash(r.status) },
    { label: 'check_in_display', value: (r) => dash(r.checkIn) },
    { label: 'check_out_display', value: (r) => dash(r.checkOut) },
    { label: 'weekday_ovrtm_cap', value: (r) => r.weekdayOvertimeCap },
    { label: 'weekend_ovrtm_cap', value: (r) => r.weekendOvertimeCap },
    { label: 'weekday_ovrtm_cap_display', value: (r) => dash(r.weekdayOvertimeCap) },
    { label: 'weekend_ovrtm_cap_display', value: (r) => dash(r.weekendOvertimeCap) },
  ],
});

/** CI3 export: the 17 keys of Timetable::serializeTimetable (including its "overtime_alowed"). */
export const TIMETABLE_EXPORT = Object.freeze({
  filePrefix: 'timetable_data',
  emptyMessage: 'No timetable data found to export.',
  columns: [
    { label: 'id', value: (r) => r.id },
    { label: 'uuid', value: (r) => r.uuid },
    { label: 'emp_no', value: (r) => r.empNo },
    { label: 'emp_name', value: (r) => r.empName },
    { label: 'shift_id', value: (r) => r.shiftId },
    { label: 'shift_name', value: (r) => r.shiftName },
    { label: 'start_date', value: (r) => r.startDate },
    { label: 'end_date', value: (r) => r.endDate },
    { label: 'exclude_timesheet', value: (r) => r.excludeTimesheet },
    { label: 'overtime_alowed', value: (r) => r.overtimeAllowed },
    { label: 'status', value: (r) => r.status },
    { label: 'created_at', value: (r) => dMYTime(r.createdAt) },
    { label: 'updated_at', value: (r) => dMYTime(r.updatedAt) },
    { label: 'start_date_display', value: (r) => dash(dMY(r.startDate)) },
    { label: 'end_date_display', value: (r) => dash(dMY(r.endDate)) },
    { label: 'status_display', value: (r) => dash(r.status) },
    { label: 'shift_name_display', value: (r) => dash(r.shiftName) },
  ],
});

/** CI3 export: the 22 keys of Occasion::serializeOccasion, in order, with its formats. */
export const OCCASION_EXPORT = Object.freeze({
  filePrefix: 'occasion_data',
  emptyMessage: 'No occasion data found to export.',
  columns: [
    { label: 'occasion_id', value: (r) => r.occasionId },
    { label: 'occasion_name', value: (r) => r.occasionName },
    { label: 'from_date', value: (r) => r.fromDate },
    { label: 'to_date', value: (r) => r.toDate },
    { label: 'shift_id', value: (r) => r.shiftIds.join(',') },
    { label: 'shift_names', value: (r) => dash(r.shiftNames) },
    { label: 'occasion_type', value: (r) => r.occasionType },
    { label: 'count_as_present', value: (r) => r.countAsPresent },
    { label: 'paid_holiday', value: (r) => r.paidHoliday },
    { label: 'is_active', value: (r) => r.isActive },
    { label: 'remarks', value: (r) => r.remarks },
    { label: 'created_by', value: (r) => r.createdBy },
    { label: 'created_at', value: (r) => dMYTime(r.createdAt) },
    { label: 'updated_by', value: (r) => r.updatedBy },
    { label: 'updated_at', value: (r) => dMYTime(r.updatedAt) },
    { label: 'from_date_display', value: (r) => dash(dMY(r.fromDate)) },
    { label: 'to_date_display', value: (r) => dash(dMY(r.toDate)) },
    { label: 'occasion_type_display', value: (r) => dash(r.occasionType) },
    { label: 'count_as_present_display', value: (r) => yesNo(r.countAsPresent) },
    { label: 'paid_holiday_display', value: (r) => yesNo(r.paidHoliday) },
    { label: 'is_active_display', value: (r) => yesNo(r.isActive) },
    { label: 'remarks_display', value: (r) => dash(r.remarks) },
  ],
});

const DUPLICATE_SHIFT = 'The Shift Name already exists. Please use a unique value.';
const duplicateName = () =>
  new AppError(400, 'VALIDATION', 'Validation failed', [
    { field: 'shiftName', message: DUPLICATE_SHIFT },
  ]);

/**
 * Passes when the user holds any of the permissions (tried in order). Used only by the shared
 * shift dropdown; a denied earlier key is audited by `authorize` like any other denial.
 */
export function anyOf(guards) {
  return (req, res, next) => {
    let index = 0;
    const attempt = (err) => {
      if (!err) return next();
      index += 1;
      if (index >= guards.length) return next(err);
      return guards[index](req, res, attempt);
    };
    guards[0](req, res, attempt);
  };
}

const guard = (authorize, permission) => authorize(permission.resource, permission.action);

/**
 * Allows the request when the user holds any of `permissions`. With the authorization service it
 * reads the effective permissions once (one decision, no denial logged per key it lacks); tests
 * without it fall back to trying each `authorize` guard in turn.
 */
export function anyPermission(permissions, authorize, authorizationService) {
  if (!authorizationService?.effectivePermissions) {
    return anyOf(permissions.map((p) => guard(authorize, p)));
  }
  const wanted = new Set(permissions.map((p) => `${p.resource}:${p.action}`));
  return async (req, _res, next) => {
    try {
      const held = await authorizationService.effectivePermissions(req.auth.userId);
      const ok = held.some((h) => wanted.has(`${h.moduleCode}.${h.resourceCode}:${h.actionCode}`));
      next(
        ok
          ? undefined
          : new AppError(403, 'FORBIDDEN', 'You do not have permission for this action.'),
      );
    } catch (error) {
      next(error);
    }
  };
}

/** CREATED_BY / UPDATED_BY: user name, else user id (what CI3 meant to write; it wrote SYSTEM). */
const author = (req) => String(req.auth?.username || req.auth?.userId || 'SYSTEM').slice(0, 100);

/**
 * @param {object} deps
 * @param {import('express').Router} deps.router
 * @param {Function} deps.authorize
 * @param {{ shifts: object, shiftList: object, shiftWeekList: object, timetables: object,
 *   timetableList: object, occasions: object, occasionList: object }} deps.setup
 */
export function registerSetupRoutes({ router, authorize, authorizationService, setup }) {
  const P = PERMISSIONS;
  const byUuid = validate({ params: uuidParamSchema });
  const byId = validate({ params: idParamSchema });

  /* ---- Shifts ---- */
  registerReportRoutes({
    router,
    authorize,
    path: '/shifts',
    permissions: { view: P.SHIFTS_VIEW, export: P.SHIFTS_EXPORT },
    filters: shiftFilters,
    repository: setup.shiftList,
    csv: SHIFT_EXPORT,
  });
  registerReportRoutes({
    router,
    authorize,
    path: '/shift-details',
    permissions: { view: P.SHIFTS_VIEW },
    filters: shiftDetailFilters,
    repository: setup.shiftWeekList,
  });

  // Before /shifts/:uuid. Shared shift dropdown (Shifts, Timetable, Occasions, Timesheet pages).
  router.get(
    '/shifts/choices',
    anyPermission(
      [P.SHIFTS_VIEW, P.TIMETABLES_VIEW, P.OCCASIONS_VIEW, P.TIMESHEET_VIEW],
      authorize,
      authorizationService,
    ),
    async (_req, res) => {
      sendSuccess(res, await setup.shifts.choices());
    },
  );

  router.get('/shifts/:uuid', guard(authorize, P.SHIFTS_VIEW), byUuid, async (req, res) => {
    const shift = await setup.shifts.findByUuid(req.params.uuid);
    if (!shift) throw new AppError(404, 'NOT_FOUND', 'Shift not found.');
    sendSuccess(res, shift);
  });

  const shiftInput = validate({ body: shiftInputSchema });
  const shiftDates = (input) =>
    endBeforeStart(input, 'startDate', 'endDate', 'End Date must be on or after Start Date.');

  router.post('/shifts', guard(authorize, P.SHIFTS_MANAGE), shiftInput, async (req, res) => {
    const input = shiftDates(req.body);
    if (await setup.shifts.nameExists(input.shiftName)) throw duplicateName();
    const shift = await setup.shifts.insert(input);
    sendSuccess(res, { message: 'Shift added successfully.', shift }, 201);
  });

  router.put(
    '/shifts/:uuid',
    guard(authorize, P.SHIFTS_MANAGE),
    byUuid,
    shiftInput,
    async (req, res) => {
      const input = shiftDates(req.body);
      if (await setup.shifts.nameExists(input.shiftName, req.params.uuid)) throw duplicateName();
      const { shift, changed } = await setup.shifts.update(req.params.uuid, input);
      sendSuccess(res, {
        message: changed ? 'Shift updated successfully.' : 'No changes detected.',
        shift,
        changed,
      });
    },
  );

  router.delete('/shifts/:uuid', guard(authorize, P.SHIFTS_MANAGE), byUuid, async (req, res) => {
    await setup.shifts.remove(req.params.uuid);
    sendSuccess(res, { message: 'Shift deleted successfully.' });
  });

  /* ---- Sub Shifts (weekly editor) ---- */
  router.get('/shift-details/:uuid', guard(authorize, P.SHIFTS_VIEW), byUuid, async (req, res) => {
    sendSuccess(res, await setup.shifts.week(req.params.uuid));
  });

  router.put(
    '/shift-details/:uuid',
    guard(authorize, P.SHIFTS_MANAGE),
    byUuid,
    validate({ body: shiftWeekInputSchema }),
    async (req, res) => {
      const issues = weekIssues(req.body.days);
      if (issues.length) throw new AppError(400, 'VALIDATION', 'Validation failed', issues);
      const { existed } = await setup.shifts.saveWeek(req.params.uuid, req.body);
      sendSuccess(res, {
        message: existed
          ? 'Shift details updated successfully.'
          : 'Shift details saved successfully.',
      });
    },
  );

  /* ---- Timetable ---- */
  registerReportRoutes({
    router,
    authorize,
    path: '/timetables',
    permissions: { view: P.TIMETABLES_VIEW, export: P.TIMETABLES_EXPORT },
    filters: timetableFilters,
    repository: setup.timetableList,
    csv: TIMETABLE_EXPORT,
  });

  router.get(
    '/timetables/employee/:empNo',
    guard(authorize, P.TIMETABLES_VIEW),
    async (req, res) => {
      const employee = await setup.timetables.lookupEmployee(lookupEmpNo(req.params.empNo));
      if (!employee) {
        throw new AppError(
          404,
          'NOT_FOUND',
          'Employee not found for the provided Employee Number.',
        );
      }
      sendSuccess(res, employee);
    },
  );

  const timetableInput = async (input) => {
    endBeforeStart(input, 'startDate', 'endDate', 'End Date must be on or after Start Date.');
    if (!(await setup.timetables.shiftExists(input.shiftId))) {
      throw new AppError(400, 'VALIDATION', 'Validation failed', [
        { field: 'shiftId', message: 'Selected shift does not exist.' },
      ]);
    }
    return input;
  };
  const validTimetable = validate({ body: timetableInputSchema });

  router.post(
    '/timetables',
    guard(authorize, P.TIMETABLES_MANAGE),
    validTimetable,
    async (req, res) => {
      const timetable = await setup.timetables.saveVersion(await timetableInput(req.body));
      sendSuccess(res, { message: 'Timetable added successfully.', timetable }, 201);
    },
  );

  router.put(
    '/timetables/:uuid',
    guard(authorize, P.TIMETABLES_MANAGE),
    byUuid,
    validTimetable,
    async (req, res) => {
      const input = await timetableInput(req.body);
      const timetable = await setup.timetables.saveVersion(input, req.params.uuid);
      sendSuccess(res, { message: 'Timetable updated successfully.', timetable });
    },
  );

  router.delete(
    '/timetables/:uuid',
    guard(authorize, P.TIMETABLES_MANAGE),
    byUuid,
    async (req, res) => {
      await setup.timetables.remove(req.params.uuid);
      sendSuccess(res, { message: 'Timetable deleted successfully.' });
    },
  );

  /* ---- Occasions ---- */
  registerReportRoutes({
    router,
    authorize,
    path: '/occasions',
    permissions: { view: P.OCCASIONS_VIEW, export: P.OCCASIONS_EXPORT },
    filters: occasionFilters,
    repository: setup.occasionList,
    csv: OCCASION_EXPORT,
  });

  const validOccasion = validate({ body: occasionInputSchema });
  const occasionDates = (input) =>
    endBeforeStart(input, 'fromDate', 'toDate', 'To Date must be on or after From Date.');

  router.post(
    '/occasions',
    guard(authorize, P.OCCASIONS_MANAGE),
    validOccasion,
    async (req, res) => {
      const occasion = await setup.occasions.insert(occasionDates(req.body), author(req));
      sendSuccess(res, { message: 'Occasion added successfully.', occasion }, 201);
    },
  );

  router.put(
    '/occasions/:id',
    guard(authorize, P.OCCASIONS_MANAGE),
    byId,
    validOccasion,
    async (req, res) => {
      const occasion = await setup.occasions.update(
        req.params.id,
        occasionDates(req.body),
        author(req),
      );
      sendSuccess(res, { message: 'Occasion updated successfully.', occasion });
    },
  );

  router.delete('/occasions/:id', guard(authorize, P.OCCASIONS_MANAGE), byId, async (req, res) => {
    await setup.occasions.remove(req.params.id);
    sendSuccess(res, { message: 'Occasion deleted successfully.' });
  });
}
