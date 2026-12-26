import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import request from 'supertest';
import {
  OVERTIME_REGISTER_RESOURCE,
  overtimeRegisterRoutes,
} from '../src/modules/production-planning/overtime-register/overtimeRegister.routes.js';
import { MONTHS } from '../src/modules/production-planning/overtime-register/overtimeRegister.repository.js';

function fixture(results) {
  const calls = [];
  const permissions = [];
  const connection = {
    async execute(sql, binds) {
      calls.push({ sql, binds });
      const next = results.shift();
      if (next instanceof Error) throw next;
      return { rows: next ?? [] };
    },
  };
  const app = express();
  app.use(
    overtimeRegisterRoutes({
      authenticate(req, _res, next) {
        req.auth = { userId: '1' };
        next();
      },
      authorize(resource, action) {
        permissions.push(`${resource}:${action}`);
        return (_req, _res, next) => next();
      },
      db: { withConnection: (_pool, read) => read(connection) },
    }),
  );
  app.use((error, _req, res, _next) =>
    res.status(error.statusCode || 500).json({ code: error.code, message: error.message }),
  );
  return { api: request(app), calls, permissions };
}

const missingView = () =>
  Object.assign(new Error('ORA-00942: table or view does not exist'), { errorNum: 942 });

const sourceRow = {
  ORGANIZATION_NAME: 'Org A',
  YER: '2026',
  PAYROLL_NAME: 'P1',
  EMPLOYEE_NUMBER: '1001',
  FULL_NAME: 'Test Employee',
  BASIC: 1000,
  CC: '100',
  ...Object.fromEntries(
    MONTHS.flatMap((m, i) => [
      [`${m}_HOURS`, i],
      [`${m}_PAY_VALUE`, i * 10],
    ]),
  ),
};

test('every route requires the VIEW permission of its own payroll resource', () => {
  const { permissions } = fixture([]);
  assert.equal(OVERTIME_REGISTER_RESOURCE, 'PRODUCTION_PLANNING.OVERTIME_REGISTER');
  assert.deepEqual(permissions, ['PRODUCTION_PLANNING.OVERTIME_REGISTER:VIEW']);
});

test('report binds every filter, totals the whole set and maps 12 months', async () => {
  const totals = {
    TOTAL: 30,
    BASIC: 12345.678,
    ...Object.fromEntries(MONTHS.map((m) => [m, 1.005])),
  };
  const { api, calls } = fixture([[totals], [sourceRow]]);
  const response = await api
    .get('/?payroll=P1&employeeNumber=1001&year=2026&page=2&limit=10')
    .expect(200);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.deepEqual(calls[0].binds, { year: '2026', payroll: 'P1', employeeNumber: '1001' });
  assert.match(calls[0].sql, /SUM\(BASIC\)/);
  assert.doesNotMatch(calls[0].sql, /OFFSET/);
  assert.deepEqual(calls[1].binds, {
    year: '2026',
    payroll: 'P1',
    employeeNumber: '1001',
    offset: 10,
    limit: 10,
  });
  for (const { sql } of calls) assert.doesNotMatch(sql, /P1|1001|2026/);
  const { rows, totals: footer } = response.body.data;
  assert.equal(response.body.pagination.total, 30);
  assert.equal(footer.basic, 12345.68);
  assert.deepEqual(Object.keys(footer.payValues), [...MONTHS]);
  assert.equal(rows[0].fullName, 'Test Employee');
  assert.equal(rows[0].months.length, 12);
  assert.deepEqual(rows[0].months[11], { month: 'DEC', hours: 11, payValue: 110 });
  assert.equal(rows[0].costCenter, '100');
});

test('all payrolls and employees bind null and an empty result skips the row query', async () => {
  const { api, calls } = fixture([[{ TOTAL: 0, BASIC: null }]]);
  const response = await api.get('/?year=2026').expect(200);
  assert.deepEqual(calls[0].binds, { year: '2026', payroll: null, employeeNumber: null });
  assert.equal(calls.length, 1);
  assert.deepEqual(response.body.data.rows, []);
  assert.equal(response.body.data.totals.payValues.JAN, 0);
});

test('a missing source view is reported as 503 REPORT_SOURCE_UNAVAILABLE', async () => {
  const report = fixture([missingView()]);
  const res = await report.api.get('/?year=2026').expect(503);
  assert.equal(res.body.code, 'REPORT_SOURCE_UNAVAILABLE');
  assert.match(res.body.message, /source view is not available/);
  const filters = fixture([
    Object.assign(new Error('ORA-04043: object does not exist'), { errorNum: 4043 }),
  ]);
  assert.equal(
    (await filters.api.get('/filters').expect(503)).body.code,
    'REPORT_SOURCE_UNAVAILABLE',
  );
  const other = fixture([Object.assign(new Error('ORA-12170'), { errorNum: 12170 })]);
  await other.api.get('/?year=2026').expect(500);
});

test('filters list distinct payrolls and years', async () => {
  const { api } = fixture([[{ NAME: 'P1' }, { NAME: 'P2' }], [{ YER: '2026' }]]);
  const response = await api.get('/filters').expect(200);
  assert.deepEqual(response.body.data, { payrolls: ['P1', 'P2'], years: ['2026'] });
});

test('employee picker searches active employees with a bound, escaped pattern', async () => {
  const { api, calls } = fixture([[{ employeeNumber: '1001', name: 'Test Employee' }]]);
  await api.get('/employees?q=10%25').expect(200);
  assert.deepEqual(calls[0].binds, { pattern: '%10\\%%' });
  assert.match(calls[0].sql, /current_emp_flag = 'Y'/);
  assert.match(calls[0].sql, /FETCH FIRST 25 ROWS ONLY/);
});

test('invalid filters are rejected before any query', async () => {
  const { api, calls } = fixture([]);
  await api.get('/').expect(400);
  await api.get('/?year=26x').expect(400);
  await api.get('/?year=1800').expect(400);
  await api.get('/?year=2026&employeeNumber=1%27%20OR%201%3D1').expect(400);
  await api.get('/?year=2026&payroll=%3Bdrop').expect(400);
  await api.get('/?year=2026&limit=501').expect(400);
  await api.get('/?year=2026&division=AAP').expect(400);
  await api.get('/filters?x=1').expect(400);
  assert.equal(calls.length, 0);
});
