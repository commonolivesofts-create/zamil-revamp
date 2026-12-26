import assert from 'node:assert/strict';
import test from 'node:test';

import ExcelJS from 'exceljs';
import express from 'express';
import request from 'supertest';

import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createAttendanceServices } from '../src/modules/attendance/attendance.module.js';
import { createAttendanceRouter } from '../src/modules/attendance/attendance.routes.js';
import { createAttendanceDb } from '../src/modules/attendance/data/attendance.db.js';
import {
  contractorDetailSql,
  contractorStatsSql,
  contractorSummaryRepository,
  contractorSummarySql,
} from '../src/modules/attendance/data/contractorSummary.repository.js';
import { ebsSource } from '../src/modules/attendance/data/ebsSource.js';
import {
  CONTRACTOR_SUMMARY_UNAVAILABLE_MESSAGE,
  resolveContractorSummaryQuery,
} from '../src/modules/attendance/routes/contractorSummary.routes.js';

const HUB = 'ATTENDANCE.HUB:VIEW';
const VIEW = 'ATTENDANCE.CONTRACTOR_SUMMARY:VIEW';
const EXPORT = 'ATTENDANCE.CONTRACTOR_SUMMARY:EXPORT';
const BASE = '/api/v1/attendance';
const NOVEMBER = { from: '2026-11-01', to: '2026-11-30' };
const QUERY = { ...NOVEMBER, dept: '', cont: '', div: '' };

const ROW = {
  division: 'AAP BU',
  conNo: '10',
  conName: 'Alpha',
  dep: 'Printing',
  jobNm: 'Helper',
  employeeNumber: '30001',
  employeeName: 'Ali Khan',
  iqamah: '2400000001',
  rate: '12.5',
  totHrs: '20.25',
  totCost: '253.125',
};
const STATS = { conNo: '10', conName: 'Alpha', totalEmp: '2', totalCost: '300.5' };
const DETAIL = {
  tDate: '21-NOV-26',
  division: 'AAP BU',
  conNo: '10',
  conName: 'Alpha',
  depId: '55',
  dep: 'Printing',
  empNo: '30001',
  employeeName: 'Ali Khan',
  innPIn: '07:00:00',
  outtPOut: '16:00:00',
  actHrs: '9',
};

const missingTable = () =>
  Object.assign(new Error('ORA-00942: table or view "ATT"."XX_EBS_X" does not exist'), {
    code: 'ORA-00942',
    errorNum: 942,
  });

function fakeSummary(overrides = {}) {
  const calls = [];
  const read = (name, rows) => async (query) => {
    calls.push([name, query]);
    return rows;
  };
  return {
    calls,
    contractorSummary: {
      options: async () => ({
        departments: ['QC'],
        contractors: ['Alpha'],
        ebsAvailable: true,
      }),
      summary: read('summary', [ROW]),
      stats: read('stats', [STATS]),
      detail: read('detail', [DETAIL]),
      ...overrides,
    },
  };
}

function appWith(services, { keys = [HUB, VIEW, EXPORT] } = {}) {
  const app = express();
  app.use(express.json());
  app.use(
    BASE,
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
  request(app).post(`${BASE}/contractor-summary${path}`).set(CSRF_HEADER, 't').send(body);
const options = (app) => request(app).get(`${BASE}/contractor-summary/options`);

/** A db that records every statement and answers with `rowsFor(sql)` (which may throw). */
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

const binary = (res, done) => {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};
async function sheetOf(res) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(res.body);
  assert.deepEqual(
    book.worksheets.map((s) => s.name),
    ['sheet-1'],
  );
  const rows = [];
  book.worksheets[0].eachRow((row) => rows.push(Array.from(row.values, (v) => v ?? null).slice(1)));
  return { rows, sheet: book.worksheets[0] };
}

/* ------------------------------ SQL ------------------------------ */

test('contractor summary SQL: ebsSource names only, read only, date range and every filter bound', () => {
  const ebs = ebsSource('adw', 'ATT');
  const hostile = { ...NOVEMBER, div: 'IBM', dept: "QC' OR 1=1 --", cont: 'Alpha; DROP' };
  for (const [name, build] of Object.entries({
    contractorSummarySql,
    contractorStatsSql,
    contractorDetailSql,
  })) {
    const { sql, binds } = build(ebs, hostile);
    for (const table of [
      'ATT.XX_EBS_ICLOCK_TRANSACTION',
      'ATT.XX_EBS_HR_ORGANIZATION_UNITS',
      'ATT.XX_CONTRACTOR_INFO',
      'ATT.XX_CON_EMPLOYEE_INFO',
    ])
      assert.ok(sql.includes(table), `${name}: ${table}`);
    assert.doesNotMatch(sql, /ZPI\.|OR 1=1|DROP|INSERT|UPDATE |DELETE|MERGE|;/, name);
    assert.deepEqual(binds, {
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
      div: 'IBM',
      dept: "QC' OR 1=1 --",
      cont: 'Alpha; DROP',
    });
    // Every bind of the statement is supplied, and every supplied bind is used (ORA-01036).
    // Quoted text is removed first: 'HH24:MI:SS' is not a bind.
    const named = new Set([...sql.replace(/'[^']*'/g, '').matchAll(/:(\w+)/g)].map((m) => m[1]));
    assert.deepEqual([...named].sort(), Object.keys(binds).sort(), name);
    // Active contractors and employees only.
    assert.match(sql, /UPPER\(TRIM\(CO\.STATUS\)\) = 'ACTIVE' AND UPPER\(TRIM\(CE\.STATUS\)\)/);
  }
  assert.ok(contractorSummarySql(ebs, QUERY).sql.includes('ATT.XX_EBS_PER_JOBS_TL'));
});

test('contractor summary SQL: the CI3 fixes (stored division code, filters outside) and no filter for ALL', () => {
  const ebs = ebsSource('adw');
  const plain = contractorSummarySql(ebs, { ...QUERY, div: 'all' });
  assert.deepEqual(Object.keys(plain.binds), ['fromDate', 'toDate']);
  assert.doesNotMatch(plain.sql, /DIV_CODE = :/);

  for (const build of [contractorSummarySql, contractorStatsSql, contractorDetailSql]) {
    const { sql } = build(ebs, { ...QUERY, div: 'IBM', dept: 'Printing' });
    // Outside the query that names the columns: CI3 raised ORA-00904 / ORA-00979 or found nothing.
    assert.match(sql, /\)\s*D? WHERE DIV_CODE = :div AND DEP = :dept/);
    // The Oracle Fusion ids of the ADW copy are the same two divisions.
    assert.match(sql, /'300000003618177', 'IBM', '300000003618190', 'Z3P'/);
    // The page sends the Fusion id: IBM is AAP BU, Z3P is PKG BU.
    for (const [div, code] of [
      ['300000003618177', 'IBM'],
      ['300000003618190', 'Z3P'],
      ['Z3P', 'Z3P'],
      ['OTHER', 'OTHER'],
    ])
      assert.equal(build(ebs, { ...QUERY, div }).binds.div, code);
  }
  const detail = contractorDetailSql(ebs, QUERY).sql;
  assert.match(detail, /WHEN X\.HRS < 0 THEN 0 WHEN X\.HRS > 11\.5 THEN 11\.5 ELSE X\.HRS END/);
  assert.match(detail, /ORDER BY D\.CON_NO, D\.EMP_NO, D\.T_DATE/);
});

test('contractorSummaryRepository: reports on HIGH, filter lists on LOW from the ADW-owned tables', async () => {
  const { db, statements } = recordingDb((sql) => {
    if (sql.includes('DISTINCT DEPARTMENT')) return [{ NAME: ' QC ' }, { NAME: null }];
    if (sql.includes('DISTINCT CON_NAME')) return [{ NAME: 'Alpha' }];
    if (sql.includes('TOTAL_EMP'))
      return [{ CON_NO: '10', CON_NAME: 'Alpha', TOTAL_EMP: '2', TOTAL_COST: '300.5' }];
    if (sql.includes('INN_P_IN, OUTT_P_OUT'))
      return [
        {
          T_DATE: '21-NOV-26',
          DIVISION: 'AAP BU',
          CON_NO: '10',
          CON_NAME: 'Alpha',
          DEP_ID: '55',
          DEP: 'Printing',
          EMP_NO: '30001',
          EMPLOYEE_NAME: 'Ali Khan',
          INN_P_IN: '07:00:00',
          OUTT_P_OUT: '16:00:00',
          ACT_HRS: '9',
        },
      ];
    if (sql.includes('JOB_NM'))
      return [
        {
          DIVISION: 'AAP BU',
          CON_NO: '10',
          CON_NAME: 'Alpha',
          DEP: 'Printing',
          JOB_NM: 'Helper',
          EMPLOYEE_NUMBER: '30001',
          EMPLOYEE_NAME: 'Ali Khan',
          IQAMAH: '2400000001',
          RATE: '12.5',
          TOT_HRS: '20.25',
          TOT_COST: '253.125',
        },
      ];
    return [];
  });
  const repo = contractorSummaryRepository(db, ebsSource('adw', 'ATT'));
  assert.deepEqual(await repo.options(), {
    departments: ['QC'],
    contractors: ['Alpha'],
    ebsAvailable: true,
  });
  assert.ok(statements.every((s) => s.pool === 'LOW'));
  statements.length = 0;
  assert.deepEqual(await repo.summary(QUERY), [ROW]);
  assert.deepEqual(await repo.stats(QUERY), [STATS]);
  assert.deepEqual(await repo.detail(QUERY), [DETAIL]);
  assert.deepEqual(
    statements.map((s) => s.pool),
    ['HIGH', 'HIGH', 'HIGH'],
  );
});

/* ------------------------------ routes ------------------------------ */

test('resolveContractorSummaryQuery: this month by default, CI3 date messages', () => {
  const now = new Date(2026, 1, 10, 9);
  assert.deepEqual(resolveContractorSummaryQuery({}, now), {
    ...{ from: '2026-02-01', to: '2026-02-28' },
    ...{ dept: '', cont: '', div: '' },
  });
  const fails = (input, message) =>
    assert.throws(
      () => resolveContractorSummaryQuery(input, now),
      (error) => error.statusCode === 400 && error.message === message,
    );
  fails({ from: '2026-02-30' }, 'From/To must be valid dates.');
  fails({ to: 'soon' }, 'From/To must be valid dates.');
  fails(
    { from: '2026-02-02', to: '2026-02-01' },
    'From date must be less than or equal to To date.',
  );
});

test('POST /contractor-summary/run: filters, summary, stats and detail; Joi and CI3 validation', async () => {
  const { contractorSummary, calls } = fakeSummary();
  const app = appWith({ contractorSummary });
  const res = await post(app, '/run', {
    filters: { ...NOVEMBER, cont: ' Alpha ', dept: '', div: 'IBM', extra: 'x' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers['cache-control'], 'no-store');
  const query = { ...NOVEMBER, dept: '', cont: 'Alpha', div: 'IBM' };
  assert.deepEqual(res.body.data, {
    filters: query,
    summary: [ROW],
    stats: [STATS],
    records: [DETAIL],
    ebsAvailable: true,
    ebsMessage: null,
  });
  assert.deepEqual(calls, [
    ['summary', query],
    ['stats', query],
    ['detail', query],
  ]);

  calls.length = 0;
  for (const [filters, message] of [
    [{ from: '2026-13-01' }, 'From/To must be valid dates.'],
    [{ from: '2026-11-30', to: '2026-11-01' }, 'From date must be less than or equal to To date.'],
  ]) {
    const bad = await post(app, '/run', { filters });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.message, message);
  }
  for (const body of [{ filters: { cont: 'x'.repeat(251) } }, { filters: { div: { a: 1 } } }]) {
    const invalid = await post(app, '/run', body);
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.error.code, 'VALIDATION');
  }
  assert.equal((await post(app, '/export', { format: 'pdf' })).status, 400);
  assert.equal((await post(app, '/export', { format: 'xlsx', view: 'other' })).status, 400);
  assert.equal(calls.length, 0, 'nothing invalid reaches the database');
});

test('contractor summary: HUB + CONTRACTOR_SUMMARY:VIEW, + :EXPORT to export, CSRF on POST', async () => {
  const { contractorSummary, calls } = fakeSummary();
  const as = (...keys) => appWith({ contractorSummary }, { keys });
  for (const app of [as(HUB), as(VIEW), as(HUB, 'ATTENDANCE.CONTRACTORS:VIEW')]) {
    assert.equal((await options(app)).status, 403);
    assert.equal((await post(app, '/run', {})).status, 403);
  }
  assert.equal((await options(as(HUB, VIEW))).status, 200);
  assert.equal((await post(as(HUB, VIEW), '/export', {})).status, 403);
  assert.equal((await post(as(HUB, EXPORT), '/export', {})).status, 403);
  for (const path of ['/run', '/export']) {
    const noCsrf = await request(as(HUB, VIEW, EXPORT))
      .post(`${BASE}/contractor-summary${path}`)
      .send({});
    assert.equal(noCsrf.status, 403, path);
  }
  assert.equal(calls.length, 0);
});

test('contractor summary follows the module switch, not the contractors write switch', async () => {
  const { db } = recordingDb();
  const services = createAttendanceServices(db, { contractors: false });
  assert.equal(services.contractors, null);
  assert.equal((await options(appWith(services))).status, 200);
  assert.equal((await post(appWith(services), '/run', {})).status, 200);
});

test('POST /contractor-summary/export: the 11 CI3 columns, formula-safe, 404 when empty', async () => {
  const rows = [ROW, { ...ROW, conName: '=cmd()', employeeName: null }];
  const { contractorSummary } = fakeSummary({ summary: async () => rows });
  const res = await post(appWith({ contractorSummary }), '/export', { filters: NOVEMBER });
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /text\/csv/);
  assert.match(res.headers['content-disposition'], /contractor_summary_\d{8}_\d{6}\.csv/);
  assert.equal(
    res.text,
    'DIVISION,CON_NO,CON_NAME,DEP,JOB_NM,EMPLOYEE_NUMBER,EMPLOYEE_NAME,IQAMAH,RATE,TOT_HRS,TOT_COST\n' +
      '"AAP BU",10,Alpha,Printing,Helper,30001,"Ali Khan",2400000001,12.5,20.25,253.125\n' +
      '"AAP BU",10,\'=cmd(),Printing,Helper,30001,,2400000001,12.5,20.25,253.125\n',
  );
  const empty = await post(appWith(fakeSummary({ summary: async () => [] })), '/export', {
    filters: NOVEMBER,
  });
  assert.equal(empty.status, 404);
  assert.equal(empty.body.error.message, 'No summary data found to export.');
});

test('POST /contractor-summary/export xlsx: subtotals and totals, numbers as numbers, text guarded', async () => {
  const { contractorSummary, calls } = fakeSummary({
    summary: async () => [ROW, { ...ROW, conNo: '20', conName: '=HYPERLINK("x")', rate: '.5' }],
  });
  const app = appWith({ contractorSummary });
  const get = (view) =>
    post(app, '/export', { filters: NOVEMBER, format: 'xlsx', view }).buffer().parse(binary);

  const res = await get('summary');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /spreadsheetml\.sheet/);
  assert.match(res.headers['content-disposition'], /filename=Contractor_Summary\.xlsx/);
  const { rows, sheet } = await sheetOf(res);
  assert.equal(rows.length, 6, 'header, 2 employees with a subtotal each, total');
  assert.deepEqual(rows[1], [
    ...[1, '10', 'Alpha', 'AAP BU', 'Printing', '30001', 'Ali Khan', '2400000001'],
    ...[12.5, 20.25, 253.13],
  ]);
  assert.deepEqual(rows[2], [
    ...[null, null, null, null, 'Employees:', 1, null, 'Subtotal', null],
    ...[20.25, 253.13],
  ]);
  assert.equal(rows[3][2], `'=HYPERLINK("x")`);
  assert.equal(rows[3][8], 0.5);
  assert.deepEqual(rows[5].slice(8), ['Total', 40.5, 506.25]);
  assert.equal(sheet.getCell('J2').numFmt, '0.00');
  sheet.eachRow((row) => row.eachCell((cell) => assert.equal(cell.formula, undefined)));

  const report = await get('report');
  assert.match(report.headers['content-disposition'], /Contractor_Report\.xlsx/);
  const reportRows = (await sheetOf(report)).rows;
  assert.deepEqual(reportRows[1].slice(8), ['07:00:00', '16:00:00', 9]);
  assert.deepEqual(reportRows[2].slice(9), ['Total', 9]);

  const group = await get('group');
  assert.match(group.headers['content-disposition'], /Contractor_Group_Summary\.xlsx/);
  assert.deepEqual((await sheetOf(group)).rows, [
    ['#', 'Con No', 'Contractor Name', 'Total Employees', 'Total Cost'],
    [1, '10', 'Alpha', 2, 300.5],
    [null, null, 'Total', 2, 300.5],
  ]);
  assert.deepEqual(
    calls.map(([name]) => name),
    ['detail', 'stats'],
    'only the rows of the view are read',
  );
});

/* ------------------------------ missing mirror ------------------------------ */

test('missing ADW mirror: filters still offered, run says so, export 503, nothing technical shown', async () => {
  const { db } = recordingDb((sql) => {
    if (sql.includes('XX_EBS_')) throw missingTable();
    return [{ NAME: sql.includes('DEPARTMENT') ? 'QC' : 'Alpha' }];
  });
  const app = appWith({ contractorSummary: contractorSummaryRepository(db, ebsSource('adw')) });

  const lists = await options(app);
  assert.equal(lists.status, 200);
  assert.deepEqual(lists.body.data, {
    departments: ['QC'],
    contractors: ['Alpha'],
    ebsAvailable: false,
    ebsMessage: CONTRACTOR_SUMMARY_UNAVAILABLE_MESSAGE,
  });

  const run = await post(app, '/run', { filters: NOVEMBER });
  assert.equal(run.status, 200);
  assert.deepEqual(run.body.data, {
    filters: QUERY,
    summary: [],
    stats: [],
    records: [],
    ebsAvailable: false,
    ebsMessage: CONTRACTOR_SUMMARY_UNAVAILABLE_MESSAGE,
  });

  for (const body of [{}, { format: 'xlsx', view: 'report' }]) {
    const exp = await post(app, '/export', body);
    assert.equal(exp.status, 503);
    assert.equal(exp.body.error.code, 'EBS_MIRROR_UNAVAILABLE');
    assert.equal(exp.body.error.message, CONTRACTOR_SUMMARY_UNAVAILABLE_MESSAGE);
    assert.doesNotMatch(JSON.stringify(exp.body), /ORA-|XX_/);
  }
});

test('any other database error is not hidden as "mirror missing"', async () => {
  const { db } = recordingDb(() => {
    throw Object.assign(new Error('ORA-01722: invalid number'), { code: 'ORA-01722' });
  });
  const app = appWith({ contractorSummary: contractorSummaryRepository(db, ebsSource('adw')) });
  for (const res of [
    await options(app),
    await post(app, '/run', {}),
    await post(app, '/export', {}),
    await post(app, '/export', { format: 'xlsx' }),
  ]) {
    assert.equal(res.status, 500);
    assert.doesNotMatch(JSON.stringify(res.body), /ORA-|invalid number/);
  }
});
