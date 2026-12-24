import assert from 'node:assert/strict';
import test from 'node:test';

import express from 'express';
import request from 'supertest';

import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createAttendanceServices } from '../src/modules/attendance/attendance.module.js';
import { createAttendanceRouter } from '../src/modules/attendance/attendance.routes.js';
import { createAttendanceDb } from '../src/modules/attendance/data/attendance.db.js';
import {
  conEmployeeListSpec,
  conEmployeeRepository,
  contractorListSpec,
  contractorRepository,
} from '../src/modules/attendance/data/contractors.repository.js';
import { ebsSource } from '../src/modules/attendance/data/ebsSource.js';
import { buildListSql } from '../src/modules/attendance/data/sql.js';

const BASE = '/api/v1/attendance';
const HUB = 'ATTENDANCE.HUB:VIEW';
const VIEW = 'ATTENDANCE.CONTRACTORS:VIEW';
const MANAGE = 'ATTENDANCE.CONTRACTORS:MANAGE';
const EXPORT = 'ATTENDANCE.CONTRACTORS:EXPORT';
const norm = (sql) => sql.replace(/\s+/g, ' ').trim();
const ebs = ebsSource('adw');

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

function appWith(contractors, keys, auth = { userId: '42', username: 'jdoe', csrfToken: 't' }) {
  const app = express();
  app.use(express.json());
  app.use(
    BASE,
    createAttendanceRouter({
      services: { contractors },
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

const contractorRow = {
  id: 11,
  conNumber: '30000',
  conName: 'Acme, Ltd',
  rate: '12.5',
  status: 'Active',
  startDate: '2026-01-01',
  endDate: null,
  createdBy: '42',
  createdDate: '01-JAN-26',
  updatedBy: null,
  updatedDate: null,
};
const employeeRow = {
  id: 7,
  divisionCode: 'IBM',
  division: 'AAP',
  conNumber: '30000',
  conName: 'Acme, Ltd',
  employeeNumber: '30001',
  employeeName: 'Worker One',
  iqamah: '2123456789',
  department: 'QC',
  prodDep: null,
  directBoss: null,
  directBossId: null,
  job: null,
  jobTitle: null,
  place: null,
  replacement: null,
  rate: '10',
  startDate: '2026-01-01',
  endDate: null,
  status: 'Active',
  ajeer: 'on',
  sfda: null,
  blacklist: null,
  remark: null,
  createdBy: '42',
  createdDate: '01-JAN-26',
  updatedBy: null,
  updatedDate: null,
};

function fakeContractors(overrides = {}) {
  const calls = [];
  const list = (rows) => ({
    list: async (q) => ({ items: rows, pagination: { page: q.page, limit: q.limit, total: 1 } }),
    exportRows: async () => rows,
  });
  return {
    calls,
    services: {
      contractorList: list([contractorRow]),
      employeeList: list([employeeRow]),
      contractors: {
        choices: async () => [{ conNumber: '30000', conName: 'Acme', status: 'Active', rate: '1' }],
        findByNumber: async (n) => (n === '30000' ? contractorRow : null),
        insert: async (input, user) => (calls.push(['insert', input, user]), contractorRow),
        update: async (id, input) => (
          calls.push(['update', id, input]),
          { contractor: contractorRow, changed: true }
        ),
        remove: async (id) => calls.push(['remove', id]),
      },
      employees: {
        departments: async () => ['QC'],
        jobs: async () => [{ value: '1', label: 'Operator' }],
        bosses: async () => [{ value: '1190', label: 'AL ESSA, SAAD' }],
        productionDepartments: async () => [{ value: '5', label: 'Prod' }],
        insert: async (input, user) => (calls.push(['empInsert', input, user]), employeeRow),
        update: async () => ({ employee: employeeRow, changed: false }),
        remove: async (id) => calls.push(['empRemove', id]),
      },
      ...overrides,
    },
  };
}

const validContractor = {
  conNumber: '44000',
  conName: 'New Co',
  status: 'active',
  rate: '12.50',
  startDate: '01/02/2026',
  endDate: '',
};
const validEmployee = {
  employeeName: 'Worker Two',
  conNumber: '30000',
  division: 'IBM',
  status: 'Active',
};

/* ------------------------------ access ------------------------------ */

test('contractor exports need CONTRACTORS:EXPORT on top of VIEW; CSVs keep the CI3 keys', async () => {
  const { services } = fakeContractors();
  for (const path of ['contractors', 'contractor-employees']) {
    await request(appWith(services, [HUB, VIEW]))
      .post(`${BASE}/${path}/export`)
      .set(CSRF_HEADER, 't')
      .send({})
      .expect(403);
  }
  const app = appWith(services, [HUB, VIEW, EXPORT]);
  const contractors = await request(app)
    .post(`${BASE}/contractors/export`)
    .set(CSRF_HEADER, 't')
    .send({})
    .expect(200);
  assert.match(contractors.headers['content-disposition'], /contractor_data_\d{8}_\d{6}\.csv/);
  const [header, line] = contractors.text.split('\n');
  assert.equal(
    header,
    'id,con_number,con_name,rate,status,status_display,start_date,end_date,start_date_display,end_date_display,created_by,created_date,updated_by,updated_date',
  );
  assert.ok(line.startsWith('11,30000,"Acme, Ltd",12.5,Active,Active,2026-01-01,,"01 Jan 2026",-'));
  const employees = await request(app)
    .post(`${BASE}/contractor-employees/export`)
    .set(CSRF_HEADER, 't')
    .send({})
    .expect(200);
  assert.match(employees.headers['content-disposition'], /contractor_employee_data_/);
  const keys = employees.text.split('\n')[0].split(',');
  assert.equal(keys.length, 30);
  assert.deepEqual(keys.slice(0, 3), ['id', 'division', 'con_number']);
  assert.equal(keys.at(-1), 'updated_date');
});

test('lists and lookups need CONTRACTORS:VIEW (and the hub key)', async () => {
  const { services } = fakeContractors();
  await request(appWith(services, [HUB]))
    .post(`${BASE}/contractors/list`)
    .set(CSRF_HEADER, 't')
    .send({})
    .expect(403);
  await request(appWith(services, [VIEW]))
    .get(`${BASE}/contractors/choices`)
    .expect(403);
  const app = appWith(services, [HUB, VIEW]);
  const list = await request(app)
    .post(`${BASE}/contractor-employees/list`)
    .set(CSRF_HEADER, 't')
    .send({ page: 1, limit: 30, filters: { division: 'IBM', bogus: 'x' } })
    .expect(200);
  assert.equal(list.body.data.items[0].employeeName, 'Worker One');
  const found = await request(app).get(`${BASE}/contractors/lookup?conNumber=30000`).expect(200);
  assert.equal(found.body.data.message, 'Contractor fetched successfully.');
  const missing = await request(app).get(`${BASE}/contractors/lookup?conNumber=1`).expect(404);
  assert.equal(missing.body.error.message, 'Contractor not found.');
  const blank = await request(app).get(`${BASE}/contractors/lookup`).expect(400);
  assert.equal(blank.body.error.details[0].message, 'Contractor number is required.');
});

test('writes need MANAGE and the CSRF token', async () => {
  const { services, calls } = fakeContractors();
  const viewer = appWith(services, [HUB, VIEW]);
  await request(viewer).delete(`${BASE}/contractors/11`).set(CSRF_HEADER, 't').expect(403);
  await request(viewer)
    .post(`${BASE}/contractor-employees`)
    .set(CSRF_HEADER, 't')
    .send(validEmployee)
    .expect(403);
  const manager = appWith(services, [HUB, MANAGE]);
  await request(manager).delete(`${BASE}/contractors/11`).expect(403);
  await request(manager).post(`${BASE}/contractors`).send(validContractor).expect(403);
  assert.equal(calls.length, 0);
  const res = await request(manager)
    .delete(`${BASE}/contractors/11`)
    .set(CSRF_HEADER, 't')
    .expect(200);
  assert.equal(res.body.data.message, 'Contractor deleted successfully.');
  assert.deepEqual(calls, [['remove', 11]]);
});

test('a malformed id is a 400 before any data access', async () => {
  const { services, calls } = fakeContractors();
  const app = appWith(services, [HUB, MANAGE]);
  await request(app).delete(`${BASE}/contractors/1%20OR%201=1`).set(CSRF_HEADER, 't').expect(400);
  await request(app)
    .put(`${BASE}/contractor-employees/abc`)
    .set(CSRF_HEADER, 't')
    .send(validEmployee)
    .expect(400);
  assert.equal(calls.length, 0);
});

/* ------------------------------ validation ------------------------------ */

test('contractor input: CI3 messages, normalised status and dates, reversed dates', async () => {
  const { services, calls } = fakeContractors();
  const app = appWith(services, [HUB, MANAGE]);
  const bad = await request(app)
    .post(`${BASE}/contractors`)
    .set(CSRF_HEADER, 't')
    .send({ conNumber: 'A1', conName: '', status: 'Paused', rate: 'ten', startDate: '31/02/2026' })
    .expect(400);
  const messages = bad.body.error.details.map((d) => `${d.field}:${d.message}`);
  assert.deepEqual(messages.sort(), [
    'conName:The Contractor Name field is required.',
    'conNumber:The Contractor Number field must contain only numbers.',
    'rate:The Rate field must contain only numbers.',
    'startDate:The Start Date field must be a valid date.',
    'status:The Status field must be one of: ACTIVE, INACTIVE.',
  ]);
  const long = await request(app)
    .post(`${BASE}/contractors`)
    .set(CSRF_HEADER, 't')
    .send({ ...validContractor, conName: 'x'.repeat(201) })
    .expect(400);
  assert.equal(
    long.body.error.details[0].message,
    'The Contractor Name field cannot exceed 200 characters in length.',
  );
  const reversed = await request(app)
    .post(`${BASE}/contractors`)
    .set(CSRF_HEADER, 't')
    .send({ ...validContractor, startDate: '2026-02-01', endDate: '2026-01-01' })
    .expect(400);
  assert.deepEqual(reversed.body.error.details, [
    { field: 'endDate', message: 'End Date must be on or after Start Date.' },
  ]);
  assert.equal(calls.length, 0);

  const ok = await request(app)
    .post(`${BASE}/contractors`)
    .set(CSRF_HEADER, 't')
    .send(validContractor)
    .expect(201);
  assert.equal(ok.body.data.message, 'Contractor added successfully.');
  const [, input, user] = calls[0];
  assert.deepEqual(input, {
    conNumber: '44000',
    conName: 'New Co',
    status: 'Active',
    rate: '12.50',
    startDate: '2026-02-01',
    endDate: null,
  });
  assert.equal(user, '42');
});

test('employee input: CI3 required fields; flags become "on" or null; employee number ignored', async () => {
  const { services, calls } = fakeContractors();
  const app = appWith(services, [HUB, MANAGE]);
  const bad = await request(app)
    .post(`${BASE}/contractor-employees`)
    .set(CSRF_HEADER, 't')
    .send({ replacement: 'abc' })
    .expect(400);
  const messages = bad.body.error.details.map((d) => d.message).sort();
  assert.deepEqual(messages, [
    'The Contractor field is required.',
    'The Division field is required.',
    'The Employee Name field is required.',
    'The Replacement # field must contain only numbers.',
    'The Status field is required.',
  ]);
  await request(app)
    .post(`${BASE}/contractor-employees`)
    .set(CSRF_HEADER, 't')
    .send({ ...validEmployee, employeeNumber: '999', ajeer: 'on', sfda: 'yes', remark: '' })
    .expect(201);
  const [, input] = calls[0];
  assert.equal(input.employeeNumber, undefined);
  assert.equal(input.ajeer, 'on');
  assert.equal(input.sfda, null);
  assert.equal(input.blacklist, null);
  assert.equal(input.remark, null);
});

test('employee options: a missing EBS mirror table empties only its list; other errors fail', async () => {
  const missing = Object.assign(new Error('ORA-00942: table or view does not exist'), {
    errorNum: 942,
  });
  const { services } = fakeContractors();
  services.employees.jobs = async () => {
    throw missing;
  };
  const app = appWith(services, [HUB, VIEW]);
  const res = await request(app).get(`${BASE}/contractor-employees/options`).expect(200);
  assert.deepEqual(res.body.data.jobs, []);
  assert.deepEqual(res.body.data.unavailable, ['jobs']);
  assert.equal(res.body.data.bosses[0].label, 'AL ESSA, SAAD');
  assert.equal(res.body.data.contractors[0].conNumber, '30000');
  assert.deepEqual(res.body.data.departments, ['QC']);

  services.employees.bosses = async () => {
    throw Object.assign(new Error('ORA-01017'), { errorNum: 1017 });
  };
  await request(app).get(`${BASE}/contractor-employees/options`).expect(500);
});

/* ------------------------------ repositories ------------------------------ */

test('contractor insert: identity id via RETURNING INTO, never MAX + 1, one locked transaction', async () => {
  let taken = 0;
  const { db, statements, events } = scriptedDb(({ sql }) => {
    if (sql.startsWith('SELECT COUNT(1)')) return { rows: [{ TOTAL: taken }] };
    if (sql.startsWith('INSERT')) return { rowsAffected: 1, outBinds: { newId: [1042] } };
    if (sql.startsWith('SELECT CON_ID')) return { rows: [{ CON_ID: 1042, CON_NUMBER: '44000' }] };
    return { rowsAffected: 0 };
  });
  const repo = contractorRepository(db, ebs);
  const row = await repo.insert(
    {
      conNumber: '44000',
      conName: 'New Co',
      status: 'Active',
      rate: null,
      startDate: null,
      endDate: null,
    },
    '42',
  );
  assert.equal(row.id, 1042);
  assert.ok(
    statements.every((s) => !/MAX\(/.test(s.sql)),
    'no MAX(id) + 1',
  );
  const inTx = statements.filter((s) => s.inTx).map((s) => s.sql);
  assert.equal(inTx[0], 'LOCK TABLE XX_CONTRACTOR_INFO IN SHARE ROW EXCLUSIVE MODE');
  assert.match(
    inTx[1],
    /^SELECT COUNT\(1\) AS TOTAL FROM XX_CONTRACTOR_INFO WHERE CON_NUMBER = TO_NUMBER\(:conNumber\)$/,
  );
  assert.match(
    inTx[2],
    /^INSERT INTO XX_CONTRACTOR_INFO \(CON_NUMBER,.*RETURNING CON_ID INTO :newId$/,
  );
  const insert = statements.find((s) => s.sql.startsWith('INSERT'));
  assert.equal(insert.binds.userId, '42');
  assert.equal(insert.binds.rate, null);
  assert.match(insert.binds.today, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(statements.at(-1).binds.id, 1042);
  assert.deepEqual(events, ['commit']);

  taken = 1;
  statements.length = 0;
  await assert.rejects(
    repo.insert({ conNumber: '30000', conName: 'X', status: 'Active' }, '42'),
    (err) => {
      assert.equal(err.statusCode, 400);
      assert.deepEqual(err.details, [
        {
          field: 'conNumber',
          message: 'The Contractor Number already exists. Please use a unique value.',
        },
      ]);
      return true;
    },
  );
  assert.ok(!statements.some((s) => s.sql.startsWith('INSERT')));
  assert.deepEqual(events, ['commit', 'rollback']);
});

test('contractor delete is refused (409) while employees remain; otherwise one transaction', async () => {
  let employees = 3;
  const { db, statements, events } = scriptedDb(({ sql }) => {
    if (sql.includes('FOR UPDATE')) return { rows: [{ CON_ID: 11, CON_NUMBER: '30000' }] };
    if (sql.startsWith('SELECT COUNT(1)')) return { rows: [{ TOTAL: employees }] };
    return { rowsAffected: 1 };
  });
  const repo = contractorRepository(db, ebs);
  await assert.rejects(repo.remove(11), (err) => {
    assert.equal(err.statusCode, 409);
    assert.equal(
      err.message,
      'This contractor still has 3 employees. Delete or move those employees first, or set the contractor to Inactive.',
    );
    return true;
  });
  assert.ok(!statements.some((s) => s.sql.startsWith('DELETE')));
  const check = statements.find((s) => s.sql.startsWith('SELECT COUNT(1)'));
  assert.match(
    check.sql,
    /FROM XX_CON_EMPLOYEE_INFO e WHERE e\.CON_NUMBER = TO_NUMBER\(:conNumber\)/,
  );
  assert.match(
    check.sql,
    /NOT EXISTS \(SELECT 1 FROM XX_CONTRACTOR_INFO c WHERE c\.CON_NUMBER = e\.CON_NUMBER AND c\.CON_ID <> :id\)/,
  );
  assert.deepEqual(check.binds, { conNumber: '30000', id: 11 });
  assert.deepEqual(events, ['rollback']);

  employees = 0;
  statements.length = 0;
  await repo.remove(11);
  assert.deepEqual(
    statements.map((s) => s.sql.split(' ').slice(0, 3).join(' ')),
    [
      'LOCK TABLE XX_CONTRACTOR_INFO',
      'SELECT CON_ID, TO_CHAR(CON_NUMBER)',
      'SELECT COUNT(1) AS',
      'DELETE FROM XX_CONTRACTOR_INFO',
    ],
  );
  assert.ok(statements.every((s) => s.inTx));
  assert.deepEqual(events, ['rollback', 'commit']);
});

test('contractor update/delete: unknown id is 404; an id on several rows is refused', async () => {
  let rows = [];
  const { db, statements } = scriptedDb(({ sql }) =>
    sql.includes('FOR UPDATE') ? { rows } : { rows: [{ TOTAL: 0 }] },
  );
  const repo = contractorRepository(db, ebs);
  await assert.rejects(
    repo.remove(99),
    (err) => err.statusCode === 404 && err.message === 'Contractor not found.',
  );
  rows = [{ CON_ID: 14 }, { CON_ID: 14 }];
  await assert.rejects(
    repo.update(14, { conNumber: '1', conName: 'X', status: 'Active' }, '1'),
    (err) => err.statusCode === 409,
  );
  assert.ok(!statements.some((s) => /^(UPDATE|DELETE)/.test(s.sql)));
});

test('contractor update writes only changed columns; no change = no UPDATE', async () => {
  const current = {
    CON_ID: 11,
    CON_NUMBER: '30000',
    CON_NAME: 'Acme',
    RATE: '12.5',
    STATUS: 'Active',
    START_DATE: '2026-01-01',
  };
  const { db, statements } = scriptedDb(({ sql }) =>
    sql.startsWith('SELECT CON_ID')
      ? { rows: [current] }
      : { rows: [{ TOTAL: 1 }], rowsAffected: 1 },
  );
  const repo = contractorRepository(db, ebs);
  const same = {
    conNumber: '30000',
    conName: 'Acme',
    status: 'Active',
    rate: '12.50',
    startDate: '2026-01-01',
    endDate: null,
  };
  const unchanged = await repo.update(11, same, '42');
  assert.equal(unchanged.changed, false);
  // A legacy duplicate number is not re-checked when the number does not change.
  assert.ok(!statements.some((s) => s.sql.startsWith('SELECT COUNT(1)')));
  assert.ok(!statements.some((s) => s.sql.startsWith('UPDATE')));

  const changed = await repo.update(
    11,
    { ...same, conName: 'Acme 2', endDate: '2026-12-31' },
    '42',
  );
  assert.equal(changed.changed, true);
  const update = statements.find((s) => s.sql.startsWith('UPDATE'));
  assert.match(update.sql, /SET CON_NAME = :conName, END_DATE = CASE WHEN :endDate IS NULL/);
  assert.match(
    update.sql,
    /UPDATED_BY = :userId, UPDATED_DATE = TO_DATE\(:today, 'YYYY-MM-DD'\) WHERE CON_ID = :id$/,
  );
  assert.equal(update.binds.conName, 'Acme 2');

  await assert.rejects(
    repo.update(11, { ...same, conNumber: '80000' }, '42'),
    (err) => err.statusCode === 400,
  );
});

test('employee insert: locks the contractor, next number per contractor, identity id', async () => {
  let contractor = [{ CON_ID: 11 }];
  const { db, statements, events } = scriptedDb(({ sql }) => {
    if (sql.startsWith('SELECT CON_ID')) return { rows: contractor };
    if (sql.startsWith('SELECT TO_CHAR(NVL')) return { rows: [{ NUM: '30007' }] };
    if (sql.startsWith('INSERT')) return { rowsAffected: 1, outBinds: { newId: [3349] } };
    return { rows: [{ EMP_ID: 3349, EMPLOYEE_NUMBER: '30007' }] };
  });
  const repo = conEmployeeRepository(db, ebs);
  const input = {
    ...validEmployee,
    conName: 'Acme',
    rate: null,
    replacement: '12',
    startDate: null,
    endDate: null,
    ajeer: 'on',
  };
  const row = await repo.insert(input, '42');
  assert.equal(row.id, 3349);
  const inTx = statements.filter((s) => s.inTx);
  assert.equal(
    inTx[0].sql,
    'SELECT CON_ID FROM XX_CONTRACTOR_INFO WHERE CON_NUMBER = TO_NUMBER(:conNumber) FOR UPDATE',
  );
  assert.match(
    inTx[1].sql,
    /NVL\(MAX\(EMPLOYEE_NUMBER\) \+ 1, TO_NUMBER\(:conNumber\)\).* FROM XX_CON_EMPLOYEE_INFO WHERE CON_NUMBER/,
  );
  assert.match(
    inTx[2].sql,
    /^INSERT INTO XX_CON_EMPLOYEE_INFO \(DIVISION,.*RETURNING EMP_ID INTO :newId$/,
  );
  assert.ok(!/EMP_ID,/.test(inTx[2].sql.split('VALUES')[0]), 'the id column is not inserted');
  assert.equal(inTx[2].binds.employeeNumber, '30007');
  assert.equal(inTx[2].binds.ajeer, 'on');
  assert.equal(inTx[2].binds.replacement, '12');
  assert.deepEqual(events, ['commit']);

  contractor = [];
  await assert.rejects(repo.insert(input, '42'), (err) => {
    assert.deepEqual(err.details, [
      { field: 'conNumber', message: 'The selected Contractor does not exist.' },
    ]);
    return true;
  });
  assert.deepEqual(events, ['commit', 'rollback']);
});

test('employee delete runs in a transaction; an unknown id is 404', async () => {
  let rows = [{ EMP_ID: 7 }];
  const { db, statements, events } = scriptedDb(({ sql }) =>
    sql.includes('FOR UPDATE') ? { rows } : { rowsAffected: 1 },
  );
  const repo = conEmployeeRepository(db, ebs);
  await repo.remove(7);
  assert.deepEqual(statements.at(-1), {
    sql: 'DELETE FROM XX_CON_EMPLOYEE_INFO WHERE EMP_ID = :id',
    binds: { id: 7 },
    inTx: true,
  });
  rows = [];
  await assert.rejects(
    repo.remove(8),
    (err) => err.statusCode === 404 && err.message === 'Employee not found.',
  );
  assert.deepEqual(events, ['commit', 'rollback']);
});

test('list specs: ADW-owned table names from ebsSource, every filter value a bind', () => {
  const contractors = buildListSql(contractorListSpec(ebs.tables), {
    page: 2,
    limit: 30,
    search: '',
    filters: { conNumber: '30000', conName: "O'Brien%", status: 'active' },
  });
  assert.match(
    norm(contractors.countSql),
    /^SELECT COUNT\(1\) AS TOTAL FROM XX_CONTRACTOR_INFO WHERE /,
  );
  assert.match(
    norm(contractors.listSql),
    /ORDER BY CON_ID DESC OFFSET :b3 ROWS FETCH NEXT :b4 ROWS ONLY$/,
  );
  assert.equal(contractors.countBinds.b1, "%O'BRIEN\\%%");
  assert.ok(!contractors.listSql.includes('30000'));

  const employees = buildListSql(conEmployeeListSpec(ebs.tables), {
    page: 1,
    limit: 30,
    search: 'ali',
    filters: { division: 'ALL', status: 'Active', startDate: '2026-01-01' },
  });
  assert.match(
    norm(employees.countSql),
    /FROM XX_CON_EMPLOYEE_INFO WHERE 1 = 1 AND UPPER\(TRIM\(STATUS\)\)/,
  );
  assert.match(norm(employees.listSql), /ORDER BY EMP_ID DESC/);

  const prefixed = ebsSource('adw', 'xxzp');
  assert.equal(prefixed.tables.contractorInfo, 'XXZP.XX_CONTRACTOR_INFO');
});

test('createAttendanceServices wires the contractor repositories', () => {
  const { db } = scriptedDb();
  const services = createAttendanceServices(db, { contractors: true });
  assert.deepEqual(Object.keys(services.contractors).sort(), [
    'contractorList',
    'contractors',
    'employeeList',
    'employees',
  ]);
});

test('contractor routes exist only with ATTENDANCE_CONTRACTORS_ENABLED', () => {
  const { db } = scriptedDb();
  assert.equal(createAttendanceServices(db).contractors, null);
  assert.ok(createAttendanceServices(db, { contractors: true }).contractors.contractors);
});

test('contractor number change is refused (409) while employees remain, allowed without', async () => {
  let employees = 1;
  const { db, statements, events } = scriptedDb(({ sql }) => {
    if (sql.includes('XX_CON_EMPLOYEE_INFO e')) return { rows: [{ TOTAL: employees }] };
    if (sql.startsWith('SELECT COUNT(1)')) return { rows: [{ TOTAL: 0 }] };
    if (sql.startsWith('SELECT')) return { rows: [{ CON_ID: 11, CON_NUMBER: '30000' }] };
    return { rowsAffected: 1 };
  });
  const repo = contractorRepository(db, ebs);
  await assert.rejects(repo.update(11, { conNumber: '30001' }, '42'), (err) => {
    assert.equal(err.statusCode, 409);
    assert.match(err.message, /cannot be changed: this contractor still has 1 employee\. Delete/);
    return true;
  });
  assert.ok(!statements.some((s) => s.sql.startsWith('UPDATE')));
  assert.deepEqual(events, ['rollback']);

  employees = 0;
  assert.equal((await repo.update(11, { conNumber: '30001' }, '42')).changed, true);
  assert.ok(statements.some((s) => s.sql.startsWith('UPDATE XX_CONTRACTOR_INFO')));
  assert.deepEqual(events, ['rollback', 'commit']);
});

test('contractor employees: Fusion ids and CI3 codes are the same divisions', () => {
  const spec = conEmployeeListSpec(ebs.tables);
  assert.match(spec.select, /'300000003618177', 'AAP'/);
  assert.match(spec.select, /'300000003618190', 'PKG'/);
  const bindsFor = (division) =>
    Object.values(
      buildListSql(spec, { page: 1, limit: 30, search: '', filters: { division } }).countBinds,
    );
  assert.deepEqual(bindsFor('300000003618190'), ['300000003618190', 'Z3P']);
  assert.deepEqual(bindsFor('IBM'), ['300000003618177', 'IBM']);
  assert.deepEqual(bindsFor('OTHER'), ['OTHER']);
  assert.deepEqual(bindsFor('ALL'), []);
});
