import assert from 'node:assert/strict';
import test from 'node:test';

import express from 'express';
import request from 'supertest';

import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createAttendanceRouter } from '../src/modules/attendance/attendance.routes.js';
import { createAttendanceDb } from '../src/modules/attendance/data/attendance.db.js';
import { leaveRequestsRepository } from '../src/modules/attendance/data/leaveRequests.repository.js';
import {
  payrollPeriodContaining,
  payrollPeriodEndingThisMonth,
} from '../src/modules/attendance/domain/payrollPeriod.js';

const VIEW = 'ATTENDANCE.LEAVE_REQUESTS:VIEW';
const HUB = 'ATTENDANCE.HUB:VIEW';

function scriptedDb(answer = () => []) {
  const statements = [];
  const db = createAttendanceDb({
    withConnection: async (pool, work) =>
      work({
        execute: async (sql, binds) => {
          statements.push({ pool, sql, binds });
          return { rows: answer({ sql, binds }) };
        },
      }),
    poolName: 'LOW',
    reportPoolName: 'HIGH',
  });
  return { db, statements };
}

function appWith(services, keys) {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/v1/attendance',
    createAttendanceRouter({
      services,
      authenticate: (req, _res, next) => {
        req.auth = { userId: 'u1', employeeNumber: '1001', csrfToken: 't' };
        next();
      },
      authorize: (resource, action) => (_req, _res, next) =>
        keys.includes(`${resource}:${action}`)
          ? next()
          : next(Object.assign(new Error('no'), { status: 403 })),
      auditService: { recordIndependently: async () => undefined },
    }),
  );
  app.use(errorHandler);
  return app;
}

const answer = ({ sql }) => {
  if (sql.includes('MAX_DATE')) return [{ MAX_DATE: '2026-11-18' }];
  if (sql.includes('APPROVED,')) return [{ APPROVED: 2, PENDING: 1, DENIED: 0, TOTAL: 3 }];
  return [
    {
      EMP_NAME: ' Ali ',
      LEAVE_TYPE: 'Annual',
      LEAVE_START_DATE: '01-11-26',
      LEAVE_END_DATE: '03-11-26',
      TOTAL_DAYS: '.5',
      APPROVAL_STATUS: 'AWAITING',
    },
  ];
};

test('payroll periods: containing vs ending this month', () => {
  assert.deepEqual(payrollPeriodContaining(new Date(2026, 10, 20)), {
    from: '2026-10-21',
    to: '2026-11-20',
  });
  assert.deepEqual(payrollPeriodContaining(new Date(2026, 11, 25)), {
    from: '2026-12-21',
    to: '2027-01-20',
  });
  assert.deepEqual(payrollPeriodEndingThisMonth(new Date(2026, 0, 3)), {
    from: '2025-12-21',
    to: '2026-01-20',
  });
});

test('leave repository: binds only, LOW pool, tolerant dates, one summary scan', async () => {
  const { db, statements } = scriptedDb(answer);
  const leave = leaveRequestsRepository(db);
  const summary = await leave.summary('2026-10-21', '2026-11-20');
  const rows = await leave.page('2026-10-21', '2026-11-20', 2, 10);
  assert.deepEqual(summary, { approved: 2, pending: 1, denied: 0, total: 3 });
  assert.deepEqual(rows[0], {
    empName: 'Ali',
    leaveType: 'Annual',
    leaveStartDate: '01-11-26',
    leaveEndDate: '03-11-26',
    totalDays: '.5',
    approvalStatus: 'AWAITING',
  });
  for (const s of statements) {
    assert.equal(s.pool, 'LOW');
    assert.match(s.sql, /DEFAULT NULL ON CONVERSION ERROR/);
    assert.doesNotMatch(s.sql, /2026-/);
  }
  assert.deepEqual(statements[1].binds, {
    fromDate: '2026-10-21',
    toDate: '2026-11-20',
    offset: 10,
    limit: 10,
  });
});

test('GET /leave-requests/defaults: period ending on the latest processed day', async () => {
  const { db } = scriptedDb(answer);
  const app = appWith({ leave: leaveRequestsRepository(db) }, [HUB, VIEW]);
  const res = await request(app).get('/api/v1/attendance/leave-requests/defaults');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data, { fromDate: '2026-10-21', toDate: '2026-11-18' });
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('POST /leave-requests/list: page, summary, labels and pagination', async () => {
  const { db } = scriptedDb(answer);
  const app = appWith({ leave: leaveRequestsRepository(db) }, [HUB, VIEW]);
  const res = await request(app)
    .post('/api/v1/attendance/leave-requests/list')
    .set(CSRF_HEADER, 't')
    .send({ page: 1, limit: 10, filters: { fromDate: '2026-10-21', toDate: '2026-11-20' } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data.period, {
    fromDate: '2026-10-21',
    toDate: '2026-11-20',
    fromLabel: '21 Oct 2026',
    toLabel: '20 Nov 2026',
  });
  assert.equal(res.body.data.summary.total, 3);
  assert.deepEqual(res.body.data.pagination, { page: 1, limit: 10, total: 3, totalPages: 1 });
  assert.equal(res.body.data.items.length, 1);
});

test('POST /leave-requests/list: no dates = the payroll period containing today', async () => {
  const { db, statements } = scriptedDb(answer);
  const app = appWith({ leave: leaveRequestsRepository(db) }, [HUB, VIEW]);
  const res = await request(app)
    .post('/api/v1/attendance/leave-requests/list')
    .set(CSRF_HEADER, 't')
    .send({});
  assert.equal(res.status, 200);
  const expected = payrollPeriodContaining(new Date());
  assert.equal(statements[0].binds.fromDate, expected.from);
  assert.equal(statements[0].binds.toDate, expected.to);
});

test('POST /leave-requests/list: bad dates, reversed range, missing CSRF, missing key', async () => {
  const { db, statements } = scriptedDb(answer);
  const leave = leaveRequestsRepository(db);
  const app = appWith({ leave }, [HUB, VIEW]);
  const list = (body) =>
    request(app).post('/api/v1/attendance/leave-requests/list').set(CSRF_HEADER, 't').send(body);
  assert.equal((await list({ filters: { fromDate: '2026-02-30' } })).status, 400);
  const reversed = await list({ filters: { fromDate: '2026-11-20', toDate: '2026-10-21' } });
  assert.equal(reversed.status, 400);
  assert.match(reversed.body.error.message, /From Date cannot be greater/);
  assert.equal((await list({ limit: 1000 })).status, 400);
  assert.equal(
    (await request(app).post('/api/v1/attendance/leave-requests/list').send({})).status,
    403,
  );
  assert.equal(statements.length, 0);

  const hubOnly = appWith({ leave }, [HUB]);
  assert.equal(
    (await request(hubOnly).get('/api/v1/attendance/leave-requests/defaults')).status,
    403,
  );
  const noHub = appWith({ leave }, [VIEW]);
  assert.equal(
    (await request(noHub).get('/api/v1/attendance/leave-requests/defaults')).status,
    403,
  );
});
