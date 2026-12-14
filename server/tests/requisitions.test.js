'use strict';

/*
 * Personal Requisition Form CRUD API tests (README_personal_requisition_form.md).
 *
 * Contract under test: INSERT / READ / UPDATE / DELETE / LISTING WITH FILTERS, the attachment
 * sub-routes and the six lookups, through the real Express app, guards, multer parsing and Joi
 * validation, with an in-memory repository double injected through `requisitionRepository` and
 * a memory storage double through `requisitionStorage`. SQL itself is not exercised here; a
 * read-only verification script against TEST (pattern of scripts/verify-auth-sql.js) is listed
 * as a follow-up before merge.
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import request from 'supertest';

import { createAuthStore, testAuthConfig } from './helpers/authFakes.js';
import { installRbac, signIn } from './helpers/rbacFakes.js';
import { installRequisitions } from './helpers/requisitionFakes.js';
import { createApp } from '../src/app.js';
import {
  createRequisitionWorkflowHandler,
  STATUS_BY_OUTCOME,
} from '../src/modules/hr/recruitment/personnel-requisition/requisition.workflow.js';
import * as requisitionRepository from '../src/modules/hr/recruitment/personnel-requisition/requisition.repository.js';

const BASE = '/api/v1/hr/requisitions';

/** Full valid JSON payload for POST (README §3.2); omitted fields exercise the §9 defaults. */
const BODY = {
  requestDate: '2026-10-25',
  jobName: 'Machine Operator',
  jobId: '10',
  deptId: '55',
  deptName: 'Production',
  sectionId: 'Production Section',
  sectionName: 'Production Section',
  dateNeeded: '2026-11-15',
  reasonOfReq: 'Addition',
  reason: 'New headcount for the line',
};

/** The same payload as multipart form fields (insert/update also accept multipart). */
const asForm = (req, body = BODY) => {
  for (const [key, value] of Object.entries(body)) req.field(key, String(value));
  return req;
};

// PUT never carries requestDate (README §5.1: REQUEST_DATE is frozen).
const PUT_BODY = Object.fromEntries(Object.entries(BODY).filter(([key]) => key !== 'requestDate'));

it('queries the actual employee-master DEPARTMENT → COST_CENTER → JOB mapping', async () => {
  const statements = [];
  const connection = {
    async execute(sql, binds) {
      statements.push({ sql, binds });
      if (/COST_CENTER AS SECTION/.test(sql)) return { rows: [{ SECTION: 'Development' }] };
      if (/JOB_TITLE AS NAME/.test(sql)) return { rows: [{ JOB_ID: '7', NAME: 'Developer' }] };
      if (/COUNT\(\*\) AS CNT/.test(sql)) return { rows: [{ CNT: 1 }] };
      return { rows: [{ ORGANIZATION_ID: '4', NAME: 'IT' }] };
    },
  };

  await requisitionRepository.listDepartments(connection);
  await requisitionRepository.listSections(connection, '4', 'IT');
  await requisitionRepository.listJobTitlesForOrganization(connection, '4', 'Development');
  await requisitionRepository.requisitionOrganizationMatch(connection, {
    departmentId: '4',
    departmentName: 'IT',
    sectionId: 'Development',
    sectionName: 'Development',
    jobId: '7',
    jobName: 'Developer',
  });

  assert.match(statements[0].sql, /ORGANIZATION_ID, DEPARTMENT AS NAME/);
  assert.match(statements[1].sql, /COST_CENTER AS SECTION/);
  assert.deepEqual(statements[1].binds, { departmentId: '4', departmentName: 'IT' });
  assert.match(statements[2].sql, /COST_CENTER/);
  assert.deepEqual(statements[2].binds, { departmentId: '4', sectionId: 'Development' });
  assert.match(statements[3].sql, /DEPARTMENT/);
  assert.match(statements[3].sql, /COST_CENTER/);
  assert.match(statements[3].sql, /JOB_ID/);
});

function setup(api = {}) {
  const store = createAuthStore();
  const rbac = installRbac(store, { syncPrivilegeFlags: true });

  const person = (employeeNumber, fullName) => {
    store.addEmployee({ employeeNumber, username: `user.${employeeNumber}`, fullName });
    return store.addUser(employeeNumber, { passwordHash: 'argon2-hash-placeholder' });
  };
  const hrUser = person('1001', 'Hala HR');
  const managerUser = person('2001', 'Mona Manager');
  const staffUser = person('2002', 'Sam Staff');
  const strangerUser = person('3001', 'Nada None');
  const nobody = person('4001', 'Noor Nobody');

  // Mirrors the owner-registered Oracle catalogue (module HR, resource REQUISITIONS);
  // in memory.
  const requisitionsModule = rbac.addModule('HR');
  const requisitions = rbac.addResource(requisitionsModule, 'REQUISITIONS');
  const permissions = {
    VIEW: rbac.addPermission(requisitions, 'VIEW'),
    CREATE: rbac.addPermission(requisitions, 'CREATE'),
    UPDATE: rbac.addPermission(requisitions, 'UPDATE'),
    DELETE: rbac.addPermission(requisitions, 'DELETE'),
    MANAGE_ATTACHMENTS: rbac.addPermission(requisitions, 'MANAGE_ATTACHMENTS'),
  };

  const hrRole = rbac.addRole('REQUISITION_HR');
  for (const permission of Object.values(permissions)) rbac.grant(hrRole, permission);
  rbac.assign(hrUser, hrRole);

  const managerRole = rbac.addRole('REQUISITION_MANAGER');
  for (const action of ['VIEW', 'CREATE', 'UPDATE', 'DELETE']) {
    rbac.grant(managerRole, permissions[action]);
  }
  rbac.assign(managerUser, managerRole);

  const staffRole = rbac.addRole('REQUISITION_STAFF');
  rbac.grant(staffRole, permissions.VIEW);
  rbac.grant(staffRole, permissions.CREATE);
  rbac.assign(staffUser, staffRole);

  installRequisitions(store, {
    hrUserIds: [hrUser.userId],
    empMaster: [
      {
        userId: hrUser.userId,
        employeeNumber: '1001',
        fullName: 'Hala HR',
        supervisorName: 'Big Boss',
        jobId: '40',
        jobTitle: 'HR Officer',
        basicSalary: 15000,
        emailAddress: 'hala@example.com',
      },
      {
        userId: managerUser.userId,
        employeeNumber: '2001',
        fullName: 'Mona Manager',
        supervisorName: null,
        jobId: '20',
        jobTitle: 'Production Manager',
        basicSalary: 20000,
        emailAddress: 'mona@example.com',
      },
      {
        userId: staffUser.userId,
        employeeNumber: '2002',
        fullName: 'Sam Staff',
        supervisorName: 'Mona Manager',
        jobId: '10',
        jobTitle: 'Machine Operator',
        organizationId: '55',
        department: 'Production',
        costCenter: 'Production Section',
        basicSalary: 8000,
        emailAddress: 'sam@example.com',
      },
      {
        employeeNumber: '2003',
        fullName: 'Forklift Operator',
        jobId: '11',
        jobTitle: 'Forklift Operator',
        organizationId: '55',
        department: 'Production',
        costCenter: 'Production Section',
      },
      {
        userId: strangerUser.userId,
        employeeNumber: '3001',
        fullName: 'Nada None',
        supervisorName: 'Someone Else',
        jobId: '30',
        jobTitle: 'Warehouse Supervisor',
        basicSalary: 9000,
        emailAddress: 'nada@example.com',
      },
    ],
    deptMaster: [
      { orgId: 55, name: 'Production' },
      { orgId: 70, name: 'Warehouse' },
    ],
  });

  // Same wiring as createTestApp, plus the requisition repository and storage doubles.
  const app = createApp(testAuthConfig(), {
    checkReadiness: async () => ({ LOW: true, HIGH: true }),
    api: {
      db: store.db,
      authRepository: store.authRepository,
      sessionRepository: store.sessionRepository,
      auditRepository: store.auditRepository,
      authorizationRepository: store.authorizationRepository,
      rbacRepository: store.rbacRepository,
      requisitionRepository: store.requisitionRepository,
      requisitionStorage: store.requisitionStorage,
      // Workflow Manager V2 double (no approval cycles) unless a test brings its own.
      wf2Runtime: fakeWorkflowRuntime(),
      ...api,
    },
  });

  return {
    store,
    rbac,
    permissions,
    hrUser,
    managerUser,
    staffUser,
    strangerUser,
    nobody,
    app,
    seedRequisition: store.seedRequisition,
  };
}

describe('requisition API', () => {
  let f;
  let hr; // session of the HR user (all five actions)
  let manager; // non-HR (VIEW/CREATE/UPDATE/DELETE; supervises Sam Staff)
  let staff; // non-HR (VIEW/CREATE only)
  let anonymous; // authenticated user with no grants

  beforeEach(async () => {
    f = setup();
    hr = await signIn(f.store, f.hrUser);
    manager = await signIn(f.store, f.managerUser);
    staff = await signIn(f.store, f.staffUser);
    anonymous = await signIn(f.store, f.nobody);
  });

  const get = (path, session = hr) =>
    request(f.app).get(`${BASE}${path}`).set('Cookie', session.cookie);
  const send = (method, path, session = hr, body) => {
    const req = request(f.app)
      [method](`${BASE}${path}`)
      .set('Cookie', session.cookie)
      .set('X-CSRF-Token', session.csrf);
    return body === undefined ? req : req.send(body);
  };
  const upload = (method, path, session = hr) =>
    request(f.app)
      [method](`${BASE}${path}`)
      .set('Cookie', session.cookie)
      .set('X-CSRF-Token', session.csrf);
  const audits = (code) => f.store.auditEvents(code);
  const assertForbidden = (res, reasonCode) => {
    assert.equal(res.status, 403, JSON.stringify(res.body));
    assert.equal(res.body.error.code, 'FORBIDDEN');
    assert.equal(audits('ACCESS_DENIED').at(-1).reasonCode, reasonCode);
  };

  describe('access control', () => {
    it('rejects unauthenticated callers with 401 on every verb', async () => {
      assert.equal((await request(f.app).get(BASE)).status, 401);
      assert.equal((await request(f.app).get(`${BASE}/100000`)).status, 401);
      assert.equal((await request(f.app).post(BASE).send(BODY)).status, 401);
      assert.equal((await request(f.app).put(`${BASE}/100000`).send(BODY)).status, 401);
      assert.equal((await request(f.app).delete(`${BASE}/100000`)).status, 401);
      assert.equal((await request(f.app).post(`${BASE}/100000/attachments`)).status, 401);
      assert.equal((await request(f.app).delete(`${BASE}/100000/attachments/1`)).status, 401);
      assert.equal((await request(f.app).get(`${BASE}/lookups/job-titles`)).status, 401);
      assert.equal((await request(f.app).get(`${BASE}/lookups/filter-options`)).status, 401);
    });

    it('denies a user without the permission (default deny) with 403 and audits NO_GRANT', async () => {
      assertForbidden(await get('/', anonymous), 'NO_GRANT');
      assertForbidden(await send('post', '/', anonymous, BODY), 'NO_GRANT');
    });

    it('lets an explicit DENY override a role grant on CREATE', async () => {
      f.rbac.override(f.staffUser, f.permissions.CREATE, 'DENY');
      assertForbidden(await send('post', '/', staff, BODY), 'EXPLICIT_DENY');
      assert.equal(f.store.state.requisitionForm.headers.length, 0);
    });

    it('requires the CSRF token on every unsafe method', async () => {
      const noCsrf = (method, path) =>
        request(f.app)[method](`${BASE}${path}`).set('Cookie', hr.cookie);
      for (const [method, path] of [
        ['post', '/'],
        ['put', '/100000'],
        ['delete', '/100000'],
        ['post', '/100000/attachments'],
        ['delete', '/100000/attachments/1'],
      ]) {
        const res = await noCsrf(method, path);
        assert.equal(res.status, 403, `${method} ${path}`);
        assert.equal(res.body.error.code, 'CSRF_REJECTED');
      }
      assert.equal(audits('ACCESS_DENIED').at(-1).reasonCode, 'CSRF_TOKEN_MISSING');
    });
  });

  describe('insert (POST /)', () => {
    it('rejects a job title from a different department or section', async () => {
      const invalid = await send('post', '/', manager, {
        ...BODY,
        deptId: '70',
        deptName: 'Warehouse',
      });
      assert.equal(invalid.status, 400);
      assert.equal(invalid.body.error.details[0].field, 'jobId');
      assert.match(
        invalid.body.error.details[0].message,
        /mapped to the selected department and section/,
      );
    });

    it('creates a Draft with server-set requestor, defaults and no literal nulls', async () => {
      const res = await send('post', '/', staff, BODY);
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.equal(res.body.data.requisitionId, '100000');
      assert.equal(res.body.data.requisitionNumber, '100000');

      const read = await get('/100000', staff);
      assert.equal(read.status, 200);
      const data = read.body.data;
      assert.equal(data.requisitionStatus, 'Draft'); // the only status this API writes (§11)
      assert.equal(data.requesterName, 'Sam Staff'); // server-set from the employee master (§3.2)
      assert.equal(data.requestedBy, '2002');
      assert.equal(data.createdBy, f.staffUser.employeeNumber);
      assert.equal(data.requestDate, '25-Oct-26'); // stored legacy form (§3.1)
      assert.equal(data.dateNeeded, '15-Nov-26');
      assert.equal(data.budgeted, 'N');
      assert.equal(data.budgetedSal, 0);
      assert.equal(data.gccExp, '0 - 2');
      assert.equal(data.skills, null); // the legacy literal 'null' quirk is not reproduced (§9)
      assert.equal(data.ticketStatus, 'Open');
      assert.deepEqual(data.attachments, []);
    });

    it('requires replacementFor for Replacement and reason for Addition', async () => {
      const replacement = { ...BODY, reasonOfReq: 'Replacement' };
      delete replacement.reason;
      const res = await send('post', '/', hr, replacement);
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');

      const addition = { ...BODY, reasonOfReq: 'Addition' };
      delete addition.reason;
      assert.equal((await send('post', '/', hr, addition)).status, 400);
    });

    it('rejects unknown body fields and invalid enums', async () => {
      assert.equal((await send('post', '/', hr, { ...BODY, status: 'Approved' })).status, 400);
      assert.equal((await send('post', '/', hr, { ...BODY, budgeted: 'X' })).status, 400);
      assert.equal(
        (await send('post', '/', hr, { ...BODY, requestDate: 'yesterday' })).status,
        400,
      );
    });

    it('rejects short remarks and zero or over-precision budgeted salaries', async () => {
      for (const [field, value] of [
        ['remark', 'abc'],
        ['budgetedSal', 0],
        ['budgetedSal', '00000'],
        ['budgetedSal', '100.001'],
      ]) {
        const res = await send(
          'post',
          '/',
          manager,
          field === 'remark'
            ? { ...BODY, [field]: value }
            : { ...BODY, budgeted: 'Y', budgetedSal: value },
        );
        assert.equal(res.status, 400, `${field}=${value}`);
        assert.equal(res.body.error.details[0].field, field);
        assert.equal(f.store.state.requisitionForm.headers.length, 0);
      }
      const valid = await send('post', '/', manager, {
        ...BODY,
        remark: 'Four character note',
        budgeted: 'Y',
        budgetedSal: '0.01',
      });
      assert.equal(valid.status, 201, JSON.stringify(valid.body));
    });

    it('starts HR-created requisitions Open without fabricating acceptance dates', async () => {
      const res = await send('post', '/', hr, { ...BODY, ticketStatus: 'Accepted' });
      assert.equal(res.status, 400);
      const created = await send('post', '/', hr, BODY);
      assert.equal(created.status, 201, JSON.stringify(created.body));
      const { body } = await get(`/${created.body.data.requisitionId}`, hr);
      const { data } = body;
      assert.equal(data.ticketStatus, 'Open');
      assert.equal(data.acceptedDate, null);
      assert.equal(data.closedDate, null);
    });

    it('refuses a non-empty ticketStatus from a non-HR caller with 400', async () => {
      const res = await send('post', '/', staff, { ...BODY, ticketStatus: 'Open' });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.details[0].field, 'ticketStatus');
      assert.equal((await send('post', '/', staff, { ...BODY, ticketStatus: '' })).status, 400);
    });

    it('accepts a multipart insert with files, writing rows and bytes together', async () => {
      const res = await asForm(upload('post', '/', staff))
        .attach('files', Buffer.from('%PDF-1.4 cv'), 'cv.pdf')
        .attach('files', Buffer.from('%PDF-1.4 cert'), 'cert.pdf');
      assert.equal(res.status, 201, JSON.stringify(res.body));

      const { body } = await get(`/${res.body.data.requisitionId}`, staff);
      assert.deepEqual(
        body.data.attachments.map((a) => a.fileName),
        ['cv.pdf', 'cert.pdf'],
      );
      assert.equal(f.store.requisitionStorage.inventory.length, 2);
    });

    it('rejects disallowed extensions and excess file counts with 400', async () => {
      const bad = await asForm(upload('post', '/', staff)).attach(
        'files',
        Buffer.from('MZ'),
        'malware.exe',
      );
      assert.equal(bad.status, 400);
      assert.equal(bad.body.error.details[0].field, 'files');

      let tooMany = upload('post', '/', staff);
      for (let index = 1; index <= 11; index += 1) {
        tooMany = tooMany.attach('files', Buffer.from('%PDF-1.4\n'), `file${index}.pdf`);
      }
      assert.equal((await asForm(tooMany)).status, 400);
      assert.equal(f.store.state.requisitionForm.headers.length, 0);
    });

    it('rolls the header back when a physical file write fails mid-transaction', async () => {
      f.store.requisitionStorage.failures.save = 2; // first file lands, second fails
      const res = await asForm(upload('post', '/', staff))
        .attach('files', Buffer.from('%PDF-1.4 one'), 'one.pdf')
        .attach('files', Buffer.from('%PDF-1.4 two'), 'two.pdf');
      assert.equal(res.status, 500);
      assert.equal(f.store.state.requisitionForm.headers.length, 0); // rolled back
      assert.equal(f.store.state.requisitionForm.attachments.length, 0);
      assert.equal(f.store.requisitionStorage.inventory.length, 0); // compensated
    });
  });

  describe('read (GET /:requisitionId)', () => {
    it('returns the header with its attachments and empty array when none', async () => {
      const id = f.seedRequisition({ createdBy: f.hrUser.userId, attachments: ['cv.pdf'] });
      const res = await get(`/${id}`);
      assert.equal(res.status, 200);
      assert.equal(res.body.data.requisitionId, id);
      assert.deepEqual(
        res.body.data.attachments.map((a) => a.fileName),
        ['cv.pdf'],
      );
    });

    it('applies §7.4 scope for non-HR callers: own and supervised rows only', async () => {
      const own = f.seedRequisition({ createdBy: f.managerUser.userId });
      const supervised = f.seedRequisition({ createdBy: f.staffUser.userId });
      const hidden = f.seedRequisition({ createdBy: f.strangerUser.userId });

      assert.equal((await get(`/${own}`, manager)).status, 200);
      assert.equal((await get(`/${supervised}`, manager)).status, 200); // Sam reports to Mona
      assert.equal((await get(`/${hidden}`, manager)).status, 404); // out of scope looks like 404
      assert.equal((await get(`/${hidden}`, hr)).status, 200); // HR sees everything
    });

    it('returns 404 for unknown ids and 400 for malformed ones', async () => {
      assert.equal((await get('/999999')).status, 404);
      for (const badId of ['abc', '0', '01', '100000000000000000000']) {
        assert.equal((await get(`/${badId}`)).status, 400, badId);
      }
    });
  });

  describe('listing (GET /)', () => {
    it('scopes the listing for non-HR callers and lets HR see everything', async () => {
      f.seedRequisition({ createdBy: f.managerUser.userId, jobName: 'A' });
      f.seedRequisition({ createdBy: f.staffUser.userId, jobName: 'B' });
      f.seedRequisition({ createdBy: f.strangerUser.userId, jobName: 'C' });
      f.seedRequisition({ createdBy: f.hrUser.userId, jobName: 'D' });

      const asManager = await get('/', manager);
      assert.deepEqual(asManager.body.data.map((row) => row.jobName).sort(), ['A', 'B']);
      assert.equal(asManager.body.pagination.total, 2);

      const asHr = await get('/', hr);
      assert.equal(asHr.body.pagination.total, 4);
    });

    it('honours createdBy for HR callers and ignores it for everyone else', async () => {
      f.seedRequisition({ createdBy: f.managerUser.userId, jobName: 'Manager row' });
      f.seedRequisition({ createdBy: f.strangerUser.userId, jobName: 'Stranger row' });

      const filtered = await get(`/?createdBy=${f.managerUser.userId}`, hr);
      assert.deepEqual(
        filtered.body.data.map((row) => row.jobName),
        ['Manager row'],
      );

      const bypass = await get(`/?createdBy=${f.strangerUser.userId}`, manager);
      assert.deepEqual(
        bypass.body.data.map((row) => row.jobName),
        ['Manager row'],
      ); // scope wins
    });

    it('filters by status, ticket status (NVL Open), reason, search and dates', async () => {
      f.seedRequisition({ createdBy: f.hrUser.userId, jobName: 'Forklift Operator' });
      f.seedRequisition({
        createdBy: f.hrUser.userId,
        requisitionStatus: 'Approved',
        ticketStatus: 'Accepted',
        acceptedDate: '01-Oct-26',
        reasonOfReq: 'Replacement',
        replacementFor: 'Ali Staff',
        requestDate: '01-Oct-26',
      });
      f.seedRequisition({
        createdBy: f.hrUser.userId,
        jobName: 'Warehouse Selector',
        requestDate: '25-Oct-26',
      });

      assert.equal((await get('/?requisitionStatus=Draft', hr)).body.pagination.total, 2);
      assert.equal((await get('/?ticketStatus=Open', hr)).body.pagination.total, 2); // NVL(ATTRIBUTE1,'Open')
      assert.equal((await get('/?ticketStatus=Accepted', hr)).body.pagination.total, 1);
      assert.equal((await get('/?reasonOfReq=Replacement', hr)).body.pagination.total, 1);
      const search = await get('/?search=forklift', hr);
      assert.deepEqual(
        search.body.data.map((row) => row.jobName),
        ['Forklift Operator'],
      );
      assert.equal((await get('/?dateFrom=2026-10-20', hr)).body.pagination.total, 1);
      assert.equal((await get('/?dateTo=2026-10-01', hr)).body.pagination.total, 1);
      const exact = await get(
        `/?requisitionId=${f.seedRequisition({ createdBy: f.hrUser.userId })}`,
        hr,
      );
      assert.equal(exact.body.pagination.total, 1);
    });

    it('paginates with the §7.1 bounds and rejects out-of-range values', async () => {
      for (let index = 0; index < 25; index += 1) f.seedRequisition({ createdBy: f.hrUser.userId });

      const first = await get('/', hr);
      assert.equal(first.body.data.length, 20); // default pageSize
      assert.deepEqual(first.body.pagination, {
        page: 1,
        limit: 20,
        total: 25,
        totalPages: 2,
        hasNextPage: true,
        hasPreviousPage: false,
      });
      const second = await get('/?page=2', hr);
      assert.equal(second.body.data.length, 5);
      assert.equal(second.body.pagination.hasNextPage, false);

      assert.equal((await get('/?page=0', hr)).status, 400);
      assert.equal((await get('/?pageSize=101', hr)).status, 400);
    });

    it('sorts by the allowlisted columns in both directions', async () => {
      f.seedRequisition({ createdBy: f.hrUser.userId, dateNeeded: '03-Nov-26' });
      f.seedRequisition({ createdBy: f.hrUser.userId, dateNeeded: '01-Nov-26' });
      f.seedRequisition({ createdBy: f.hrUser.userId, dateNeeded: '02-Nov-26' });

      const asc = await get('/?sortBy=dateNeeded&sortDir=asc', hr);
      assert.deepEqual(
        asc.body.data.map((row) => row.dateNeeded),
        ['01-Nov-26', '02-Nov-26', '03-Nov-26'],
      );
      const desc = await get('/?sortBy=dateNeeded&sortDir=desc', hr);
      assert.equal(desc.body.data[0].dateNeeded, '03-Nov-26');
      assert.equal((await get('/?sortBy=secretColumn', hr)).status, 400);
    });
  });

  describe('update (PUT /:requisitionId)', () => {
    it('updates the business fields and the audit trio but never the frozen columns', async () => {
      const id = f.seedRequisition({ createdBy: f.managerUser.userId });
      const res = await send('put', `/${id}`, manager, {
        ...PUT_BODY,
        jobId: '11',
        jobName: 'Forklift Operator',
        budgeted: 'Y',
        budgetedSal: 5000,
        skills: 'Forklift licence',
      });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual(res.body.data, { requisitionId: id });

      const { body } = await get(`/${id}`, manager);
      assert.equal(body.data.jobName, 'Forklift Operator');
      assert.equal(body.data.budgeted, 'Y');
      assert.equal(body.data.skills, 'Forklift licence');
      assert.equal(body.data.updatedBy, f.managerUser.employeeNumber);
      // Frozen (README §5.1): never updated.
      assert.equal(body.data.requisitionStatus, 'Draft');
      assert.equal(body.data.requestDate, '19-Oct-26');
      assert.equal(body.data.requesterName, 'Seeded Requester');
      assert.equal(body.data.requestedBy, '1001');
      assert.equal(body.data.requisitionNumber, id);
    });

    it('allows recruitment actions only for HR on Approved requisitions and audits every change', async () => {
      const draft = f.seedRequisition({ createdBy: f.hrUser.userId });
      const approved = f.seedRequisition({
        createdBy: f.hrUser.userId,
        requisitionStatus: 'Approved',
      });
      const action = { action: 'hold', expectedStatus: 'Open', reason: 'Budget review' };
      assert.equal((await send('post', `/${draft}/recruitment-status`, hr, action)).status, 409);
      assert.equal(
        (await send('post', `/${approved}/recruitment-status`, manager, action)).status,
        403,
      );
      assert.equal(
        (
          await send('post', `/${approved}/recruitment-status`, hr, {
            ...action,
            expectedStatus: 'Accepted',
          })
        ).status,
        409,
      );
      assert.equal((await send('post', `/${approved}/recruitment-status`, hr, action)).status, 200);
      const event = f.store.auditEvents('RECRUITMENT_STATUS_CHANGED').at(-1);
      const details = JSON.parse(event.eventDetails);
      assert.equal(event.createdBy, f.hrUser.userId);
      assert.ok(event.createdAt);
      assert.deepEqual(
        [details.oldValue, details.newValue, details.reason],
        ['Open', 'On Hold', 'Budget review'],
      );
      assert.ok(details.changedAt);
      assert.deepEqual((await get(`/${draft}`, hr)).body.data.recruitmentActions, []);
      assert.deepEqual((await get(`/${approved}`, hr)).body.data.recruitmentActions, [
        'reopen',
        'cancel',
      ]);
      assert.equal(
        (
          await send('post', `/${approved}/recruitment-status`, hr, {
            action: 'reopen',
            expectedStatus: 'On Hold',
          })
        ).status,
        200,
      );
      assert.equal((await get(`/${approved}`, hr)).body.data.ticketStatus, 'Open');
    });

    it('rolls back a recruitment action if its audit cannot be written', async () => {
      const id = f.seedRequisition({ createdBy: f.hrUser.userId, requisitionStatus: 'Approved' });
      const original = f.store.auditRepository.insertAuditEvent;
      f.store.auditRepository.insertAuditEvent = async (connection, event) => {
        if (event.eventCode === 'RECRUITMENT_STATUS_CHANGED') throw new Error('audit unavailable');
        return original(connection, event);
      };
      assert.equal(
        (
          await send('post', `/${id}/recruitment-status`, hr, {
            action: 'hold',
            expectedStatus: 'Open',
          })
        ).status,
        500,
      );
      assert.equal((await get(`/${id}`, hr)).body.data.ticketStatus, 'Open');
    });

    it('requires offer acceptance before filling and never changes approval status', async () => {
      const id = f.seedRequisition({
        createdBy: f.hrUser.userId,
        requisitionStatus: 'Approved',
        ticketStatus: 'Open',
      });
      for (const ticketStatus of ['Accepted', 'Close']) {
        assert.equal((await send('put', `/${id}`, hr, { ...PUT_BODY, ticketStatus })).status, 400);
      }
      for (const [action, expectedStatus, ticketStatus] of [
        ['hold', 'Open', 'On Hold'],
        ['cancel', 'On Hold', 'Cancelled'],
      ]) {
        assert.equal(
          (
            await send('post', `/${id}/recruitment-status`, hr, {
              action,
              expectedStatus,
              reason: 'Hiring plan changed',
            })
          ).status,
          200,
        );
        assert.equal(
          (await get(`/?ticketStatus=${encodeURIComponent(ticketStatus)}`, hr)).body.pagination
            .total,
          1,
        );
      }
      const accepted = f.seedRequisition({
        createdBy: f.hrUser.userId,
        requisitionStatus: 'Approved',
        ticketStatus: 'Accepted',
        acceptedDate: '01-Oct-26',
      });
      assert.equal(
        (
          await send('post', `/${accepted}/recruitment-status`, hr, {
            action: 'fill',
            expectedStatus: 'Accepted',
          })
        ).status,
        200,
      );
      const read = await get(`/${accepted}`, hr);
      assert.equal(read.body.data.requisitionStatus, 'Approved');
      assert.equal(read.body.data.acceptedDate, '01-Oct-26');
      assert.equal(read.body.data.closedDate, '19-Oct-26');
    });

    it('preserves the other ticket date while the status stands (corrected §5.1)', async () => {
      const id = f.seedRequisition({
        createdBy: f.hrUser.userId,
        ticketStatus: 'Accepted',
        acceptedDate: '01-Oct-26',
        closedDate: '05-Oct-26',
      });
      assert.equal((await send('put', `/${id}`, hr, PUT_BODY)).status, 200);
      const { body } = await get(`/${id}`, hr);
      assert.equal(body.data.acceptedDate, '01-Oct-26');
      assert.equal(body.data.closedDate, '05-Oct-26'); // NOT wiped (the legacy bug)
    });

    it('preserves recruitment dates and rejects clearing the status to blank', async () => {
      const kept = f.seedRequisition({
        createdBy: f.hrUser.userId,
        ticketStatus: 'Close',
        closedDate: '10-Oct-26',
      });
      await send('put', `/${kept}`, hr, PUT_BODY);
      const keptRead = await get(`/${kept}`, hr);
      assert.equal(keptRead.body.data.ticketStatus, 'Close');
      assert.equal(keptRead.body.data.closedDate, '10-Oct-26');

      assert.equal(
        (await send('put', `/${kept}`, hr, { ...PUT_BODY, ticketStatus: '' })).status,
        400,
      );
      const cleared = await get(`/${kept}`, hr);
      assert.equal(cleared.body.data.ticketStatus, 'Close');
      assert.equal(cleared.body.data.closedDate, '10-Oct-26');
    });

    it('refuses ticketStatus from non-HR callers and gates non-Draft rows with 409', async () => {
      const own = f.seedRequisition({ createdBy: f.managerUser.userId });
      assert.equal(
        (await send('put', `/${own}`, manager, { ...PUT_BODY, ticketStatus: 'Open' })).status,
        400,
      );

      const approved = f.seedRequisition({
        createdBy: f.managerUser.userId,
        requisitionStatus: 'Approved',
      });
      const gated = await send('put', `/${approved}`, manager, PUT_BODY);
      assert.equal(gated.status, 409);
      assert.equal(gated.body.error.code, 'CANNOT_UPDATE_STATUS');
      assert.equal(gated.body.error.message, 'Request is InProcess/Approved — cannot update data');

      // HR is gated too: an Approved or Inprocess request is changed through the workflow, never
      // edited in place (§5.0).
      for (const status of ['Approved', 'Inprocess']) {
        const locked = f.seedRequisition({
          createdBy: f.managerUser.userId,
          requisitionStatus: status,
        });
        const hrSave = await send('put', `/${locked}`, hr, PUT_BODY);
        assert.equal(hrSave.status, 409, status);
        assert.equal(hrSave.body.error.code, 'CANNOT_UPDATE_STATUS');
      }
    });

    it('refuses a requester save when a submit commits between the check and the update', async () => {
      const id = f.seedRequisition({ createdBy: f.managerUser.userId });
      const before = (await get(`/${id}`, hr)).body.data;
      f.store.beforeHeaderLock = (h) => {
        h.requisitionStatus = 'Inprocess';
      };
      try {
        const res = await send('put', `/${id}`, manager, PUT_BODY);
        assert.equal(res.status, 409);
        assert.equal(res.body.error.code, 'CANNOT_UPDATE_STATUS');
        const after = (await get(`/${id}`, hr)).body.data;
        assert.equal(after.jobName, before.jobName, 'the submitted data is not overwritten');
      } finally {
        delete f.store.beforeHeaderLock;
      }
    });

    it('returns 404 for unknown or out-of-scope requisitions', async () => {
      assert.equal((await send('put', '/999999', hr, PUT_BODY)).status, 404);
      const hidden = f.seedRequisition({ createdBy: f.strangerUser.userId });
      assert.equal((await send('put', `/${hidden}`, manager, PUT_BODY)).status, 404);
    });

    it('appends uploaded files in the same transaction and rolls back on storage failure', async () => {
      const id = f.seedRequisition({ createdBy: f.hrUser.userId });
      const res = await asForm(upload('put', `/${id}`), {
        ...PUT_BODY,
        jobId: '11',
        jobName: 'Forklift Operator',
      }).attach('files', Buffer.from('%PDF-1.4\n'), 'extra.pdf');
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const { body } = await get(`/${id}`, hr);
      assert.equal(body.data.jobName, 'Forklift Operator');
      assert.deepEqual(
        body.data.attachments.map((a) => a.fileName),
        ['extra.pdf'],
      );

      f.store.requisitionStorage.failures.save = 1;
      const failed = await asForm(upload('put', `/${id}`), {
        ...PUT_BODY,
        jobName: 'Machine Operator',
      }).attach('files', Buffer.from('%PDF-1.4\n'), 'never.pdf');
      assert.equal(failed.status, 500);
      const after = await get(`/${id}`, hr);
      assert.equal(after.body.data.jobName, 'Forklift Operator'); // rolled back
      assert.equal(after.body.data.attachments.length, 1);
    });
  });

  describe('delete (DELETE /:requisitionId)', () => {
    it('deletes a Draft with its attachments and files', async () => {
      const id = f.seedRequisition({ createdBy: f.managerUser.userId, attachments: ['old.pdf'] });
      f.store.requisitionStorage.inventory.push({
        attachmentId: '1',
        fileName: 'old.pdf',
        size: 3,
      });

      const res = await send('delete', `/${id}`, manager);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual(res.body.data, { requisitionId: id, deleted: true });
      assert.equal((await get(`/${id}`, hr)).status, 404);
      assert.equal(f.store.state.requisitionForm.attachments.length, 0);
      assert.equal(f.store.requisitionStorage.inventory.length, 0);
    });

    it('refuses a delete when a submit commits between the check and the delete', async () => {
      const id = f.seedRequisition({ createdBy: f.managerUser.userId });
      f.store.beforeHeaderLock = (h) => {
        h.requisitionStatus = 'Inprocess';
      };
      try {
        const res = await send('delete', `/${id}`, manager);
        assert.equal(res.status, 409);
        assert.equal(res.body.error.code, 'CANNOT_DELETE_STATUS');
        assert.equal((await get(`/${id}`, hr)).status, 200, 'the submitted request survives');
      } finally {
        delete f.store.beforeHeaderLock;
      }
    });

    it('refuses non-Draft requisitions with 409 even for HR', async () => {
      const id = f.seedRequisition({ createdBy: f.hrUser.userId, requisitionStatus: 'Approved' });
      const res = await send('delete', `/${id}`, hr);
      assert.equal(res.status, 409);
      assert.equal(res.body.error.code, 'CANNOT_DELETE_STATUS');
    });

    it('refuses a Draft referenced by an interview assessment with 409', async () => {
      const id = f.seedRequisition({ createdBy: f.hrUser.userId });
      f.store.state.interviewReferenceNumbers.push(id);
      const res = await send('delete', `/${id}`, hr);
      assert.equal(res.status, 409);
      assert.equal(res.body.error.code, 'REQUISITION_IN_USE');
      assert.equal((await get(`/${id}`, hr)).status, 200); // nothing removed
    });

    it('returns 404 for unknown or out-of-scope requisitions and rolls back on failure', async () => {
      assert.equal((await send('delete', '/999999', hr)).status, 404);
      const hidden = f.seedRequisition({ createdBy: f.strangerUser.userId });
      assert.equal((await send('delete', `/${hidden}`, manager)).status, 404);

      const failing = f.seedRequisition({ createdBy: f.hrUser.userId });
      f.store.failures.requisitionDelete = true;
      assert.equal((await send('delete', `/${failing}`, hr)).status, 500);
      assert.equal((await get(`/${failing}`, hr)).status, 200); // rolled back
    });
  });

  describe('attachments', () => {
    it('uploads and removes attachments under MANAGE_ATTACHMENTS', async () => {
      const id = f.seedRequisition({ createdBy: f.staffUser.userId });

      // Staff has VIEW/CREATE but not MANAGE_ATTACHMENTS → default deny.
      const denied = await upload('post', `/${id}/attachments`, staff).attach(
        'files',
        Buffer.from('%PDF-1.4\n'),
        'cv.pdf',
      );
      assertForbidden(denied, 'NO_GRANT');

      const created = await upload('post', `/${id}/attachments`, hr).attach(
        'files',
        Buffer.from('%PDF-1.4\n'),
        'cv.pdf',
      );
      assert.equal(created.status, 201, JSON.stringify(created.body));
      const attachmentId = created.body.data.attachments[0].attachmentId;
      assert.equal(created.body.data.attachments[0].fileName, 'cv.pdf');
      assert.equal(f.store.requisitionStorage.inventory.length, 1);

      const removed = await send('delete', `/${id}/attachments/${attachmentId}`, hr);
      assert.equal(removed.status, 200);
      assert.deepEqual(removed.body.data, { requisitionId: id, attachmentId, deleted: true });
      assert.equal(f.store.requisitionStorage.inventory.length, 0);
      const { body } = await get(`/${id}`, hr);
      assert.deepEqual(body.data.attachments, []);
    });

    it('requires at least one file and 404s unknown requisitions and attachments', async () => {
      const id = f.seedRequisition({ createdBy: f.hrUser.userId, attachments: ['cv.pdf'] });

      const empty = await send('post', `/${id}/attachments`, hr);
      assert.equal(empty.status, 400);
      assert.equal(empty.body.error.details[0].field, 'files');

      // Staff can manage attachments but sees only their own scope → out-of-scope 404s.
      f.rbac.override(f.staffUser, f.permissions.MANAGE_ATTACHMENTS, 'ALLOW');
      assert.equal(
        (
          await upload('post', '/999999/attachments', staff).attach(
            'files',
            Buffer.from('%PDF-1.4\n'),
            'a.pdf',
          )
        ).status,
        404,
      );
      const foreign = f.seedRequisition({ createdBy: f.strangerUser.userId });
      assert.equal(
        (
          await upload('post', `/${foreign}/attachments`, staff).attach(
            'files',
            Buffer.from('%PDF-1.4\n'),
            'a.pdf',
          )
        ).status,
        404,
      );
      assert.equal((await send('delete', `/${id}/attachments/999`, hr)).status, 404);

      // An attachment of another requisition is not reachable through this one.
      const other = f.seedRequisition({ createdBy: f.hrUser.userId, attachments: ['other.pdf'] });
      const otherAttachment = f.store.state.requisitionForm.attachments.find(
        (a) => a.requisitionId === other,
      );
      assert.equal(
        (await send('delete', `/${id}/attachments/${otherAttachment.attachmentId}`, hr)).status,
        404,
      );
    });
  });

  describe('lookups (README §8)', () => {
    it('returns sections and job titles scoped to the selected department and section', async () => {
      const sections = await get('/lookups/sections?departmentId=55');
      assert.deepEqual(sections.body.data, [
        { sectionId: 'Production Section', name: 'Production Section' },
      ]);
      const jobs = await get('/lookups/job-titles?departmentId=55&sectionId=Production%20Section');
      assert.deepEqual(jobs.body.data, [
        {
          jobId: '11',
          name: 'Forklift Operator',
          jobGrade: '',
          departmentId: '55',
          departmentName: 'Production',
          sectionId: 'Production Section',
          sectionName: 'Production Section',
        },
        {
          jobId: '10',
          name: 'Machine Operator',
          jobGrade: '',
          departmentId: '55',
          departmentName: 'Production',
          sectionId: 'Production Section',
          sectionName: 'Production Section',
        },
      ]);
    });

    it('returns job titles and departments for the datalists', async () => {
      const jobs = await get('/lookups/job-titles');
      assert.deepEqual(jobs.body.data, [
        {
          jobId: '11',
          name: 'Forklift Operator',
          jobGrade: '',
          departmentId: '55',
          departmentName: 'Production',
          sectionId: 'Production Section',
          sectionName: 'Production Section',
        },
        {
          jobId: '10',
          name: 'Machine Operator',
          jobGrade: '',
          departmentId: '55',
          departmentName: 'Production',
          sectionId: 'Production Section',
          sectionName: 'Production Section',
        },
      ]);
      const depts = await get('/lookups/departments');
      assert.deepEqual(depts.body.data, [
        { deptId: '55', name: 'Production' },
        { deptId: '70', name: 'Warehouse' },
      ]);
    });

    it('reports canManageTicket from the same HR probe that refuses non-HR ticket changes', async () => {
      assert.deepEqual((await get('/lookups/capabilities', hr)).body.data, {
        canManageTicket: true,
      });
      const staffCapabilities = await get('/lookups/capabilities', staff);
      assert.equal(staffCapabilities.status, 200);
      assert.deepEqual(staffCapabilities.body.data, { canManageTicket: false });
      assert.equal((await request(f.app).get(`${BASE}/lookups/capabilities`)).status, 401);
    });

    it('returns the session requestor and their supervised replacement candidates', async () => {
      const requestor = await get('/lookups/requestor', staff);
      assert.deepEqual(requestor.body.data, {
        fullName: 'Sam Staff',
        emailAddress: 'sam@example.com',
        employeeNumber: '2002',
      });
      const candidates = await get('/lookups/replacement-for', manager);
      assert.deepEqual(candidates.body.data, ['Sam Staff']);
      const none = await get('/lookups/replacement-for', staff);
      assert.deepEqual(none.body.data, []);
    });

    it('returns the budget for a full name and 404s unknown employees', async () => {
      const budget = await get('/lookups/budget?fullName=Sam%20Staff');
      assert.deepEqual(budget.body.data, { fullName: 'Sam Staff', totalPackage: 8000 });
      assert.equal((await get('/lookups/budget?fullName=Nobody%20Here')).status, 404);
      assert.equal((await get('/lookups/budget')).status, 400);
    });

    it('gives a non-HR requestor only the salaries of their own replacement candidates', async () => {
      // The manager supervises Sam Staff, so the replacement lookup may show Sam's salary.
      const own = await get('/lookups/budget?fullName=Sam%20Staff', manager);
      assert.equal(own.status, 200);
      assert.equal(own.body.data.totalPackage, 8000);
      // Anyone else's salary answers exactly like an unknown name (no disclosure).
      const other = await get('/lookups/budget?fullName=Sam%20Staff', staff);
      const unknown = await get('/lookups/budget?fullName=Nobody%20Here', staff);
      assert.equal(other.status, 404);
      assert.deepEqual(other.body.error, unknown.body.error);
    });

    it('scopes filter options for non-HR callers', async () => {
      f.seedRequisition({ createdBy: f.managerUser.userId, jobName: 'Manager job' });
      f.seedRequisition({ createdBy: f.strangerUser.userId, jobName: 'Stranger job' });

      const asManager = await get('/lookups/filter-options', manager);
      assert.deepEqual(asManager.body.data.jobNames, ['Manager job']);
      const asHr = await get('/lookups/filter-options', hr);
      assert.deepEqual(asHr.body.data.jobNames.sort(), ['Manager job', 'Stranger job']);
      assert.ok(asHr.body.data.requisitionIds.length === 2);
      assert.ok(asHr.body.data.reasons.includes('Addition'));
    });
  });
});

/** A Workflow Manager V2 runtime double: records submissions, returns a started cycle. */
function fakeWorkflowRuntime() {
  const runtime = {
    live: true,
    cycles: [],
    submitted: [],
    sent: [],
    async isLive(_c, formCode) {
      return runtime.live && formCode === 'REQUISITIONS';
    },
    async submit(_c, input) {
      runtime.submitted.push(input);
      return {
        instanceId: '9',
        cycleNo: 1,
        status: 'IN_PROCESS',
        alreadySubmitted: false,
        queuedEmails: [{ id: 1 }],
      };
    },
    async sendQueued(result) {
      runtime.sent.push(result);
    },
    async timeline() {
      return runtime.cycles;
    },
  };
  return runtime;
}

describe('requisition approval through Workflow Manager V2', () => {
  let f;
  let runtime;
  let hr;
  let manager;
  beforeEach(async () => {
    runtime = fakeWorkflowRuntime();
    f = setup({ wf2Runtime: runtime });
    hr = await signIn(f.store, f.hrUser);
    manager = await signIn(f.store, f.managerUser);
  });
  const post = (path, session) =>
    request(f.app)
      .post(`${BASE}${path}`)
      .set('Cookie', session.cookie)
      .set('X-CSRF-Token', session.csrf)
      .send({});

  it('submits the requester draft and sends the queued e-mails after the commit', async () => {
    const id = f.seedRequisition({ createdBy: f.managerUser.userId });
    const res = await post(`/${id}/submit`, manager);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.eventCode, 'SUBMIT');
    assert.equal(res.body.data.requisitionStatus, 'Inprocess');
    assert.deepEqual(runtime.submitted[0].recordKey, { REQUISITION_ID: id });
    assert.equal(runtime.submitted[0].formCode, 'REQUISITIONS');
    assert.equal(runtime.submitted[0].actorUserId, f.managerUser.userId);
    assert.equal(runtime.sent.length, 1);
  });

  it('resubmits a rejected requisition as a new cycle', async () => {
    const id = f.seedRequisition({
      createdBy: f.managerUser.userId,
      requisitionStatus: 'Rejected',
    });
    const res = await post(`/${id}/submit`, manager);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(runtime.submitted[0].eventCode, 'RESUBMIT');
  });

  it('refuses requisitions already in approval, and submissions while approvals are off', async () => {
    const inProcess = f.seedRequisition({
      createdBy: f.managerUser.userId,
      requisitionStatus: 'Inprocess',
    });
    let res = await post(`/${inProcess}/submit`, manager);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'CANNOT_SUBMIT_STATUS');

    runtime.live = false;
    const draft = f.seedRequisition({ createdBy: f.managerUser.userId });
    res = await post(`/${draft}/submit`, manager);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'APPROVAL_NOT_LIVE');
    assert.equal(runtime.submitted.length, 0);
  });

  it('lets an approver outside the supervisor chain open the requisition', async () => {
    const staff = await signIn(f.store, f.staffUser);
    const id = f.seedRequisition({ createdBy: f.managerUser.userId });
    const open = () => request(f.app).get(`${BASE}/${id}`).set('Cookie', staff.cookie);
    assert.equal((await open()).status, 404, 'not in scope and not an approver');
    runtime.cycles = [
      {
        cycleNo: 1,
        status: 'IN_PROCESS',
        requesterUserId: f.managerUser.userId,
        stages: [],
        tasks: [{ holderUserId: f.staffUser.userId, originalUserId: f.staffUser.userId }],
        actions: [],
      },
    ];
    assert.equal((await open()).status, 200, 'the approver holding its task may open it');
  });

  it('lets only the requester or HR submit', async () => {
    const staffDraft = f.seedRequisition({ createdBy: f.staffUser.userId });
    const asManager = await post(`/${staffDraft}/submit`, manager);
    assert.equal(asManager.status, 403);
    assert.equal(asManager.body.error.code, 'NOT_REQUESTER');
    const asHr = await post(`/${staffDraft}/submit`, hr);
    assert.equal(asHr.status, 200, JSON.stringify(asHr.body));
  });

  it('shows the approval history and keeps a returned request from being deleted', async () => {
    const id = f.seedRequisition({ createdBy: f.managerUser.userId });
    runtime.cycles = [{ cycleNo: 1, status: 'RETURNED', stages: [], tasks: [], actions: [] }];
    const history = await request(f.app)
      .get(`${BASE}/${id}/approval`)
      .set('Cookie', manager.cookie);
    assert.equal(history.status, 200);
    assert.equal(history.body.data.live, true);
    assert.equal(history.body.data.cycles[0].status, 'RETURNED');

    const removed = await request(f.app)
      .delete(`${BASE}/${id}`)
      .set('Cookie', manager.cookie)
      .set('X-CSRF-Token', manager.csrf);
    assert.equal(removed.status, 409);
    assert.equal(removed.body.error.code, 'REQUISITION_IN_APPROVAL');
  });

  it('the form handler writes the legacy statuses and refuses anything else', async () => {
    const writes = [];
    const handler = createRequisitionWorkflowHandler({
      repository: {
        setRequisitionStatus: async (_c, change) => {
          writes.push(change);
          return change.requisitionId === '7';
        },
        findHeader: async (_c, id) => (id === '7' ? { createdBy: '2001' } : null),
        isHrUser: async (_c, userId) => userId === 'hr',
        createdByInScope: async (_c, { scopeUserId }) => scopeUserId === 'boss',
      },
    });
    assert.equal(handler.formCode, 'REQUISITIONS');
    for (const status of Object.keys(STATUS_BY_OUTCOME)) {
      await handler.applyStatus(null, { recordKey: { REQUISITION_ID: '7' }, status });
    }
    assert.deepEqual(
      writes.map((w) => w.status),
      // RETURNED, CANCELLED and WITHDRAWN (requester pulled it back) all go back to Draft.
      ['Inprocess', 'Approved', 'Rejected', 'Draft', 'Draft', 'Draft'],
    );
    const key = (id) => ({ REQUISITION_ID: id });
    await assert.rejects(handler.applyStatus(null, { recordKey: key('7'), status: 'ON_HOLD' }));
    await assert.rejects(handler.applyStatus(null, { recordKey: key('8'), status: 'APPROVED' }));
    assert.equal(await handler.canView(null, { userId: 'hr', recordKey: key('7') }), true);
    assert.equal(await handler.canView(null, { userId: 'boss', recordKey: key('7') }), true);
    assert.equal(await handler.canView(null, { userId: 'x', recordKey: key('7') }), false);
    assert.equal(await handler.canView(null, { userId: 'hr', recordKey: key('8') }), false);
  });
});
