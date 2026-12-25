// Attendance Card: file parser (ported from the standalone fileParser.test.ts), the import's SQL
// on a scripted connection, and the routes (permissions, CSRF, multipart limits, preview/import).
import assert from 'node:assert/strict';
import test from 'node:test';

import ExcelJS from 'exceljs';
import express from 'express';
import request from 'supertest';

import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createAttendanceRouter } from '../src/modules/attendance/attendance.routes.js';
import { createAttendanceDb } from '../src/modules/attendance/data/attendance.db.js';
import { attendanceCardRepository } from '../src/modules/attendance/data/attendanceCard.repository.js';
import {
  detectFileType,
  normalizeDate,
  normalizeTime,
  parseAttendanceRows,
  readSheet,
  UPLOAD_MAX_ROWS,
} from '../src/modules/attendance/data/cardFile.parser.js';

const sheet = (...rows) => rows.map((cells, i) => ({ row: i + 1, cells }));
const csv = (text) => Buffer.from(text, 'utf8');
const HEADER = 'Employee ID,First Name,Date,First Punch,Last Punch\n';

/* ------------------------------ values ------------------------------ */

test('normalizeDate reads the CI3 formats, day-first, and rejects impossible dates', () => {
  const cases = [
    ['15/01/2024', '2024-01-15'],
    ['15-01-2024', '2024-01-15'],
    ['5/1/2024', '2024-01-05'],
    ['01/15/2024', '2024-01-15'],
    ['2024-01-15', '2024-01-15'],
    ['15 Jan 2024', '2024-01-15'],
    ['15-Jan-2024', '2024-01-15'],
    ['20240115', '2024-01-15'],
    ['2024/01/15', '2024-01-15'],
    ['15.01.2024', '2024-01-15'],
    ['15 January 2024', '2024-01-15'],
    ['January 15, 2024', '2024-01-15'],
    ['Jan 15 2024', '2024-01-15'],
    [45306, '2024-01-15'],
    ['31/02/2024', null],
    ['tomorrow', null],
    ['', null],
  ];
  for (const [input, expected] of cases)
    assert.equal(normalizeDate(input), expected, String(input));
  assert.equal(normalizeDate(new Date(Date.UTC(2024, 0, 15))), '2024-01-15');
});

test('normalizeTime reads punches, Excel fractions and AM/PM', () => {
  const cases = [
    ['08:30', '08:30'],
    ['8:05', '08:05'],
    ['08:30:59', '08:30'],
    ['8.30', '08:30'],
    ['0830', '08:30'],
    ['1745', '17:45'],
    ['08:30 PM', '20:30'],
    ['12:15 AM', '00:15'],
    [0.5, '12:00'],
    [45306.75, '18:00'],
    ['0.354166667', '08:30'],
    ['25:00', null],
    ['8', null],
    ['noon', null],
    [-0.5, null],
  ];
  for (const [input, expected] of cases)
    assert.equal(normalizeTime(input), expected, String(input));
});

/* ------------------------------ rows ------------------------------ */

test('parseAttendanceRows finds the header anywhere and keeps the CI3 messages', () => {
  const result = parseAttendanceRows(
    sheet(
      ['Attendance export'],
      ['EMPLOYEE_ID', 'First Name', 'Department', 'Date', 'First-Punch', 'Last  Punch'],
      ['1001', 'Ali', 'IT', '15/01/2024', '07:58', '16:05'],
      [null, null, null, null, null, null],
      ['', 'No id', 'IT', 'bad', '7', ''],
      ['1001', 'Ali', 'IT', '15/01/2024', '08:00', '16:00'],
      ['1002', '', 'IT', '2024-01-15', '0800', '1700'],
      ["=HYPERLINK('x')", 'x', 'IT', '2024-01-15', '0800', '1700'],
    ),
  );
  assert.equal(result.totalDataRows, 6);
  assert.deepEqual(result.valid, [
    {
      row: 3,
      empNo: '1001',
      empName: 'Ali',
      attDate: '2024-01-15',
      punchIn: '07:58',
      punchOut: '16:05',
    },
    {
      row: 7,
      empNo: '1002',
      empName: '',
      attDate: '2024-01-15',
      punchIn: '08:00',
      punchOut: '17:00',
    },
  ]);
  assert.deepEqual(result.errors.slice(0, 2), [
    {
      row: 5,
      employeeId: '',
      errors: 'Employee ID is empty, Invalid date, Invalid First Punch, Invalid Last Punch',
    },
    { row: 6, employeeId: '1001', errors: 'Duplicate employee/date in uploaded file' },
  ]);
  assert.equal(result.errors[2].errors, 'Invalid Employee ID');
});

test('parseAttendanceRows rejects files without the required columns, and empty files', () => {
  assert.throws(
    () => parseAttendanceRows(sheet(['Employee ID', 'Date'])),
    /Required columns not found/,
  );
  assert.throws(() => parseAttendanceRows(sheet([null, ''])), /The uploaded file is empty\./);
});

/* ------------------------------ reading files ------------------------------ */

test('readSheet reads CSV with a BOM and quoted cells', async () => {
  const rows = await readSheet(
    csv(`\uFEFF${HEADER.trim()}\r\n1001,"Ali, A",15/01/2024,08:00,17:00\r\n`),
    'export.CSV',
  );
  assert.deepEqual(rows[1], { row: 2, cells: ['1001', 'Ali, A', '15/01/2024', '08:00', '17:00'] });
});

test('readSheet reads the first visible XLSX sheet, keeping real row numbers', async () => {
  const book = new ExcelJS.Workbook();
  book.addWorksheet('Hidden', { state: 'hidden' }).addRow(['nothing']);
  const ws = book.addWorksheet('Attendance');
  ws.addRow(['Employee ID', 'First Name', 'Date', 'First Punch', 'Last Punch']);
  ws.addRow([]);
  ws.addRow([1001, 'Ali', new Date(Date.UTC(2024, 0, 15)), 0.3333333333, 0.7083333333]);
  const buffer = Buffer.from(await book.xlsx.writeBuffer());
  const parsed = parseAttendanceRows(await readSheet(buffer, 'export.xlsx'));
  assert.deepEqual(parsed.valid, [
    {
      row: 3,
      empNo: '1001',
      empName: 'Ali',
      attDate: '2024-01-15',
      punchIn: '08:00',
      punchOut: '17:00',
    },
  ]);
});

test('the file type comes from the content as well as the name', async () => {
  await assert.rejects(readSheet(csv('x'), 'old.xls'), /Only CSV and XLSX/);
  assert.throws(() => detectFileType(csv(HEADER), 'renamed.xlsx'), /Only CSV and XLSX/);
  assert.throws(() => detectFileType(Buffer.from([0x50, 0x4b, 3, 4, 0]), 'a.csv'), /Only CSV/);
  assert.throws(() => detectFileType(Buffer.from([0x4d, 0x5a, 0, 0]), 'a.csv'), /Only CSV/);
  await assert.rejects(
    readSheet(Buffer.from([0x50, 0x4b, 3, 4, 1, 2]), 'a.xlsx'),
    /Unable to open/,
  );
});

test('a CSV with more rows than the cap is refused', async () => {
  const body = HEADER + '1,a,2024-01-01,08:00,17:00\n'.repeat(UPLOAD_MAX_ROWS + 1);
  await assert.rejects(readSheet(csv(body), 'big.csv'), /more than/);
});

/* ------------------------------ import SQL ------------------------------ */

test('import keeps active employees, uses master names, MERGEs with binds in one transaction', async () => {
  const statements = [];
  let transactions = 0;
  const execute = async (sql, binds) => {
    statements.push({ sql, binds });
    if (sql.includes('FROM XX_DIGI_EMP_MASTER'))
      return { rows: [{ EMP_NO: '1001', FULL_NAME: 'Ali Master ' }] };
    if (sql.includes('FROM XX_DIGI_ATT_ATT_CARD'))
      return { rows: [{ EMP_NO: '1001', ATT_DATE: '2024-01-15' }] };
    return { rows: [] };
  };
  const db = createAttendanceDb({
    withConnection: async (_pool, work) => work({ execute }),
    withTransaction: async (_pool, work) => {
      transactions++;
      return work({ execute });
    },
  });
  const rows = [
    {
      row: 2,
      empNo: '1001',
      empName: 'file',
      attDate: '2024-01-15',
      punchIn: '08:00',
      punchOut: '17:00',
    },
    {
      row: 3,
      empNo: '1001',
      empName: 'file',
      attDate: '2024-01-16',
      punchIn: '08:00',
      punchOut: '17:00',
    },
    {
      row: 4,
      empNo: '9999',
      empName: "x'; DROP",
      attDate: '2024-01-16',
      punchIn: '08:00',
      punchOut: '17:00',
    },
  ];
  const outcome = await attendanceCardRepository(db).importRows(rows);
  assert.deepEqual(outcome, {
    insertedRows: 1,
    updatedRows: 1,
    skipped: [
      {
        row: 4,
        empNo: '9999',
        message: 'Employee is inactive or not found in the employee master.',
      },
    ],
  });
  assert.equal(transactions, 1);
  const merge = statements.find((s) => s.sql.includes('MERGE INTO XX_DIGI_ATT_ATT_CARD'));
  assert.ok(merge);
  assert.equal(merge.binds.m0, 'Ali Master');
  assert.doesNotMatch(merge.sql, /DROP|1001/);
});

/* ------------------------------ routes ------------------------------ */

function appWith(attendanceCard, keys, { csrfOk = true } = {}) {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/v1/attendance',
    createAttendanceRouter({
      services: { attendanceCard, dashboard: { load: async () => ({}) } },
      authenticate: (req, _res, next) => {
        req.auth = { userId: 'u1', csrfToken: csrfOk ? 't' : 'other' };
        next();
      },
      authorize: (resource, action) => (_req, _res, next) =>
        keys.includes(`${resource}:${action}`) || resource === 'ATTENDANCE.HUB'
          ? next()
          : next(Object.assign(new Error('no'), { status: 403, statusCode: 403 })),
      auditService: { recordIndependently: async () => undefined },
    }),
  );
  app.use(errorHandler);
  return app;
}

const fakeCard = () => {
  const imported = [];
  return {
    imported,
    list: async () => ({ items: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 1 } }),
    exportRows: async () => [
      { empNo: '1001', empName: 'Ali', attDate: '2024-01-15', punchIn: '08:00', punchOut: null },
    ],
    importRows: async (rows) => {
      imported.push(...rows);
      return { insertedRows: rows.length, updatedRows: 0, skipped: [] };
    },
  };
};
const UPLOAD = 'ATTENDANCE.ATTENDANCE_CARD:UPLOAD';
const file = csv(`${HEADER}1001,Ali,15/01/2024,08:00,17:00\n,bad,x,1,\n`);

const upload = (app, mode, buffer = file, name = 'att.csv') =>
  request(app)
    .post('/api/v1/attendance/attendance-card/upload')
    .set(CSRF_HEADER, 't')
    .field('mode', mode)
    .attach('file', buffer, name);

test('upload preview validates without writing; import writes the valid rows', async () => {
  const card = fakeCard();
  const app = appWith(card, [UPLOAD]);
  const preview = await upload(app, 'preview').expect(200);
  assert.deepEqual(preview.body.data.summary, { totalDataRows: 2, validRows: 1, invalidRows: 1 });
  assert.equal(card.imported.length, 0);
  const imported = await upload(app, 'import').expect(200);
  assert.equal(imported.body.data.insertedRows, 1);
  assert.equal(imported.body.data.invalidRows, 1);
  assert.equal(card.imported.length, 1);
});

test('upload needs ATTENDANCE_CARD:UPLOAD and the CSRF token, and refuses bad files', async () => {
  const card = fakeCard();
  await upload(appWith(card, []), 'import').expect(403);
  await upload(appWith(card, [UPLOAD], { csrfOk: false }), 'import').expect(403);
  const app = appWith(card, [UPLOAD]);
  const wrongType = await upload(app, 'preview', file, 'att.exe').expect(400);
  assert.match(wrongType.body.error.message, /Only CSV and XLSX/);
  await upload(app, 'delete', file).expect(400);
  const none = await request(app)
    .post('/api/v1/attendance/attendance-card/upload')
    .set(CSRF_HEADER, 't')
    .field('mode', 'preview')
    .expect(400);
  assert.match(none.body.error.message, /select an attendance/);
  const big = await upload(app, 'preview', Buffer.alloc(10 * 1024 * 1024 + 1, 0x41)).expect(400);
  assert.match(big.body.error.message, /larger than/);
  const noRows = await upload(app, 'import', csv(`${HEADER},x,bad,1,\n`)).expect(400);
  assert.equal(noRows.body.error.message, 'No valid attendance rows were found.');
  assert.equal(card.imported.length, 0);
});

test('attendance card export: CI3 headers and formats behind VIEW + EXPORT', async () => {
  const card = fakeCard();
  await request(appWith(card, ['ATTENDANCE.ATTENDANCE_CARD:VIEW']))
    .post('/api/v1/attendance/attendance-card/export')
    .set(CSRF_HEADER, 't')
    .send({})
    .expect(403);
  const res = await request(
    appWith(card, ['ATTENDANCE.ATTENDANCE_CARD:VIEW', 'ATTENDANCE.ATTENDANCE_CARD:EXPORT']),
  )
    .post('/api/v1/attendance/attendance-card/export')
    .set(CSRF_HEADER, 't')
    .send({})
    .expect(200);
  assert.equal(
    res.text,
    '"Employee Number","Employee Name","Attendance Date","Punch In","Punch Out"\n1001,Ali,"15 Jan 2024",08:00,-\n',
  );
});
