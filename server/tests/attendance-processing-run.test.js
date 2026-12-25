// Attendance processing run (ported from the standalone processing.test.ts): validation with the
// CI3 messages, the CI3 summary, insert vs update, failures, one run at a time, dashboard cache.
// Writes go to fakes only.
import assert from 'node:assert/strict';
import test from 'node:test';

import express from 'express';
import request from 'supertest';

import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createAttendanceRouter } from '../src/modules/attendance/attendance.routes.js';
import { createAttendanceDb } from '../src/modules/attendance/data/attendance.db.js';
import {
  leaveDateExpression,
  processingRepository,
} from '../src/modules/attendance/data/processing.repository.js';

function fakeRepo(patch = {}) {
  const saved = [];
  const repo = {
    departments: async () => ['Finance', 'IT'],
    employeesByDepartment: async () => [{ employeeNumber: '100', fullName: 'Ali' }],
    targetEmployees: async () => [
      { employeeNumber: '100', fullName: 'Ali' },
      { employeeNumber: '200', fullName: 'Sara' },
    ],
    profileName: async () => '',
    occasions: async () => [],
    employeeData: async (empNo) => ({
      timetables: [],
      shiftDays: [],
      cards:
        empNo === '100'
          ? [{ day: '2001-01-07', empName: null, punchIn: '07:00', punchOut: '16:00' }]
          : [],
      leaves: [],
    }),
    existingDays: async (empNo) => new Set(empNo === '100' ? ['2001-01-07'] : []),
    saveRows: async (rows) => {
      saved.push(rows);
    },
    ...patch,
  };
  return { repo, saved };
}

const RUN = 'ATTENDANCE.PROCESSING:RUN';

function appWith(processing, { keys = [RUN], invalidations = [] } = {}) {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/v1/attendance',
    createAttendanceRouter({
      services: {
        processing,
        dashboard: { load: async () => ({}), invalidate: () => invalidations.push(1) },
      },
      authenticate: (req, _res, next) => {
        req.auth = { userId: 'u1', csrfToken: 't' };
        next();
      },
      authorize: (resource, action) => (_req, _res, next) =>
        resource === 'ATTENDANCE.HUB' || keys.includes(`${resource}:${action}`)
          ? next()
          : next(Object.assign(new Error('no'), { status: 403, statusCode: 403 })),
      auditService: { recordIndependently: async () => undefined },
    }),
  );
  app.use(errorHandler);
  return app;
}

const valid = {
  department: 'Finance',
  employeeNumber: 'ALL',
  fromDate: '2001-01-07',
  toDate: '2001-01-08',
};
const run = (app, body) =>
  request(app).post('/api/v1/attendance/processing/run').set(CSRF_HEADER, 't').send(body);

test('processes every day of every employee and returns the CI3 summary; clears the dashboard', async () => {
  const { repo, saved } = fakeRepo();
  const invalidations = [];
  const res = await run(appWith(repo, { invalidations }), valid).expect(200);
  assert.equal(res.body.data.message, 'Attendance process completed.');
  const s = res.body.data.summary;
  assert.deepEqual(
    {
      department: s.department,
      employeeNumber: s.employeeNumber,
      totalEmployees: s.totalEmployees,
      processedRows: s.processedRows,
      insertedRows: s.insertedRows,
      updatedRows: s.updatedRows,
      presentRows: s.presentRows,
      absenceWithoutPermissionRows: s.absenceWithoutPermissionRows,
      errorRows: s.errorRows,
    },
    {
      department: 'Finance',
      employeeNumber: 'ALL',
      totalEmployees: 2,
      processedRows: 4,
      insertedRows: 3,
      updatedRows: 1,
      presentRows: 1,
      absenceWithoutPermissionRows: 3,
      errorRows: 0,
    },
  );
  assert.deepEqual(
    saved.flat().map((r) => `${r.EMP_NO} ${r.ATT_DATE} ${r.ABSENCE ?? 'present'}`),
    [
      '100 2001-01-07 present',
      '100 2001-01-08 Absence without permission',
      '200 2001-01-07 Absence without permission',
      '200 2001-01-08 Absence without permission',
    ],
  );
  assert.equal(invalidations.length, 1);
});

test('ALL departments always processes ALL employees; nobody found is 404', async () => {
  let asked = '';
  const invalidations = [];
  const { repo } = fakeRepo({
    targetEmployees: async (department, employee) => {
      asked = `${department}/${employee}`;
      return [];
    },
  });
  const res = await run(appWith(repo, { invalidations }), {
    ...valid,
    department: 'ALL',
    employeeNumber: '100',
  }).expect(404);
  assert.equal(asked, 'ALL/ALL');
  assert.equal(res.body.error.message, 'No employees found for processing.');
  assert.equal(invalidations.length, 0);
});

test('validates with the CI3 messages and caps the range', async () => {
  const app = appWith(fakeRepo().repo);
  const messages = async (body) =>
    (await run(app, body).expect(400)).body.error.details.map((d) => d.message);
  assert.deepEqual(await messages({}), [
    'Please select department.',
    'Please select from date.',
    'Please select to date.',
  ]);
  assert.deepEqual(
    await messages({
      department: 'IT',
      employeeNumber: '',
      fromDate: '2001-01-01',
      toDate: '2001-01-02',
    }),
    ['Please select employee.'],
  );
  assert.deepEqual(await messages({ ...valid, fromDate: '2001-02-01', toDate: '2001-01-01' }), [
    'From date must be less than or equal to to date.',
  ]);
  assert.deepEqual(await messages({ ...valid, fromDate: '2001-02-30' }), [
    'Valid from date is required.',
  ]);
  assert.match(
    (await messages({ ...valid, fromDate: '2000-01-01', toDate: '2001-12-31' }))[0],
    /at most 366/,
  );
});

test('a failed save loses only the failing day, as CI3 wrote day by day', async () => {
  const { repo, saved } = fakeRepo({
    saveRows: async (rows) => {
      if (rows.some((r) => r.EMP_NO === '200' && r.ATT_DATE === '2001-01-07'))
        throw new Error('ORA-00001');
      saved.push(rows);
    },
  });
  const res = await run(appWith(repo), valid).expect(200);
  const s = res.body.data.summary;
  assert.deepEqual([s.insertedRows, s.updatedRows, s.errorRows], [2, 1, 1]);
  assert.deepEqual(s.rowErrors, [
    {
      employeeNumber: '200',
      employeeName: 'Sara',
      attendanceDate: '2001-01-07',
      error: 'Insert failed.',
    },
  ]);
  assert.deepEqual(
    saved.map((rows) => rows.map((r) => `${r.EMP_NO}/${r.ATT_DATE}`)),
    [['100/2001-01-07', '100/2001-01-08'], ['200/2001-01-08']],
  );
});

test('a failed lookup writes nothing for that employee and does not echo the database error', async () => {
  const { repo, saved } = fakeRepo({
    employeeData: async () => {
      throw new Error('ORA-01847: day of month must be between 1 and last day of month');
    },
  });
  const res = await run(appWith(repo), valid).expect(200);
  const s = res.body.data.summary;
  assert.deepEqual([s.processedRows, s.errorRows, s.insertedRows], [4, 4, 0]);
  assert.equal(saved.length, 0);
  assert.doesNotMatch(JSON.stringify(s), /ORA-/);
});

test('only one run at a time', async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const { repo } = fakeRepo({
    targetEmployees: async () => {
      await gate;
      return [{ employeeNumber: '100', fullName: 'Ali' }];
    },
  });
  const app = appWith(repo);
  const first = run(app, valid).then((r) => r);
  await new Promise((resolve) => setTimeout(resolve, 30));
  const second = await run(app, valid);
  assert.equal(second.status, 409);
  release();
  assert.equal((await first).status, 200);
  assert.equal((await run(app, valid)).status, 200);
});

test('processing routes need PROCESSING:RUN', async () => {
  const app = appWith(fakeRepo().repo, { keys: [] });
  await run(app, valid).expect(403);
  await request(app).get('/api/v1/attendance/processing/departments').expect(403);
});

test('departments and employees of one department (ALL -> empty list)', async () => {
  const app = appWith(fakeRepo().repo);
  const deps = await request(app).get('/api/v1/attendance/processing/departments').expect(200);
  assert.deepEqual(deps.body.data.departments, ['Finance', 'IT']);
  const emps = await request(app)
    .get('/api/v1/attendance/processing/employees')
    .query({ department: 'Finance' })
    .expect(200);
  assert.deepEqual(emps.body.data.employees, [{ employeeNumber: '100', fullName: 'Ali' }]);
  const all = await request(app)
    .get('/api/v1/attendance/processing/employees')
    .query({ department: 'all' })
    .expect(200);
  assert.deepEqual(all.body.data.employees, []);
  await request(app).get('/api/v1/attendance/processing/employees').expect(400);
});

/* ------------------------------ repository SQL ------------------------------ */

test('leave date expression never raises on impossible dates (CI3 bug fixed)', () => {
  const sql = leaveDateExpression('LEAVE_START_DATE');
  assert.equal(sql.match(/DEFAULT NULL ON CONVERSION ERROR/g).length, 10);
});

test('saveRows MERGEs the sheet with binds inside one LOW transaction', async () => {
  const statements = [];
  const pools = [];
  const execute = async (sql, binds) => {
    statements.push({ sql, binds });
    return { rows: [] };
  };
  const db = createAttendanceDb({
    withConnection: async (_pool, work) => work({ execute }),
    withTransaction: async (pool, work) => {
      pools.push(pool);
      return work({ execute });
    },
  });
  const row = {
    EMP_NO: '100',
    EMP_NAME: "O'Neil",
    SHIFT: null,
    ATT_DATE: '2001-01-07',
    CHECK_IN: null,
    PUNCH_IN: '07:00',
    CHECK_OUT: null,
    PUNCH_OUT: '16:00',
    TOTAL_MINUTES: '540',
    EARLY: null,
    LATE: null,
    OVERTIME: null,
    ABSENCE: null,
  };
  await processingRepository(db).saveRows([row, { ...row, ATT_DATE: '2001-01-08' }]);
  assert.deepEqual(pools, ['LOW']);
  const merge = statements.find((s) => s.sql.includes('MERGE INTO XX_DIGI_ATT_ATT_SHEET'));
  assert.equal(merge.binds.emp_name0, "O'Neil");
  assert.equal(merge.binds.att_date1, '2001-01-08');
  assert.doesNotMatch(merge.sql, /O'Neil|2001-01/);
});
