// Payroll File (ported from the standalone outputs.test.ts payroll cases): CI3 SQL with the
// adjustment join, Oracle-text values in the export, adjustment validation and MERGE (fakes only).
import assert from 'node:assert/strict';
import test from 'node:test';

import express from 'express';
import request from 'supertest';

import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createAttendanceRouter } from '../src/modules/attendance/attendance.routes.js';
import { createAttendanceDb } from '../src/modules/attendance/data/attendance.db.js';
import {
  buildPayrollSql,
  payrollRepository,
} from '../src/modules/attendance/data/payroll.repository.js';
import { attendanceTables } from '../src/modules/attendance/data/tables.js';

const norm = (sql) => sql.replace(/\s+/g, ' ').trim();

function scriptedDb(answer = () => []) {
  const statements = [];
  const transactions = [];
  const execute = async (sql, binds) => {
    statements.push({ sql, binds });
    return { rows: answer(sql) };
  };
  const db = createAttendanceDb({
    withConnection: async (pool, work) =>
      work({
        execute: async (sql, binds) => {
          statements.push({ pool, sql, binds });
          return { rows: answer(sql) };
        },
      }),
    withTransaction: async (pool, work) => {
      transactions.push(pool);
      return work({ execute });
    },
    poolName: 'LOW',
    reportPoolName: 'HIGH',
  });
  return { db, statements, transactions };
}

test('with a date range the list joins the saved adjustment for exactly that range', () => {
  const { sql, countSql, b } = buildPayrollSql(attendanceTables(), {
    search: '',
    filters: { empNo: '100', fromDate: '2026-01-01', toDate: '2026-01-31' },
  });
  const text = norm(sql);
  assert.ok(text.includes('LEFT JOIN XX_DIGI_ATT_PYRL_FILE_ADJ adj ON adj.EMP_NO = b.EMP_NO'));
  assert.ok(text.includes("TRUNC(adj.FROM_DATE) = TO_DATE(:b3, 'YYYY-MM-DD')"));
  assert.ok(norm(countSql).startsWith('SELECT COUNT(1) AS TOTAL FROM ( SELECT a.EMP_NO'));
  assert.deepEqual(b.binds, {
    b0: '100',
    b1: '2026-01-01',
    b2: '2026-01-31',
    b3: '2026-01-01',
    b4: '2026-01-31',
  });
});

test('without a full range there is no adjustment join (CI3 "no date range" branch)', () => {
  const { sql } = buildPayrollSql(attendanceTables('XXZP'), {
    search: '',
    filters: { fromDate: '2026-01-01' },
  });
  assert.doesNotMatch(sql, /PYRL_FILE_ADJ/);
  assert.match(sql, /FROM XXZP\.XX_DIGI_ATT_ATT_SHEET a/);
});

test('list pages on LOW, export on HIGH; values stay Oracle text (".5")', async () => {
  const { db, statements } = scriptedDb((sql) =>
    sql.startsWith('SELECT COUNT')
      ? [{ TOTAL: 1 }]
      : [
          {
            EMP_NO: '100',
            EMP_NAME: 'Ali',
            LATE: '0',
            EARLY: '5',
            TOT_DELAY: '5',
            OVERTIME_HRS: '.5',
            ABSENCE_WO: '0',
          },
        ],
  );
  const repo = payrollRepository(db);
  const page = await repo.list({ page: 2, limit: 10, search: '', filters: {} });
  assert.equal(page.items[0].overtimeHrs, '.5');
  assert.equal(page.pagination.total, 1);
  assert.ok(statements.every((s) => s.pool === 'LOW'));
  statements.length = 0;
  await repo.exportRows({ search: '', filters: {} });
  assert.deepEqual(
    statements.map((s) => s.pool),
    ['HIGH'],
  );
});

test('saveAdjustment MERGEs one row with binds inside a LOW transaction', async () => {
  const { db, statements, transactions } = scriptedDb();
  await payrollRepository(db).saveAdjustment({
    empNo: '100',
    empName: "x'; DROP TABLE y; --",
    fromDate: '2026-01-01',
    toDate: '2026-01-31',
    late: '1',
    early: '2',
    totDelay: '3',
    overtimeHrs: '4.5',
    absenceWo: '0',
  });
  assert.deepEqual(transactions, ['LOW']);
  const merge = statements.find((s) => s.sql.includes('MERGE INTO XX_DIGI_ATT_PYRL_FILE_ADJ'));
  assert.equal(merge.binds.empName, "x'; DROP TABLE y; --");
  assert.doesNotMatch(merge.sql, /DROP/);
});

/* ------------------------------ routes ------------------------------ */

function appWith(payroll, keys) {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/v1/attendance',
    createAttendanceRouter({
      services: { payroll, dashboard: { load: async () => ({}) } },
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

const fakePayroll = () => {
  const saved = [];
  return {
    saved,
    list: async () => ({ items: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 1 } }),
    exportRows: async () => [
      {
        empNo: '100',
        empName: 'Ali',
        late: '0',
        early: '5',
        totDelay: '5',
        overtimeHrs: '.5',
        absenceWo: '0',
      },
    ],
    saveAdjustment: async (input) => {
      saved.push(input);
    },
  };
};
const ADJUST = 'ATTENDANCE.PAYROLL_FILE:ADJUST';
const adjustment = {
  empNo: ' 100 ',
  empName: 'Ali',
  fromDate: '2026-01-01',
  toDate: '2026-01-31',
  late: '1.25',
  early: '0',
  totDelay: '1.25',
  overtimeHrs: '2',
  absenceWo: '1',
  extra: 'stripped',
};
const post = (app, body) =>
  request(app).post('/api/v1/attendance/payroll-file/adjustment').set(CSRF_HEADER, 't').send(body);

test('adjustment: ADJUST permission, CSRF, trimmed values, unknown keys stripped', async () => {
  const payroll = fakePayroll();
  await post(appWith(payroll, []), adjustment).expect(403);
  await request(appWith(payroll, [ADJUST]))
    .post('/api/v1/attendance/payroll-file/adjustment')
    .send(adjustment)
    .expect(403);
  const res = await post(appWith(payroll, [ADJUST]), adjustment).expect(200);
  assert.equal(res.body.data.message, 'Payroll adjustment saved successfully.');
  assert.equal(payroll.saved[0].empNo, '100');
  assert.equal(payroll.saved[0].extra, undefined);
});

test('adjustment validation uses the CI3 messages', async () => {
  const app = appWith(fakePayroll(), [ADJUST]);
  const messages = async (body) =>
    (await post(app, body).expect(400)).body.error.details.map((d) => d.message);
  assert.deepEqual(await messages({ ...adjustment, late: '-1', absenceWo: '1.5', empNo: '' }), [
    'Employee Number is required.',
    'Late must be a valid number.',
    'Absence WO must be a whole number.',
  ]);
  assert.deepEqual(await messages({ ...adjustment, fromDate: '2026-02-01' }), [
    'To Date must be on or after From Date.',
  ]);
  assert.deepEqual(await messages({ ...adjustment, toDate: 'x' }), ['Valid To Date is required.']);
});

test('payroll export: CI3 columns, values as the list returned them', async () => {
  const res = await request(
    appWith(fakePayroll(), ['ATTENDANCE.PAYROLL_FILE:VIEW', 'ATTENDANCE.PAYROLL_FILE:EXPORT']),
  )
    .post('/api/v1/attendance/payroll-file/export')
    .set(CSRF_HEADER, 't')
    .send({ filters: { fromDate: '2026-01-01', toDate: '2026-01-31' } })
    .expect(200);
  assert.equal(
    res.text,
    '"Emp No","Emp Name",Late,Early,"Total Delay","Overtime Hours","Absence WO"\n100,Ali,0,5,5,.5,0\n',
  );
});
