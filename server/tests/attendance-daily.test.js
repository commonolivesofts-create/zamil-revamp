import assert from 'node:assert/strict';
import test from 'node:test';

import express from 'express';
import request from 'supertest';

import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createAttendanceRouter } from '../src/modules/attendance/attendance.routes.js';
import { createAttendanceDb } from '../src/modules/attendance/data/attendance.db.js';
import {
  dailyAttendanceRepository,
  dailyAttendanceSql,
} from '../src/modules/attendance/data/dailyAttendance.repository.js';
import { ebsSource, isMissingMirror } from '../src/modules/attendance/data/ebsSource.js';
import { managerRepository } from '../src/modules/attendance/data/manager.repository.js';
import {
  DAILY_ATTENDANCE_UNAVAILABLE_MESSAGE,
  resolveDailyAttendanceQuery,
} from '../src/modules/attendance/routes/dailyAttendance.routes.js';
import { EBS_UNAVAILABLE_MESSAGE } from '../src/modules/attendance/routes/manager.routes.js';

const HUB = 'ATTENDANCE.HUB:VIEW';
const VIEW = 'ATTENDANCE.DAILY_ATTENDANCE:VIEW';
const EXPORT = 'ATTENDANCE.DAILY_ATTENDANCE:EXPORT';
const ROW = {
  empNo: '100',
  empName: 'Ali Khan',
  attDateDisplay: '21-NOV-2026',
  punchIn: '07:00:00',
  punchOut: '16:00:00',
  workTime: '9',
};

/** An Oracle-shaped "table or view does not exist" (the mirror is not created on TEST yet). */
const missingTable = () =>
  Object.assign(new Error('ORA-00942: table or view does not exist'), {
    code: 'ORA-00942',
    errorNum: 942,
  });

function fakeDaily(overrides = {}) {
  const calls = [];
  const daily = {
    summary: async (query) => {
      calls.push(['summary', query]);
      return { checkedIn: 2, missingPunch: 1, scheduled: 5 };
    },
    page: async (query, page, limit) => {
      calls.push(['page', query, page, limit]);
      return [ROW];
    },
    all: async (query) => {
      calls.push(['all', query]);
      return [ROW];
    },
    ...overrides,
  };
  return { daily, calls };
}

function appWith(services, { keys = [HUB, VIEW, EXPORT] } = {}) {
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

const post = (app, path, body) =>
  request(app).post(`/api/v1/attendance${path}`).set(CSRF_HEADER, 't').send(body);

/** A db whose connection records every statement and answers with `rowsFor(sql)`. */
function recordingDb(rowsFor = () => []) {
  const statements = [];
  const db = createAttendanceDb({
    withConnection: async (pool, work) =>
      work({
        execute: async (sql, binds) => {
          statements.push({ pool, sql, binds });
          return { rows: rowsFor(sql) };
        },
      }),
    schema: 'ATT',
    poolName: 'LOW',
    reportPoolName: 'HIGH',
  });
  return { db, statements };
}

/* ------------------------------ SQL ------------------------------ */

test('dailyAttendanceSql: ADW mirror names only, binds, literal search', () => {
  const { sql, binds } = dailyAttendanceSql(ebsSource('adw', 'ATT'), {
    fromDate: '2026-11-01',
    toDate: '2026-11-02',
    search: "50%_'x",
  });
  for (const table of [
    'ATT.XX_EBS_ICLOCK_TRANSACTION',
    'ATT.XX_EBS_PERSONNEL_EMPLOYEE',
    'ATT.XX_EBS_ATT_PAYLOADBASE',
  ]) {
    assert.ok(sql.includes(table), table);
  }
  assert.doesNotMatch(sql, /ZPI\.|50%|'x/);
  assert.deepEqual(binds, {
    fromDate: '2026-11-01',
    toDate: '2026-11-02',
    searchLike: "%50\\%\\_'x%",
    searchExact: "50%_'x",
  });
  assert.match(sql, /ORDER BY TDATE ASC, EMP_CODE ASC/);
  const plain = dailyAttendanceSql(ebsSource('adw'), {
    fromDate: '2026-11-01',
    toDate: '2026-11-01',
    search: '',
  });
  assert.deepEqual(Object.keys(plain.binds), ['fromDate', 'toDate']);
  assert.doesNotMatch(plain.sql, /:search/);
});

test('dailyAttendanceRepository: list on LOW (summary + timetable count + page), export on HIGH', async () => {
  const { db, statements } = recordingDb((sql) => {
    if (sql.includes('CHECKED_IN')) return [{ CHECKED_IN: 3, MISSING_PUNCH: 1 }];
    if (sql.includes('COUNT(DISTINCT EMP_CODE)')) return [{ CNT: 7 }];
    return [
      {
        EMP_NO: ' 100 ',
        EMP_NAME: 'Ali Khan',
        ATT_DATE_DISPLAY: '21-NOV-2026',
        PUNCH_IN: '07:00:00',
        PUNCH_OUT: '16:00:00',
        WORK_TIME: '9',
      },
    ];
  });
  const repo = dailyAttendanceRepository(db, ebsSource('adw', 'ATT'));
  const query = { fromDate: '2026-11-21', toDate: '2026-11-21', search: '' };

  assert.deepEqual(await repo.summary(query), { checkedIn: 3, missingPunch: 1, scheduled: 7 });
  assert.match(statements[1].sql, /ATT\.XX_EBS_XX_TIMETABLE/);
  assert.deepEqual(await repo.page(query, 2, 15), [ROW]);
  const page = statements.at(-1);
  assert.match(page.sql, /OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY/);
  assert.deepEqual(
    { offset: page.binds.offset, limit: page.binds.limit },
    { offset: 15, limit: 15 },
  );
  assert.ok(statements.every((s) => s.pool === 'LOW'));

  await repo.all(query);
  assert.equal(statements.at(-1).pool, 'HIGH');
  for (const s of statements) assert.doesNotMatch(s.sql, /ZPI\.|INSERT|UPDATE|DELETE|MERGE/);
});

/* ------------------------------ routes ------------------------------ */

test('resolveDailyAttendanceQuery: CI3 defaults (today; To = From) and reversed range refused', () => {
  const now = new Date(2026, 11, 24, 9);
  assert.deepEqual(resolveDailyAttendanceQuery({}, 'x', now), {
    fromDate: '2026-12-24',
    toDate: '2026-12-24',
    search: '',
  });
  assert.equal(
    resolveDailyAttendanceQuery({ fromDate: '2026-12-01' }, 'x', now).toDate,
    '2026-12-01',
  );
  assert.throws(
    () => resolveDailyAttendanceQuery({ fromDate: '2026-12-02', toDate: '2026-12-01' }, 'bad', now),
    (error) => error.statusCode === 400 && error.message === 'bad',
  );
});

test('POST /daily-attendance/list: CI3 summary, page, Joi validation and reversed-range message', async () => {
  const { daily, calls } = fakeDaily();
  const app = appWith({ dailyAttendance: daily });
  const res = await post(app, '/daily-attendance/list', {
    page: 2,
    filters: { fromDate: '2026-11-21', toDate: '2026-11-21', search: ' Ali ', extra: 'x' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers['cache-control'], 'no-store');
  const data = res.body.data;
  assert.deepEqual(data.summary, {
    scheduledEmployees: 5,
    checkedIn: 2,
    onTime: 2,
    late: 0,
    totalLateMinutes: 0,
    notCheckedIn: 3,
    absent: 0,
    missingPunch: 1,
    approvedLeave: 0,
    weekend: 0,
    occasion: 0,
  });
  assert.deepEqual(data.items, [ROW]);
  assert.deepEqual(data.pagination, { page: 2, limit: 15, total: 2, totalPages: 1 });
  assert.equal(data.ebsAvailable, true);
  assert.deepEqual(calls.find((c) => c[0] === 'page').slice(1), [
    { fromDate: '2026-11-21', toDate: '2026-11-21', search: 'Ali' },
    2,
    15,
  ]);

  const reversed = await post(app, '/daily-attendance/list', {
    filters: { fromDate: '2026-11-22', toDate: '2026-11-21' },
  });
  assert.equal(reversed.status, 400);
  assert.equal(reversed.body.error.message, 'From date must be less than or equal to To date.');

  const invalid = await post(app, '/daily-attendance/list', {
    limit: 1000,
    filters: { fromDate: '2026-02-30' },
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'VALIDATION');
});

test('daily attendance: HUB + DAILY_ATTENDANCE:VIEW to list, + :EXPORT to export, CSRF on POST', async () => {
  const { daily, calls } = fakeDaily();
  const services = { dailyAttendance: daily };
  assert.equal(
    (await post(appWith(services, { keys: [HUB] }), '/daily-attendance/list', {})).status,
    403,
  );
  assert.equal(
    (await post(appWith(services, { keys: [VIEW] }), '/daily-attendance/list', {})).status,
    403,
  );
  assert.equal(
    (await post(appWith(services, { keys: [HUB, VIEW] }), '/daily-attendance/export', {})).status,
    403,
  );
  const noCsrf = await request(appWith(services))
    .post('/api/v1/attendance/daily-attendance/list')
    .send({});
  assert.equal(noCsrf.status, 403);
  assert.equal(calls.length, 0);
});

test('POST /daily-attendance/export: CI3 BOM, columns and file name; header-only when empty', async () => {
  const { daily } = fakeDaily({ all: async () => [] });
  const res = await post(appWith({ dailyAttendance: daily }), '/daily-attendance/export', {
    filters: { fromDate: '2026-11-01', toDate: '2026-11-21' },
  });
  assert.equal(res.status, 200);
  assert.match(res.headers['content-disposition'], /daily_attendance_20261101_to_20261121\.csv/);
  assert.equal(res.text, '\uFEFF"Employee ID","First Name",Date,"First Punch","Last Punch"\n');

  const withRows = await post(
    appWith({
      dailyAttendance: fakeDaily({ all: async () => [{ ...ROW, empName: '=cmd' }] }).daily,
    }),
    '/daily-attendance/export',
    { filters: { fromDate: '2026-11-21' } },
  );
  assert.match(
    withRows.headers['content-disposition'],
    /daily_attendance_20261121_to_20261121\.csv/,
  );
  assert.match(withRows.text, /\n100,'=cmd,21-NOV-2026,07:00:00,16:00:00\n$/);

  const reversed = await post(appWith({ dailyAttendance: daily }), '/daily-attendance/export', {
    filters: { fromDate: '2026-11-22', toDate: '2026-11-21' },
  });
  assert.equal(reversed.status, 400);
  assert.equal(reversed.body.error.message, 'From date cannot be greater than To date.');
});

test('missing ADW mirror (ORA-00942): list says ebsAvailable:false, export is a clear 503, never a 500', async () => {
  assert.equal(isMissingMirror(missingTable()), true);
  assert.equal(isMissingMirror(new Error('x', { cause: missingTable() })), true);
  assert.equal(isMissingMirror(new Error('ORA-00904')), false);

  // Through the real repository: the db fails like TEST ADW does today.
  const { db } = recordingDb();
  const failing = {
    ...db,
    query: async () => {
      throw missingTable();
    },
  };
  const app = appWith({ dailyAttendance: dailyAttendanceRepository(failing, ebsSource('adw')) });

  const list = await post(app, '/daily-attendance/list', { filters: { fromDate: '2026-11-21' } });
  assert.equal(list.status, 200);
  assert.equal(list.body.data.ebsAvailable, false);
  assert.equal(list.body.data.ebsMessage, DAILY_ATTENDANCE_UNAVAILABLE_MESSAGE);
  assert.deepEqual(list.body.data.items, []);
  assert.equal(list.body.data.summary.checkedIn, 0);
  assert.equal(list.body.data.pagination.total, 0);
  assert.doesNotMatch(JSON.stringify(list.body), /ORA-|XX_EBS_/);

  const exp = await post(app, '/daily-attendance/export', { filters: {} });
  assert.equal(exp.status, 503);
  assert.equal(exp.body.error.code, 'EBS_MIRROR_UNAVAILABLE');
  assert.equal(exp.body.error.message, DAILY_ATTENDANCE_UNAVAILABLE_MESSAGE);
  assert.doesNotMatch(JSON.stringify(exp.body), /ORA-|XX_EBS_/);

  // Any other database failure is not hidden as "mirror missing".
  const broken = appWith({
    dailyAttendance: fakeDaily({
      summary: async () => {
        throw new Error('boom');
      },
    }).daily,
  });
  const other = await post(broken, '/daily-attendance/list', {});
  assert.equal(other.status, 500);
  assert.doesNotMatch(JSON.stringify(other.body), /boom/);
});

test('manager view team punches: read from the mirror, ORA-00942 keeps the ADW part (ebsAvailable:false)', async () => {
  const statements = [];
  const db = createAttendanceDb({
    withConnection: async (pool, work) =>
      work({
        execute: async (sql, binds) => {
          statements.push({ sql, binds });
          if (sql.includes('XX_EBS_')) throw missingTable();
          if (sql.includes('JOB_TITLE'))
            return { rows: [{ EMP_NO: '2001', FULL_NAME: 'Ali', JOB_TITLE: 'Clerk' }] };
          return { rows: [] };
        },
      }),
  });
  const manager = managerRepository(db, ebsSource('adw'));
  const res = await request(appWith({ manager }, { keys: [HUB] })).get(
    '/api/v1/attendance/manager',
  );
  assert.equal(res.status, 200);
  assert.equal(res.body.data.ebsAvailable, false);
  assert.equal(res.body.data.ebsMessage, EBS_UNAVAILABLE_MESSAGE);
  assert.equal(res.body.data.summary.teamSize, 1);
  const ebsReads = statements.filter((s) => s.sql.includes('XX_EBS_'));
  assert.ok(ebsReads.some((s) => /XX_EBS_ICLOCK_TRANSACTION/.test(s.sql)));
  assert.ok(ebsReads.some((s) => /XX_EBS_ATT_PAYLOADBASE/.test(s.sql)));
  assert.ok(statements.every((s) => !/ZPI\./.test(s.sql)));
});
