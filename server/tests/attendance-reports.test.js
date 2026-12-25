import assert from 'node:assert/strict';
import test from 'node:test';

import express from 'express';
import request from 'supertest';

import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { PERMISSIONS } from '../src/modules/attendance/attendance.constants.js';
import { createAttendanceRouter } from '../src/modules/attendance/attendance.routes.js';
import { absenceListSpec } from '../src/modules/attendance/data/absences.repository.js';
import { alertsRepository } from '../src/modules/attendance/data/alerts.repository.js';
import { createAttendanceDb } from '../src/modules/attendance/data/attendance.db.js';
import {
  cachedDashboardRepository,
  dashboardRepository,
  departmentHeadcount,
  normalizeEmpNo,
  periodEndingOn,
} from '../src/modules/attendance/data/dashboard.repository.js';
import { employeeListSpec } from '../src/modules/attendance/data/employees.repository.js';
import { buildExportSql, buildListSql } from '../src/modules/attendance/data/sql.js';
import { timesheetRepository } from '../src/modules/attendance/data/timesheet.repository.js';
import { attendanceTables } from '../src/modules/attendance/data/tables.js';
import { resolveAlertFilters } from '../src/modules/attendance/routes/alerts.routes.js';
import { csvCell } from '../src/modules/attendance/routes/report.js';

const norm = (sql) => sql.replace(/\s+/g, ' ').trim();
const tables = attendanceTables();

/** A db on a scripted connection that records every statement and its pool. */
function scriptedDb(answer = () => [], schema = null) {
  const statements = [];
  const db = createAttendanceDb({
    withConnection: async (pool, work) =>
      work({
        execute: async (sql, binds) => {
          statements.push({ pool, sql, binds });
          return { rows: answer({ sql, binds }) };
        },
      }),
    schema,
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
        req.auth = { userId: 'u1', csrfToken: 't' };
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

/* ------------------------------ sql (db/sql.test.ts) ------------------------------ */

test('buildListSql (employees): current employees only, paging with binds', () => {
  const { countSql, countBinds, listSql, listBinds } = buildListSql(employeeListSpec(tables), {
    page: 3,
    limit: 25,
    search: '',
    filters: {},
  });
  assert.equal(
    norm(countSql),
    "SELECT COUNT(1) AS TOTAL FROM XX_DIGI_EMP_MASTER d WHERE d.CURRENT_EMP_FLAG = 'Y'",
  );
  assert.deepEqual(countBinds, {});
  assert.match(
    norm(listSql),
    /ORDER BY d\.HEADER_ID DESC, d\.EMPLOYEE_NUMBER OFFSET :b0 ROWS FETCH NEXT :b1 ROWS ONLY$/,
  );
  assert.deepEqual(listBinds, { b0: 50, b1: 25 });
});

test('buildListSql binds filters and search case-insensitively, escaping LIKE wildcards', () => {
  const { countSql, countBinds } = buildListSql(employeeListSpec(tables), {
    page: 1,
    limit: 10,
    search: 'ali',
    filters: { department: 'it_ops', joiningDate: '2024-03-01' },
  });
  assert.ok(norm(countSql).includes("UPPER(d.DEPARTMENT) LIKE :b0 ESCAPE '\\'"));
  assert.ok(
    norm(countSql).includes(
      "(d.JOINING_DATE >= TO_DATE(:b1, 'YYYY-MM-DD') AND d.JOINING_DATE < TO_DATE(:b1, 'YYYY-MM-DD') + 1)",
    ),
  );
  assert.equal(countBinds.b0, '%IT\\_OPS%');
  assert.equal(countBinds.b1, '2024-03-01');
  assert.equal(Object.keys(countBinds).length, 8);
  assert.equal(countBinds.b2, '%ALI%');
});

test('buildListSql never puts values in the SQL text and ignores filter keys outside the allow-list', () => {
  const { listSql, listBinds } = buildListSql(employeeListSpec(tables), {
    page: 1,
    limit: 10,
    search: "x' OR '1'='1",
    filters: { fullName: "'; DROP TABLE x; --", 'd.SALARY': '1', constructor: 'x' },
  });
  assert.doesNotMatch(listSql, /DROP|'1'='1|SALARY/);
  assert.ok(Object.values(listBinds).includes("%'; DROP TABLE X; --%"));
});

test('employee spec is schema-qualified from ATTENDANCE_DB_SCHEMA', () => {
  const { countSql } = buildListSql(employeeListSpec(attendanceTables('XXZP')), {
    page: 1,
    limit: 10,
    search: '',
    filters: {},
  });
  assert.match(countSql, /FROM XXZP\.XX_DIGI_EMP_MASTER d/);
});

test('absence spec parses stored DD-MM-YY dates safely for range filters and ordering', () => {
  const { countSql, countBinds, listSql } = buildListSql(absenceListSpec(tables), {
    page: 1,
    limit: 10,
    search: '',
    filters: { leaveFrom: '2026-10-21', leaveTo: '2026-11-20', empNo: '10' },
  });
  const sql = norm(countSql);
  assert.ok(sql.includes("a.EMP_NO LIKE :b0 ESCAPE '\\'"));
  assert.ok(
    sql.includes(
      "TO_DATE(TRIM(a.LEAVE_END_DATE) DEFAULT NULL ON CONVERSION ERROR, 'DD-MM-RR') >= TO_DATE(:b1, 'YYYY-MM-DD')",
    ),
  );
  assert.ok(
    sql.includes(
      "TO_DATE(TRIM(a.LEAVE_START_DATE) DEFAULT NULL ON CONVERSION ERROR, 'DD-MM-RR') <= TO_DATE(:b2, 'YYYY-MM-DD')",
    ),
  );
  assert.deepEqual(countBinds, { b0: '%10%', b1: '2026-10-21', b2: '2026-11-20' });
  assert.ok(norm(listSql).includes('DESC NULLS LAST, a.EMP_NO'));
});

test('buildExportSql exports every matching row in list order (no limit, as CI3)', () => {
  const { sql, binds } = buildExportSql(absenceListSpec(tables), { search: '', filters: {} });
  assert.match(norm(sql), /ORDER BY .* a\.EMP_NO$/);
  assert.doesNotMatch(sql, /OFFSET|FETCH/);
  assert.deepEqual(binds, {});
});

/* ------------------------------ CSV cells ------------------------------ */

test('csvCell: fputcsv quoting and formula injection guard', () => {
  assert.equal(csvCell(null), '');
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('a b'), '"a b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  for (const lead of ['=', '+', '-', '@', '\t', '\r', '\n']) {
    assert.ok(csvCell(`${lead}1+1`).replace(/^"/, '').startsWith(`'${lead}`), JSON.stringify(lead));
  }
  assert.equal(csvCell(-5), '-5', 'real numbers stay numbers');
  assert.equal(csvCell('-5'), "'-5", 'text that starts with - is neutralised');
});

/* ------------------------------ timesheet (outputs.test.ts) ------------------------------ */

test('timesheet selects CI3 delay and overtime as Oracle text, with escaped filters', async () => {
  const { db, statements } = scriptedDb(({ sql }) =>
    sql.startsWith('SELECT COUNT') ? [{ TOTAL: 0 }] : [],
  );
  await timesheetRepository(db).list({
    page: 1,
    limit: 50,
    search: '',
    filters: {
      empNo: '10%',
      shift: 'day shift',
      attDateStart: '2026-01-01',
      attDateEnd: '2026-01-31',
    },
  });
  const list = statements.find((s) => s.sql.includes('OFFSET'));
  assert.equal(list.pool, 'LOW');
  assert.ok(list.sql.includes('TO_CHAR((CASE WHEN TRIM(a.LATE) IS NOT NULL'));
  assert.ok(list.sql.includes("UPPER(a.EMP_NO) LIKE :b0 ESCAPE '\\'"));
  assert.ok(list.sql.includes('UPPER(TRIM(a.SHIFT)) = :b1'));
  assert.ok(list.sql.includes('ORDER BY a.ATT_DATE DESC, a.EMP_NO ASC'));
  assert.deepEqual(
    { b0: list.binds.b0, b1: list.binds.b1, b2: list.binds.b2, b3: list.binds.b3 },
    { b0: '%10\\%%', b1: 'DAY SHIFT', b2: '2026-01-01', b3: '2026-01-31' },
  );
});

test('timesheet export: the 13 CI3 columns with the date as d M Y, on the report pool', async () => {
  const { db, statements } = scriptedDb(() => [
    {
      EMP_NO: '100',
      EMP_NAME: 'Ali, M',
      SHIFT: 'Day',
      ATT_DATE: '2026-01-05',
      CHECK_IN: '07:00',
      PUNCH_IN: '07:20',
      CHECK_OUT: '16:00',
      PUNCH_OUT: '17:30',
      TOTAL_MINUTES: '610',
      EARLY: '0',
      LATE: '5',
      OVERTIME: '1.5',
      ABSENCE: null,
      TOT_DELAY: '0',
      OVERTIME_HRS: '1.42',
    },
  ]);
  const app = appWith({ timesheet: timesheetRepository(db) }, [
    PERMISSIONS.HUB_VIEW.key,
    PERMISSIONS.TIMESHEET_VIEW.key,
    PERMISSIONS.TIMESHEET_EXPORT.key,
  ]);
  const res = await request(app)
    .post('/api/v1/attendance/timesheet/export')
    .set(CSRF_HEADER, 't')
    .send({ filters: {} })
    .expect(200);
  assert.match(res.headers['content-disposition'], /timesheet_data_\d{8}_\d{6}\.csv/);
  assert.equal(
    res.text,
    '"Employee Number","Employee Name",Shift,"Attendance Date","Check In","Punch In","Check Out","Punch Out","Total Minutes",Early,Late,Overtime,Absence\n' +
      '100,"Ali, M",Day,"05 Jan 2026",07:00,07:20,16:00,17:30,610,0,5,1.5,\n',
  );
  assert.deepEqual(
    statements.map((s) => s.pool),
    ['HIGH'],
  );
});

/* ------------------------------ alerts ------------------------------ */

test('alerts default to the 1st of this month to today and swap reversed dates', () => {
  const now = new Date(2026, 10, 21);
  assert.deepEqual(resolveAlertFilters({ type: '', severity: '' }, now), {
    fromDate: '2026-11-01',
    toDate: '2026-11-21',
    type: '',
    severity: '',
  });
  const swapped = resolveAlertFilters(
    { fromDate: '2026-02-01', toDate: '2026-01-01', type: 'same_punch', severity: '' },
    now,
  );
  assert.equal(swapped.fromDate, '2026-01-01');
  assert.equal(swapped.toDate, '2026-02-01');
});

test('alerts compare overtime in minutes with the minutes threshold, all values bound', async () => {
  const { db, statements } = scriptedDb(() => []);
  await alertsRepository(db).rows(
    { fromDate: '2026-01-01', toDate: '2026-01-31', type: 'high_overtime', severity: 'medium' },
    15,
    0,
  );
  const { sql, binds, pool } = statements[0];
  assert.equal(pool, 'LOW');
  assert.ok(sql.includes('ELSE 0 END) * 60 >= :threshold'));
  assert.ok(sql.includes("'Overtime is ' || TO_CHAR((CASE WHEN"));
  assert.ok(sql.includes('EXCEPTION_TYPE = :type AND UPPER(SEVERITY) = :severity'));
  assert.ok(
    sql.includes(
      'ORDER BY SEVERITY_SORT, ATT_DATE_VALUE DESC, EMP_NAME, EMP_NO OFFSET :offset ROWS',
    ),
  );
  assert.ok(sql.includes("'^-{0,1}[0-9]+(\\.[0-9]+){0,1}$'"));
  assert.deepEqual(binds, {
    fromDate: '2026-01-01',
    toDate: '2026-01-31',
    threshold: 120,
    type: 'high_overtime',
    severity: 'MEDIUM',
    offset: 0,
    limit: 15,
  });
  await alertsRepository(db).rows({ fromDate: 'a', toDate: 'b', type: '', severity: '' }, 0, 0);
  assert.equal(statements[1].pool, 'HIGH', 'the export reads on the report pool');
  assert.doesNotMatch(statements[1].sql, /OFFSET|:type/);
});

test('alerts list (summary by dates only) and BOM export, header-only when empty', async () => {
  let summaryFilters;
  const row = {
    exceptionType: 'same_punch',
    exceptionLabel: 'Same Punch',
    severity: 'Medium',
    empNo: '100',
    empName: 'Ali',
    department: 'IT',
    shift: 'Day',
    attDate: '2026-11-02',
    attDateDisplay: '02 Nov 2026',
    punchIn: '08:00',
    punchOut: '08:00',
    overtime: '0',
    absence: null,
    details: 'Punch-in and punch-out contain the same time.',
  };
  const alerts = {
    summary: async (filters) => ((summaryFilters = filters), { total: 1, medium: 1 }),
    count: async () => 1,
    rows: async (_f, limit) => (limit === 0 ? [] : [row]),
  };
  const app = appWith({ alerts }, [
    PERMISSIONS.HUB_VIEW.key,
    PERMISSIONS.ALERTS_VIEW.key,
    PERMISSIONS.ALERTS_EXPORT.key,
  ]);
  const res = await request(app)
    .post('/api/v1/attendance/alerts/list')
    .set(CSRF_HEADER, 't')
    .send({
      filters: { fromDate: '2026-11-01', toDate: '2026-11-21', type: 'bogus', severity: 'HIGH' },
    })
    .expect(200);
  const data = res.body.data;
  assert.equal(data.fromDate, '2026-11-01');
  assert.equal(data.toDate, '2026-11-21');
  assert.deepEqual(data.items, [row]);
  assert.deepEqual(data.pagination, { page: 1, limit: 15, total: 1, totalPages: 1 });
  assert.deepEqual(summaryFilters, {
    fromDate: '2026-11-01',
    toDate: '2026-11-21',
    type: '',
    severity: 'high',
  });
  assert.match(data.generatedAt, /^\d{2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2} [AP]M$/);

  const bad = await request(app)
    .post('/api/v1/attendance/alerts/list')
    .set(CSRF_HEADER, 't')
    .send({ filters: { fromDate: 'not-a-date' } })
    .expect(200);
  assert.match(bad.body.data.fromDate, /^\d{4}-\d{2}-01$/, 'bad dates fall back to the default');

  const csv = await request(app)
    .post('/api/v1/attendance/alerts/export')
    .set(CSRF_HEADER, 't')
    .send({ filters: {} })
    .expect(200);
  assert.match(csv.headers['content-disposition'], /attendance_exceptions_\d{8}_\d{6}\.csv/);
  assert.equal(
    csv.text,
    '\uFEFF"Exception Type",Severity,"Employee Number","Employee Name",Department,Shift,"Attendance Date","Punch In","Punch Out",Overtime,Absence,Details\n',
  );
});

/* ------------------------------ dashboard ------------------------------ */

test('dashboard period ends on the latest processed date and starts on the 21st of the month before', () => {
  const p = periodEndingOn('2026-11-20');
  assert.deepEqual(
    { fromDate: p.fromDate, toDate: p.toDate, fromLabel: p.fromLabel, toLabel: p.toLabel },
    {
      fromDate: '2026-10-21',
      toDate: '2026-11-20',
      fromLabel: '21 Oct 2026',
      toLabel: '20 Nov 2026',
    },
  );
  assert.equal(periodEndingOn('2026-03-31').fromDate, '2026-03-21');
  const none = periodEndingOn(null);
  assert.deepEqual([none.fromDate, none.toDate, none.fromLabel, none.toLabel], ['', '', '-', '-']);
});

test('dashboard counts current employees per department like CI3', () => {
  assert.equal(normalizeEmpNo('00123'), '123');
  assert.equal(normalizeEmpNo('ab1'), 'AB1');
  assert.deepEqual(
    departmentHeadcount([
      { empNo: '1', department: 'IT' },
      { empNo: '2', department: ' Finance ' },
      { empNo: '3', department: 'Finance' },
      { empNo: '001', department: 'HR' },
      { empNo: '4', department: null },
    ]),
    [
      { department: 'Finance', employeeCount: 2 },
      { department: 'HR', employeeCount: 1 },
      { department: 'Unassigned', employeeCount: 1 },
    ],
  );
});

test('dashboard reads on the report pool and binds the period', async () => {
  const { db, statements } = scriptedDb(({ sql }) => {
    if (sql.includes('MAX_DATE')) return [{ MAX_DATE: '2026-11-20' }];
    if (sql.includes('AS PROCESSED')) return [{ PROCESSED: 9, OVERTIME_HOURS: 1.005 }];
    if (/COUNT\(DISTINCT TO_CHAR\(EMPLOYEE_NUMBER\)\)/.test(sql)) return [{ TOTAL: 10 }];
    return [];
  });
  const dash = await dashboardRepository(db).load();
  assert.ok(statements.every((s) => s.pool === 'HIGH'));
  assert.equal(statements.length, 11);
  const ranged = statements.filter((s) => s.binds.fromDate);
  assert.equal(ranged.length, 5);
  assert.ok(
    ranged.every((s) => s.binds.fromDate === '2026-10-21' && s.binds.toDate === '2026-11-20'),
  );
  assert.equal(dash.process.coverage, 90);
  assert.equal(dash.process.statusText, 'Processing attention required');
  assert.equal(dash.overtimeHours, 1.01);
});

/* ------------------------------ dashboard cache (cache.test.ts) ------------------------------ */

function source() {
  const state = { calls: 0, fail: false, hold: false, release: undefined };
  state.repo = {
    async load() {
      state.calls += 1;
      const n = state.calls;
      if (state.hold) {
        state.hold = false;
        await new Promise((r) => (state.release = r));
      }
      if (state.fail) {
        state.fail = false;
        throw new Error('ADW down');
      }
      return { totalEmployees: n };
    },
  };
  return state;
}

test('dashboard cache shares one result for the TTL, then reloads', async () => {
  let t = 0;
  const s = source();
  const cache = cachedDashboardRepository(s.repo, { ttlMs: 1000, now: () => t });
  assert.equal((await cache.load()).totalEmployees, 1);
  t = 999;
  assert.equal((await cache.load()).totalEmployees, 1);
  t = 1000;
  assert.equal((await cache.load()).totalEmployees, 2);
  assert.equal(s.calls, 2);
});

test('dashboard cache runs one load for concurrent requests', async () => {
  const s = source();
  const cache = cachedDashboardRepository(s.repo);
  const results = await Promise.all([cache.load(), cache.load(), cache.load()]);
  assert.deepEqual(
    results.map((r) => r.totalEmployees),
    [1, 1, 1],
  );
  assert.equal(s.calls, 1);
});

test('dashboard cache does not keep a failed load', async () => {
  const s = source();
  const cache = cachedDashboardRepository(s.repo);
  s.fail = true;
  await assert.rejects(cache.load(), /ADW down/);
  assert.equal((await cache.load()).totalEmployees, 2);
});

test('dashboard cache invalidate() discards the result and any load already in flight', async () => {
  const s = source();
  const cache = cachedDashboardRepository(s.repo);
  s.hold = true;
  const before = cache.load();
  cache.invalidate();
  const after = cache.load();
  s.release();
  assert.equal((await before).totalEmployees, 1);
  assert.equal((await after).totalEmployees, 2);
  assert.equal((await cache.load()).totalEmployees, 2);
  assert.equal(s.calls, 2);
});
