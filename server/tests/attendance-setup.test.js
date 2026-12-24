import assert from 'node:assert/strict';
import test from 'node:test';

import express from 'express';
import request from 'supertest';

import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createAttendanceRouter } from '../src/modules/attendance/attendance.routes.js';
import { createAttendanceDb } from '../src/modules/attendance/data/attendance.db.js';
import {
  occasionListSpec,
  occasionRepository,
} from '../src/modules/attendance/data/occasions.repository.js';
import {
  shiftDetailListSpec,
  shiftRepository,
} from '../src/modules/attendance/data/shifts.repository.js';
import { buildListSql } from '../src/modules/attendance/data/sql.js';
import { attendanceTables } from '../src/modules/attendance/data/tables.js';
import { timetableRepository } from '../src/modules/attendance/data/timetables.repository.js';
import { normalizeShiftIds, weekIssues } from '../src/modules/attendance/setup.validation.js';

const BASE = '/api/v1/attendance';
const UUID = '6f1c2b1e-8a4d-4c3b-9f7e-1a2b3c4d5e6f';
const norm = (sql) => sql.replace(/\s+/g, ' ').trim();

/** A db on a scripted connection; records each statement, whether it ran in a tx, and commits. */
function scriptedDb(answer = () => ({ rows: [] })) {
  const statements = [];
  const events = [];
  const connection = (inTx) => ({
    execute: async (sql, binds) => {
      statements.push({ sql: norm(sql), binds, inTx });
      return answer({ sql: norm(sql), binds });
    },
  });
  const db = createAttendanceDb({
    withConnection: async (_pool, work) => work(connection(false)),
    withTransaction: async (_pool, work) => {
      try {
        const result = await work(connection(true));
        events.push('commit');
        return result;
      } catch (error) {
        events.push('rollback');
        throw error;
      }
    },
  });
  return { db, statements, events };
}

function appWith(setup, keys, auth = { userId: 'u1', username: 'jdoe', csrfToken: 't' }) {
  const app = express();
  app.use(express.json());
  app.use(
    BASE,
    createAttendanceRouter({
      services: { setup },
      authenticate: (req, _res, next) => {
        req.auth = auth;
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

const HUB = 'ATTENDANCE.HUB:VIEW';
const shiftRow = {
  id: 7,
  uuid: UUID,
  shiftName: 'Day',
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  status: 'ACTIVE',
  checkIn: '07:00',
  checkOut: '16:00',
  weekdayOvertimeCap: null,
  weekendOvertimeCap: '4',
  createdAt: '2026-01-01 08:30:00',
  updatedAt: null,
};

function fakeSetup(overrides = {}) {
  const calls = [];
  const list = (rows) => ({
    list: async (q) => ({ items: rows, pagination: { page: q.page, limit: q.limit, total: 1 } }),
    exportRows: async () => rows,
  });
  return {
    calls,
    setup: {
      shiftList: list([shiftRow]),
      shiftWeekList: list([]),
      timetableList: list([]),
      occasionList: list([]),
      shifts: {
        choices: async () => [{ id: 7, uuid: UUID, name: 'Day', status: 'ACTIVE' }],
        findByUuid: async () => shiftRow,
        nameExists: async () => false,
        insert: async (input) => (calls.push(['insert', input]), shiftRow),
        update: async () => ({ shift: shiftRow, changed: false }),
        remove: async (uuid) => calls.push(['remove', uuid]),
        week: async () => ({ shift: shiftRow, days: [], hasExistingDetails: false }),
        saveWeek: async () => ({ existed: true }),
      },
      timetables: {
        shiftExists: async () => true,
        saveVersion: async (input, src) => (calls.push(['saveVersion', input, src]), {}),
        remove: async () => undefined,
        lookupEmployee: async (empNo) =>
          empNo === '12345' ? { employeeNumber: empNo, fullName: 'A', email: null } : null,
      },
      occasions: {
        insert: async (input, user) => (calls.push(['occasion', input, user]), {}),
        update: async () => ({}),
        remove: async () => undefined,
      },
      ...overrides,
    },
  };
}

/* ------------------------------ access ------------------------------ */

test('shift export needs SHIFTS:EXPORT on top of VIEW; CSV keeps the CI3 keys', async () => {
  const { setup } = fakeSetup();
  await request(appWith(setup, [HUB, 'ATTENDANCE.SHIFTS:VIEW']))
    .post(`${BASE}/shifts/export`)
    .set(CSRF_HEADER, 't')
    .send({})
    .expect(403);
  const res = await request(
    appWith(setup, [HUB, 'ATTENDANCE.SHIFTS:VIEW', 'ATTENDANCE.SHIFTS:EXPORT']),
  )
    .post(`${BASE}/shifts/export`)
    .set(CSRF_HEADER, 't')
    .send({})
    .expect(200);
  assert.match(res.headers['content-disposition'], /shift_data_\d{8}_\d{6}\.csv/);
  const [header, line] = res.text.split('\n');
  assert.equal(header.split(',').length, 19);
  assert.ok(header.startsWith('id,uuid,shift_name,start_date'));
  assert.ok(line.includes('"01 Jan 2026, 08:30 AM"'));
});

test('timetable and occasion exports need their EXPORT keys', async () => {
  const { setup } = fakeSetup();
  for (const [path, key] of [
    ['timetables', 'TIMETABLES'],
    ['occasions', 'OCCASIONS'],
  ]) {
    await request(appWith(setup, [HUB, `ATTENDANCE.${key}:VIEW`]))
      .post(`${BASE}/${path}/export`)
      .set(CSRF_HEADER, 't')
      .send({})
      .expect(403);
  }
});

test('writes need MANAGE and the CSRF token', async () => {
  const { setup, calls } = fakeSetup();
  const viewer = appWith(setup, [HUB, 'ATTENDANCE.SHIFTS:VIEW']);
  await request(viewer).delete(`${BASE}/shifts/${UUID}`).set(CSRF_HEADER, 't').expect(403);
  const manager = appWith(setup, [HUB, 'ATTENDANCE.SHIFTS:MANAGE']);
  await request(manager).delete(`${BASE}/shifts/${UUID}`).expect(403);
  assert.equal(calls.length, 0);
  const res = await request(manager)
    .delete(`${BASE}/shifts/${UUID}`)
    .set(CSRF_HEADER, 't')
    .expect(200);
  assert.equal(res.body.data.message, 'Shift deleted successfully.');
  assert.deepEqual(calls, [['remove', UUID]]);
});

test('a malformed uuid or id is a 400 before any data access', async () => {
  const { setup, calls } = fakeSetup();
  const app = appWith(setup, [HUB, 'ATTENDANCE.SHIFTS:MANAGE', 'ATTENDANCE.OCCASIONS:MANAGE']);
  await request(app).delete(`${BASE}/shifts/1%20OR%201=1`).set(CSRF_HEADER, 't').expect(400);
  await request(app).delete(`${BASE}/occasions/abc`).set(CSRF_HEADER, 't').expect(400);
  assert.equal(calls.length, 0);
});

test('shift choices accept any of the four VIEW keys', async () => {
  const { setup } = fakeSetup();
  const res = await request(appWith(setup, [HUB, 'ATTENDANCE.TIMESHEET:VIEW']))
    .get(`${BASE}/shifts/choices`)
    .expect(200);
  assert.equal(res.body.data[0].name, 'Day');
  await request(appWith(setup, [HUB, 'ATTENDANCE.ALERTS:VIEW']))
    .get(`${BASE}/shifts/choices`)
    .expect(403);
});

/* ------------------------------ validation ------------------------------ */

test('shift input: CI3 messages, end before start, duplicate name', async () => {
  const { setup, calls } = fakeSetup();
  const app = appWith(setup, [HUB, 'ATTENDANCE.SHIFTS:MANAGE']);
  const bad = await request(app)
    .post(`${BASE}/shifts`)
    .set(CSRF_HEADER, 't')
    .send({
      shiftName: '',
      status: 'ACTIVE',
      startDate: '2026-01-01',
      endDate: '2026-01-01',
      checkIn: '7am',
      checkOut: '16:00',
    })
    .expect(400);
  const messages = bad.body.error.details.map((d) => d.message);
  assert.ok(messages.includes('The Shift Name field is required.'));
  assert.ok(messages.includes('The Check In field must be a valid time (HH:MM).'));

  const reversed = await request(app)
    .post(`${BASE}/shifts`)
    .set(CSRF_HEADER, 't')
    .send({
      shiftName: 'X',
      status: 'ACTIVE',
      startDate: '2026-02-01',
      endDate: '2026-01-01',
      checkIn: '07:00',
      checkOut: '16:00',
    })
    .expect(400);
  assert.deepEqual(reversed.body.error.details, [
    { field: 'endDate', message: 'End Date must be on or after Start Date.' },
  ]);

  setup.shifts.nameExists = async () => true;
  const dup = await request(app)
    .post(`${BASE}/shifts`)
    .set(CSRF_HEADER, 't')
    .send({
      shiftName: 'Day',
      status: 'ACTIVE',
      startDate: '2026-01-01',
      endDate: '2026-01-02',
      checkIn: '07:00',
      checkOut: '16:00',
      weekdayOvertimeCap: '',
    })
    .expect(400);
  assert.equal(
    dup.body.error.details[0].message,
    'The Shift Name already exists. Please use a unique value.',
  );
  assert.equal(calls.length, 0);
});

test('sub shift rows: CI3 order and texts', () => {
  const issues = weekIssues([
    { punchIn: '7:00', punchOut: '', grossTime: '' },
    { punchIn: '', punchOut: '16:00', grossTime: '' },
    { punchIn: '07:00', punchOut: '', grossTime: '0:15' },
    ...Array(4).fill({ punchIn: '', punchOut: '', grossTime: '' }),
  ]);
  assert.deepEqual(
    issues.map((i) => `${i.field}:${i.message}`),
    [
      'days.0.punchIn:Punch In must be in HH:MM format.',
      'days.0.punchOut:Punch Out is required when Punch In is entered.',
      'days.1.punchIn:Punch In is required when Punch Out is entered.',
      'days.2.punchOut:Punch Out is required when Punch In is entered.',
      'days.2.grossTime:Gross Time must be in HH:MM format.',
    ],
  );
});

test('timetable employee lookup keeps the three CI3 messages', async () => {
  const { setup } = fakeSetup();
  const app = appWith(setup, [HUB, 'ATTENDANCE.TIMETABLES:VIEW']);
  const msg = async (empNo, status) =>
    (await request(app).get(`${BASE}/timetables/employee/${empNo}`).expect(status)).body;
  assert.equal((await msg('12a', 400)).error.message, 'Employee Number must be numeric.');
  assert.equal(
    (await msg('12', 400)).error.message,
    'Please enter at least 3 digits for Employee Number.',
  );
  assert.equal(
    (await msg('999', 404)).error.message,
    'Employee not found for the provided Employee Number.',
  );
  assert.equal((await msg('12345', 200)).data.fullName, 'A');
});

test('occasion create records the user name and validates shift ids', async () => {
  const { setup, calls } = fakeSetup();
  const app = appWith(setup, [HUB, 'ATTENDANCE.OCCASIONS:MANAGE']);
  const body = {
    occasionName: 'National Day',
    fromDate: '2026-09-23',
    toDate: '2026-09-23',
    countAsPresent: 'Y',
    paidHoliday: 'Y',
    isActive: 'Y',
    shiftIds: ['3', '3', ' 5'],
  };
  await request(app).post(`${BASE}/occasions`).set(CSRF_HEADER, 't').send(body).expect(201);
  assert.equal(calls[0][2], 'jdoe');
  assert.equal(calls[0][1].occasionType, null);
  await request(app)
    .post(`${BASE}/occasions`)
    .set(CSRF_HEADER, 't')
    .send({ ...body, shiftIds: ['1) OR (1=1'] })
    .expect(400);
  assert.equal(normalizeShiftIds(['3', '3', ' 5', '']), '3,5');
  assert.equal(normalizeShiftIds([]), null);
});

/* ------------------------------ repositories ------------------------------ */

test('shift delete: one transaction, weekly rows first, refused while timetables use it', async () => {
  let active = 0;
  const { db, statements, events } = scriptedDb(({ sql }) => {
    if (sql.startsWith('SELECT ID FROM')) return { rows: [{ ID: 7 }] };
    if (sql.startsWith('SELECT COUNT(1)')) return { rows: [{ TOTAL: active }] };
    return { rowsAffected: 1 };
  });
  const shifts = shiftRepository(db);
  await shifts.remove(UUID);
  const writes = statements.filter((s) => s.sql.startsWith('DELETE'));
  assert.deepEqual(
    writes.map((s) => s.sql),
    [
      'DELETE FROM XX_DIGI_SHIFT_PR_DTL WHERE SHIFT_PR_ID = :id',
      'DELETE FROM XX_DIGI_SHIFT_PR WHERE ID = :id',
    ],
  );
  assert.ok(
    statements.every((s) => s.inTx),
    'every statement on the transaction connection',
  );
  assert.deepEqual(events, ['commit']);

  active = 2;
  statements.length = 0;
  await assert.rejects(shifts.remove(UUID), (err) => {
    assert.equal(err.statusCode, 409);
    assert.match(err.message, /assigned in 2 active timetables/);
    return true;
  });
  assert.ok(!statements.some((s) => s.sql.startsWith('DELETE')));
  assert.deepEqual(events, ['commit', 'rollback']);
});

test('db.execute refuses writes outside a transaction', async () => {
  const { db } = scriptedDb();
  await assert.rejects(db.execute('DELETE FROM X'), /inside tx/);
});

test('sub shift save upserts per day with the header status', async () => {
  const { db, statements } = scriptedDb(({ sql }) => {
    if (sql.startsWith('SELECT ID, STATUS')) return { rows: [{ ID: 7, STATUS: 'INACTIVE' }] };
    if (sql.startsWith('SELECT DAY_NO')) return { rows: [{ DAY_NO: 1 }] };
    return { rowsAffected: 1 };
  });
  const days = Array.from({ length: 7 }, (_, i) =>
    i === 0 ? { punchIn: '07:00', punchOut: '16:00', grossTime: '00:15' } : {},
  );
  const { existed } = await shiftRepository(db).saveWeek(UUID, { days });
  assert.equal(existed, true);
  const writes = statements.filter((s) => /^(UPDATE|INSERT)/.test(s.sql));
  assert.equal(writes.length, 7);
  assert.ok(writes[0].sql.startsWith('UPDATE XX_DIGI_SHIFT_PR_DTL'));
  assert.ok(writes.slice(1).every((s) => s.sql.startsWith('INSERT INTO XX_DIGI_SHIFT_PR_DTL')));
  assert.equal(writes[1].binds.weekdayName, 'Monday');
  assert.ok(writes.every((s) => s.binds.status === 'INACTIVE'));
});

test('timetable save is versioned in one transaction', async () => {
  const { db, statements, events } = scriptedDb(({ sql }) =>
    sql.startsWith('SELECT') ? { rows: [{ ID: 1, UUID: 'n' }] } : { rowsAffected: 1 },
  );
  await timetableRepository(db).saveVersion(
    {
      empNo: '00123',
      empName: 'A',
      shiftId: '7',
      startDate: '2026-01-01',
      endDate: null,
      overtimeAllowed: 'Y',
      excludeTimesheet: 'N',
    },
    UUID,
  );
  const writes = statements.filter((s) => s.inTx);
  assert.equal(writes.length, 3);
  assert.match(writes[0].sql, /SET STATUS = 'INACTIVE'.* WHERE UUID = :uuid$/);
  assert.match(writes[1].sql, /WHERE EMP_NO = :empNo AND SHIFT_ID = :shiftId/);
  assert.match(writes[2].sql, /^INSERT INTO XX_DIGI_TIMETABLE_PR/);
  assert.equal(writes[2].binds.empNo, 123);
  assert.equal(writes[2].binds.overtimeAllowed, 'Y');
  assert.deepEqual(events, ['commit']);
});

test('occasion insert returns the new id via RETURNING INTO', async () => {
  const { db, statements } = scriptedDb(({ sql }) =>
    sql.startsWith('INSERT')
      ? { rowsAffected: 1, outBinds: { newId: [42] } }
      : { rows: [{ OCCASION_ID: 42, SHIFT_ID: '3,5' }] },
  );
  const row = await occasionRepository(db).insert(
    { occasionName: 'X', fromDate: '2026-01-01', toDate: '2026-01-01', shiftIds: ['3', '5'] },
    'jdoe',
  );
  assert.equal(row.occasionId, 42);
  assert.deepEqual(row.shiftIds, ['3', '5']);
  const insert = statements.find((s) => s.sql.startsWith('INSERT'));
  assert.equal(insert.binds.shiftIds, '3,5');
  assert.equal(insert.binds.userName, 'jdoe');
  assert.equal(statements.find((s) => s.sql.startsWith('SELECT')).binds.id, 42);
});

test('list specs: sub shifts group per shift; occasion shift filter binds the id', () => {
  const tables = attendanceTables();
  const sub = buildListSql(shiftDetailListSpec(tables), {
    page: 1,
    limit: 20,
    search: '',
    filters: {},
  });
  assert.match(
    norm(sub.countSql),
    /^SELECT COUNT\(1\) AS TOTAL FROM \(SELECT 1 FROM XX_DIGI_SHIFT_PR s LEFT JOIN/,
  );
  assert.match(
    norm(sub.listSql),
    /GROUP BY s\.ID, s\.UUID, s\.SHIFT_NAME, s\.STATUS ORDER BY s\.ID DESC/,
  );
  const occ = buildListSql(occasionListSpec(tables), {
    page: 1,
    limit: 30,
    search: '',
    filters: { shiftId: '5', fromDate: '2026-01-01' },
  });
  assert.ok(norm(occ.countSql).includes("INSTR(',' || a.SHIFT_ID || ',', ',' || :b1 || ',') > 0"));
  assert.equal(occ.countBinds.b1, '5');
  assert.match(norm(occ.listSql), /ORDER BY a\.FROM_DATE DESC, a\.OCCASION_ID DESC/);
});

test('shift choices: any one VIEW key is enough, decided once from the effective permissions', async () => {
  const { anyPermission } = await import('../src/modules/attendance/routes/setup.routes.js');
  const { PERMISSIONS: P } = await import('../src/modules/attendance/attendance.constants.js');
  const keys = [P.SHIFTS_VIEW, P.TIMETABLES_VIEW, P.OCCASIONS_VIEW, P.TIMESHEET_VIEW];
  let calls = 0;
  const service = (held) => ({
    effectivePermissions: async () => {
      calls += 1;
      return held;
    },
  });
  const run = (mw) =>
    new Promise((resolve) => mw({ auth: { userId: 7 } }, {}, (err) => resolve(err ?? null)));
  const authorize = () => {
    throw new Error('per-key guards must not run when the service is available');
  };
  const timesheetOnly = [
    { moduleCode: 'ATTENDANCE', resourceCode: 'TIMESHEET', actionCode: 'VIEW' },
  ];
  assert.equal(await run(anyPermission(keys, authorize, service(timesheetOnly))), null);
  assert.equal(calls, 1);
  const denied = await run(anyPermission(keys, authorize, service([])));
  assert.equal(denied?.statusCode ?? denied?.status, 403);
});
