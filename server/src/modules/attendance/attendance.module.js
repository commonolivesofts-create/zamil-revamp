import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../database/oracle.js';
import { createAttendanceRouter } from './attendance.routes.js';
import { absenceRepository } from './data/absences.repository.js';
import { alertsRepository } from './data/alerts.repository.js';
import { createAttendanceDb } from './data/attendance.db.js';
import { cachedDashboardRepository, dashboardRepository } from './data/dashboard.repository.js';
import { ebsSource } from './data/ebsSource.js';
import { employeeRepository } from './data/employees.repository.js';
import { timesheetRepository } from './data/timesheet.repository.js';

/**
 * The attendance services over one db handle. The dashboard is wrapped in its 60 s cache;
 * `dashboard.invalidate()` is for the processing run (a later slice).
 * @param {ReturnType<typeof createAttendanceDb>} db
 * @param {{ ebsSource?: string, schema?: string|null }} [options]
 */
export function createAttendanceServices(db, { ebsSource: mode = 'adw', schema = null } = {}) {
  return Object.freeze({
    db,
    ebs: ebsSource(mode, schema),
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
  const { db = {}, authenticate, authorize, auditService } = shared;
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
      { ebsSource: appConfig.attendance?.ebsSource ?? 'adw', schema },
    );

  router.use(
    '/attendance',
    createAttendanceRouter({ services, authenticate, authorize, auditService }),
  );
  return services;
}
