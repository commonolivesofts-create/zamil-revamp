import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../database/oracle.js';
import { createAttendanceRouter } from './attendance.routes.js';
import { absenceRepository } from './data/absences.repository.js';
import { alertsRepository } from './data/alerts.repository.js';
import { attendanceCardRepository } from './data/attendanceCard.repository.js';
import { createAttendanceDb } from './data/attendance.db.js';
import {
  conEmployeeListRepository,
  conEmployeeRepository,
  contractorListRepository,
  contractorRepository,
} from './data/contractors.repository.js';
import { contractorSummaryRepository } from './data/contractorSummary.repository.js';
import { dailyAttendanceRepository } from './data/dailyAttendance.repository.js';
import { cachedDashboardRepository, dashboardRepository } from './data/dashboard.repository.js';
import { ebsSource } from './data/ebsSource.js';
import { employeeRepository } from './data/employees.repository.js';
import { leaveRequestsRepository } from './data/leaveRequests.repository.js';
import { managerRepository } from './data/manager.repository.js';
import { payrollRepository } from './data/payroll.repository.js';
import { processingRepository } from './data/processing.repository.js';
import { occasionListRepository, occasionRepository } from './data/occasions.repository.js';
import {
  shiftDetailListRepository,
  shiftListRepository,
  shiftRepository,
} from './data/shifts.repository.js';
import { timesheetRepository } from './data/timesheet.repository.js';
import { timetableListRepository, timetableRepository } from './data/timetables.repository.js';

/**
 * The attendance services over one db handle. The dashboard is wrapped in its 60 s cache;
 * `dashboard.invalidate()` is for the processing run (a later slice).
 * @param {ReturnType<typeof createAttendanceDb>} db
 * @param {{ ebsSource?: string, schema?: string|null, contractors?: boolean }} [options]
 *   `contractors`: ATTENDANCE_CONTRACTORS_ENABLED; without it the contractor routes do not exist.
 */
export function createAttendanceServices(
  db,
  { ebsSource: mode = 'adw', schema = null, contractors = false } = {},
) {
  const ebs = ebsSource(mode, schema);
  return Object.freeze({
    db,
    ebs,
    leave: leaveRequestsRepository(db),
    attendanceCard: attendanceCardRepository(db),
    processing: processingRepository(db),
    payroll: payrollRepository(db),
    manager: managerRepository(db, ebs),
    dailyAttendance: dailyAttendanceRepository(db, ebs),
    // Read only, so not behind the contractors write switch below.
    contractorSummary: contractorSummaryRepository(db, ebs),
    setup: Object.freeze({
      shifts: shiftRepository(db),
      shiftList: shiftListRepository(db),
      shiftWeekList: shiftDetailListRepository(db),
      timetables: timetableRepository(db),
      timetableList: timetableListRepository(db),
      occasions: occasionRepository(db),
      occasionList: occasionListRepository(db),
    }),
    // ADW-owned contractor tables (decision D5), named through ebsSource.
    contractors: contractors
      ? Object.freeze({
          contractors: contractorRepository(db, ebs),
          contractorList: contractorListRepository(db, ebs),
          employees: conEmployeeRepository(db, ebs),
          employeeList: conEmployeeListRepository(db, ebs),
        })
      : null,
    employees: employeeRepository(db),
    absences: absenceRepository(db),
    timesheet: timesheetRepository(db),
    alerts: alertsRepository(db),
    dashboard: cachedDashboardRepository(dashboardRepository(db)),
  });
}

/**
 * Mounts Attendance at /api/v1/attendance when ATTENDANCE_MODULE_ENABLED is true. Off by default:
 * until cutover the standalone app (attendance/) keeps serving users. The XX_DIGI_* tables are read
 * on the main pools (LOW for lists, HIGH for exports and the dashboard); EBS data only through the
 * ADW mirror tables (the server stays in Oracle Thin mode). `deps.attendanceServices` replaces the
 * data layer in tests.
 */
export function registerAttendanceRoutes(router, appConfig, deps, shared) {
  if (!appConfig.attendance?.enabled && !deps.attendanceServices) return null;
  const { db = {}, authenticate, authorize, authorizationService, auditService } = shared;
  const schema = appConfig.attendance?.dbSchema ?? null;
  const services =
    deps.attendanceServices ??
    createAttendanceServices(
      createAttendanceDb({
        withConnection: db.withConnection ?? defaultWithConnection,
        withTransaction: db.withTransaction ?? defaultWithTransaction,
        schema,
        poolName: POOLS.LOW,
        reportPoolName: POOLS.HIGH,
      }),
      {
        ebsSource: appConfig.attendance?.ebsSource ?? 'adw',
        schema,
        contractors: appConfig.attendance?.contractorsEnabled === true,
      },
    );

  router.use(
    '/attendance',
    createAttendanceRouter({
      services,
      authenticate,
      authorize,
      authorizationService,
      auditService,
    }),
  );
  return services;
}
