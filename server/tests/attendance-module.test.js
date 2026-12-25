import assert from 'node:assert/strict';
import test from 'node:test';

import express from 'express';
import request from 'supertest';

import attendanceRegistry from '../../client/src/config/registry/modules/attendance.module.js';
import { loadConfig } from '../src/config/index.js';
import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { AppError } from '../src/shared/errors/AppError.js';
import { PERMISSIONS } from '../src/modules/attendance/attendance.constants.js';
import {
  createAttendanceServices,
  registerAttendanceRoutes,
} from '../src/modules/attendance/attendance.module.js';
import { createAttendanceRouter } from '../src/modules/attendance/attendance.routes.js';
import { createAttendanceDb } from '../src/modules/attendance/data/attendance.db.js';
import { ebsSource } from '../src/modules/attendance/data/ebsSource.js';
import { attendanceTables } from '../src/modules/attendance/data/tables.js';

/* ------------------------------ fakes ------------------------------ */

const employee = {
  userId: 7,
  employeeNumber: '100',
  fullName: '=HYPERLINK("x")',
  email: 'a@b.c',
  jobTitle: 'Engineer, Senior',
  department: 'IT',
  joiningDate: '2020-01-15',
};

function fakeServices({ employees = [employee] } = {}) {
  const calls = [];
  const report = (name, rows) => ({
    list: async (query) => {
      calls.push({ name, op: 'list', query });
      return {
        items: rows,
        pagination: { page: query.page, limit: query.limit, total: rows.length, totalPages: 1 },
      };
    },
    exportRows: async (query) => (calls.push({ name, op: 'export', query }), rows),
  });
  return {
    calls,
    services: {
      employees: report('employees', employees),
      absences: report('absences', []),
      timesheet: report('timesheet', []),
      alerts: {
        summary: async () => ({ total: 0 }),
        count: async () => 0,
        rows: async () => [],
      },
      dashboard: { load: async () => ({ totalEmployees: 3 }) },
    },
  };
}

function buildApp({ permissions = [], services = fakeServices().services } = {}) {
  const authenticate = (req, _res, next) => {
    req.auth = { userId: 'u1', employeeNumber: '100', csrfToken: 'token-1', sessionId: 's1' };
    next();
  };
  const authorize = (resource, action) => (_req, _res, next) =>
    permissions.includes(`${resource}:${action}`)
      ? next()
      : next(new AppError(403, 'FORBIDDEN', 'You do not have permission for this action.'));
  const audits = [];
  const auditService = { recordIndependently: async (e) => audits.push(e) };
  const app = express();
  app.use(express.json());
  app.use(
    '/api/v1/attendance',
    createAttendanceRouter({ services, authenticate, authorize, auditService }),
  );
  app.use(errorHandler);
  return { app, audits };
}

const ALL_EMPLOYEES = [
  PERMISSIONS.HUB_VIEW.key,
  PERMISSIONS.EMPLOYEE_DETAILS_VIEW.key,
  PERMISSIONS.EMPLOYEE_DETAILS_EXPORT.key,
];

const post = (app, path, body = {}) =>
  request(app).post(`/api/v1/attendance${path}`).set(CSRF_HEADER, 'token-1').send(body);

/* ------------------------------ permissions ------------------------------ */

test('attendance permission keys match the client registry catalogue', () => {
  const registered = attendanceRegistry.resources.flatMap((r) =>
    r.actions.map((a) => `${attendanceRegistry.code}.${r.code}:${a}`),
  );
  const keys = Object.values(PERMISSIONS).map((p) => p.key);
  assert.deepEqual([...registered].sort(), [...keys].sort());
  assert.equal(keys.length, 34, '31 standalone keys + SHIFTS/TIMETABLES/OCCASIONS:EXPORT');
  for (const p of Object.values(PERMISSIONS)) assert.equal(p.key, `${p.resource}:${p.action}`);
});

/* ------------------------------ config ------------------------------ */

const env = (overrides = {}) => ({
  NODE_ENV: 'development',
  ORACLE_USER: 'app_user',
  ORACLE_PASSWORD: 'db-secret',
  ORACLE_WALLET_DIR: '../secrets/oracle/Wallet_example',
  ORACLE_WALLET_PASSWORD: 'wallet-secret',
  ORACLE_LOW_ALIAS: 'example_low',
  ORACLE_HIGH_ALIAS: 'example_high',
  AUTH_MFA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  ...overrides,
});

test('attendance config: off by default, adw source, schema checked', () => {
  assert.deepEqual(
    { ...loadConfig(env()).attendance },
    {
      enabled: false,
      contractorsEnabled: false,
      dbSchema: null,
      ebsSource: 'adw',
    },
  );
  const on = loadConfig(
    env({
      ATTENDANCE_MODULE_ENABLED: 'true',
      ATTENDANCE_DB_SCHEMA: 'xxzp',
      ATTENDANCE_EBS_SOURCE: '',
    }),
  ).attendance;
  assert.deepEqual(
    { ...on },
    { enabled: true, contractorsEnabled: false, dbSchema: 'XXZP', ebsSource: 'adw' },
  );
  assert.throws(() => loadConfig(env({ ATTENDANCE_DB_SCHEMA: 'x; drop' })), /ATTENDANCE_DB_SCHEMA/);
  assert.throws(
    () => loadConfig(env({ ATTENDANCE_EBS_SOURCE: 'ebs' })),
    /ATTENDANCE_EBS_SOURCE must be "adw"/,
  );
});

test('attendance tables and EBS mirror names are schema-qualified; ebs mode is refused', () => {
  assert.equal(attendanceTables().empMaster, 'XX_DIGI_EMP_MASTER');
  assert.equal(attendanceTables('xxzp').attSheet, 'XXZP.XX_DIGI_ATT_ATT_SHEET');
  assert.throws(() => attendanceTables('a.b'), /Invalid ATTENDANCE_DB_SCHEMA/);
  const ebs = ebsSource('adw', 'XXZP');
  assert.equal(ebs.tables.iclockTransaction, 'XXZP.XX_EBS_ICLOCK_TRANSACTION');
  assert.equal(ebs.tables.contractorInfo, 'XXZP.XX_CONTRACTOR_INFO');
  assert.ok(Object.values(ebs.tables).every((t) => !/^(ZPI|XXZP)\.(?!XX_)/.test(t)));
  assert.throws(() => ebsSource('ebs'), /ADW mirror/);
});

/* ------------------------------ mounting ------------------------------ */

test('attendance module is not mounted unless enabled', () => {
  const mounted = [];
  const router = { use: (path) => mounted.push(path) };
  assert.equal(registerAttendanceRoutes(router, { attendance: { enabled: false } }, {}, {}), null);
  assert.deepEqual(mounted, []);
  const services = registerAttendanceRoutes(
    router,
    { attendance: { enabled: true, dbSchema: 'XXZP', ebsSource: 'adw' } },
    {},
    {
      db: { withConnection: async () => ({}) },
      authenticate() {},
      authorize: () => () => {},
      auditService: {},
    },
  );
  assert.deepEqual(mounted, ['/attendance']);
  assert.equal(services.db.tables.empMaster, 'XXZP.XX_DIGI_EMP_MASTER');
  assert.deepEqual(services.db.pools, { low: 'LOW', high: 'HIGH' });
  assert.equal(typeof services.dashboard.invalidate, 'function');
});

test('attendance db: lists on LOW, exports and dashboard on HIGH, transactions keep one connection', async () => {
  const pools = [];
  const connection = { execute: async () => ({ rows: [{ TOTAL: 0 }] }) };
  const db = createAttendanceDb({
    withConnection: async (pool, work) => (pools.push(pool), work(connection)),
    withTransaction: async (pool, work) => (pools.push(`tx:${pool}`), work(connection)),
    poolName: 'LOW',
    reportPoolName: 'HIGH',
  });
  const services = createAttendanceServices(db);
  await services.employees.list({ page: 1, limit: 10, search: '', filters: {} });
  await services.employees.exportRows({ search: '', filters: {} });
  await db.tx(() => db.query('high', 'SELECT 1 FROM DUAL'));
  assert.deepEqual(pools, ['LOW', 'LOW', 'HIGH', 'tx:LOW']);
});

/* ------------------------------ gating ------------------------------ */

test('every attendance route needs ATTENDANCE.HUB:VIEW', async () => {
  const { app } = buildApp({ permissions: [PERMISSIONS.DASHBOARD_VIEW.key] });
  assert.equal((await request(app).get('/api/v1/attendance/dashboard')).status, 403);
  assert.equal((await post(app, '/employees/list')).status, 403);
});

test('each report needs its own VIEW permission on top of the hub', async () => {
  const { app } = buildApp({ permissions: [PERMISSIONS.HUB_VIEW.key] });
  for (const path of ['/employees/list', '/absences/list', '/timesheet/list', '/alerts/list']) {
    assert.equal((await post(app, path)).status, 403, path);
  }
  assert.equal((await request(app).get('/api/v1/attendance/dashboard')).status, 403);
});

test('POST list/export need the CSRF token (and the denial is audited)', async () => {
  const { app, audits } = buildApp({ permissions: ALL_EMPLOYEES });
  const res = await request(app).post('/api/v1/attendance/employees/list').send({});
  assert.equal(res.status, 403);
  assert.equal(audits[0]?.reasonCode, 'CSRF_TOKEN_MISSING');
  const wrong = await request(app)
    .post('/api/v1/attendance/employees/export')
    .set(CSRF_HEADER, 'nope')
    .send({});
  assert.equal(wrong.status, 403);
});

test('export needs VIEW and EXPORT', async () => {
  const { app } = buildApp({
    permissions: [PERMISSIONS.HUB_VIEW.key, PERMISSIONS.EMPLOYEE_DETAILS_VIEW.key],
  });
  assert.equal((await post(app, '/employees/list')).status, 200);
  assert.equal((await post(app, '/employees/export')).status, 403);
  const exportOnly = buildApp({
    permissions: [PERMISSIONS.HUB_VIEW.key, PERMISSIONS.EMPLOYEE_DETAILS_EXPORT.key],
  });
  assert.equal((await post(exportOnly.app, '/employees/export')).status, 403);
});

test('GET /dashboard answers inside { data }, no-store', async () => {
  const { app } = buildApp({
    permissions: [PERMISSIONS.HUB_VIEW.key, PERMISSIONS.DASHBOARD_VIEW.key],
  });
  const res = await request(app).get('/api/v1/attendance/dashboard').expect(200);
  assert.deepEqual(res.body.data, { totalEmployees: 3 });
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal((await request(app).get('/api/v1/attendance/dashboard?x=1')).status, 400);
});

/* ------------------------------ report helper ------------------------------ */

test('POST /employees/list validates with Joi, strips unknown keys and answers { items, pagination }', async () => {
  const { services, calls } = fakeServices();
  const { app } = buildApp({ permissions: ALL_EMPLOYEES, services });
  const res = await post(app, '/employees/list', {
    page: 2,
    search: '  ali ',
    filters: { department: ' IT ', joiningDate: '', bogus: 'x' },
    extra: true,
  }).expect(200);
  assert.deepEqual(calls[0].query, {
    page: 2,
    limit: 10,
    search: 'ali',
    filters: { department: 'IT' },
  });
  assert.equal(res.body.success, true);
  assert.deepEqual(res.body.data.items, [employee]);
  assert.deepEqual(res.body.data.pagination, { page: 2, limit: 10, total: 1, totalPages: 1 });

  for (const bad of [
    { limit: 1000 },
    { page: 0 },
    { search: 'x'.repeat(101) },
    { filters: { joiningDate: '2026-02-30' } },
    { filters: { fullName: 'x'.repeat(101) } },
  ]) {
    const r = await post(app, '/employees/list', bad);
    assert.equal(r.status, 400, JSON.stringify(bad));
    assert.equal(r.body.error.code, 'VALIDATION');
  }
});

test('CSV export: CI3 headers and quoting, formula injection neutralised, file name', async () => {
  const { app } = buildApp({ permissions: ALL_EMPLOYEES });
  const res = await post(app, '/employees/export', { filters: {} }).expect(200);
  assert.match(res.headers['content-type'], /^text\/csv/);
  assert.match(res.headers['content-disposition'], /employee_data_\d{8}_\d{6}\.csv/);
  assert.equal(
    res.text,
    'USER_ID,EMPLOYEE_NUMBER,FULL_NAME,EMAIL_ADDRESS,JOB_TITLE,DEPARTMENT,JOINING_DATE\n' +
      `7,100,"'=HYPERLINK(""x"")",a@b.c,"Engineer, Senior",IT,15-JAN-20\n`,
  );
});

test('CSV export with no rows is 404 with the CI3 message', async () => {
  const { app } = buildApp({
    permissions: ALL_EMPLOYEES,
    services: fakeServices({ employees: [] }).services,
  });
  const res = await post(app, '/employees/export', {});
  assert.equal(res.status, 404);
  assert.equal(res.body.error.message, 'No employee data found to export.');
});
