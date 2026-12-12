// Orientation Training (New Hire Training, NHTF) API over a mocked repository (no Oracle). The
// legacy CI3 behaviours are listed in docs/testing/orientation-legacy-comparison.md.
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createAuthStore, testAuthConfig } from './helpers/authFakes.js';
import { installRbac, signIn } from './helpers/rbacFakes.js';
import { installOrientationTrainings } from './helpers/orientationTrainingFakes.js';
import { riyadhTodayIso } from '../src/shared/utils/date.js';
import { createOrientationTrainingService } from '../src/modules/hr/recruitment/orientation-training/orientationTraining.service.js';
import {
  divisionName,
  employeeType,
  fromStoredDate,
  isEditable,
  legacyTime,
  orientationDays,
  orientationPeriod,
  statusLabel,
  submitProblems,
} from '../src/modules/hr/recruitment/orientation-training/orientationTraining.rules.js';
import {
  createOrientationTrainingWorkflowHandler,
  ORIENTATION_FORM_CODE,
  STATUS_BY_OUTCOME,
} from '../src/modules/hr/recruitment/orientation-training/orientationTraining.workflow.js';

const shiftDays = (iso, days) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const TODAY = riyadhTodayIso();
const YESTERDAY = shiftDays(TODAY, -1);
const TOMORROW = shiftDays(TODAY, 1);
const TWO_DAYS = shiftDays(TODAY, 2);

const BASE = '/api/v1/hr/orientation-trainings';
const BODY = {
  empNo: 'E-100Y',
  fromOrient: TODAY,
  // Values an older client still sends; the server ignores them (legacy read-only fields).
  toOrient: shiftDays(TODAY, 5),
  startDate: '2026-10-01',
  section: 'Forged section',
  empname: 'Forged name',
  personId: '1',
  division: 'Forged division',
  type: 'Manager',
  position: 'Forged position',
  flag: 'Y',
  lines: [
    {
      department: 'Training with safety Dept',
      departmentHead: 'Manager Example',
      fromDate: TODAY,
      toDate: TODAY,
      orientationDays: 99,
      timeFrom: '09:00',
      timeTo: '17:00',
      orientationPeriod: 'forged',
      remarks: 'Induction',
    },
  ],
};

function setup({ identityStart, workflowRuntime } = {}) {
  const store = createAuthStore();
  const wf2Runtime =
    typeof workflowRuntime === 'function' ? workflowRuntime(store) : workflowRuntime;
  const rbac = installRbac(store, { syncPrivilegeFlags: true });
  const addPerson = (employeeNumber, fullName) => {
    store.addEmployee({
      employeeNumber,
      fullName,
      email: `${employeeNumber.toLowerCase()}@example.invalid`,
    });
    return store.addUser(employeeNumber, { passwordHash: 'argon2-hash-placeholder' });
  };
  const hrUser = addPerson('E-HR', 'Hana Example');
  const staffUser = addPerson('E-STAFF', 'Sam Example');
  const nobody = addPerson('E-NONE', 'Nora Example');
  const module = rbac.addModule('HR');
  const resource = rbac.addResource(module, 'ORIENTATION_TRAININGS');
  const permissions = Object.fromEntries(
    ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'MANAGE_LINES'].map((action) => [
      action,
      rbac.addPermission(resource, action),
    ]),
  );
  const activityResource = rbac.addResource(module, 'ORIENTATION_ACTIVITIES');
  const activityPermissions = Object.fromEntries(
    ['VIEW', 'COMPLETE', 'SCHEDULE', 'ASSIGN'].map((action) => [
      action,
      rbac.addPermission(activityResource, action),
    ]),
  );
  const hrRole = rbac.addRole('NHT_HR_TEST');
  for (const permission of [...Object.values(permissions), ...Object.values(activityPermissions)]) {
    rbac.grant(hrRole, permission);
  }
  rbac.assign(hrUser, hrRole);
  const staffRole = rbac.addRole('NHT_STAFF_TEST');
  for (const action of ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'MANAGE_LINES']) {
    rbac.grant(staffRole, permissions[action]);
  }
  for (const action of ['VIEW', 'COMPLETE', 'SCHEDULE', 'ASSIGN']) {
    rbac.grant(staffRole, activityPermissions[action]);
  }
  rbac.assign(staffUser, staffRole);
  installOrientationTrainings(store, { hrUserIds: [hrUser.userId], identityStart });
  const app = createApp(testAuthConfig(), {
    checkReadiness: async () => ({ LOW: true, HIGH: true }),
    api: {
      wf2Runtime,
      db: store.db,
      authRepository: store.authRepository,
      sessionRepository: store.sessionRepository,
      auditRepository: store.auditRepository,
      authorizationRepository: store.authorizationRepository,
      rbacRepository: store.rbacRepository,
      orientationTrainingRepository: store.orientationTrainingRepository,
    },
  });
  return {
    store,
    rbac,
    permissions,
    activityPermissions,
    hrUser,
    staffUser,
    nobody,
    app,
    workflowRuntime: wf2Runtime,
  };
}

function workflowRuntimeStub(store, cycles = []) {
  const calls = { submissions: [], queued: [] };
  return {
    calls,
    async isLive(_connection, formCode) {
      assert.equal(formCode, ORIENTATION_FORM_CODE);
      return true;
    },
    async timeline(_connection, { formCode }) {
      assert.equal(formCode, ORIENTATION_FORM_CODE);
      return structuredClone(cycles);
    },
    async submit(_connection, input) {
      calls.submissions.push(input);
      const header = store.state.orientationTrainings.headers.N.find(
        (item) => item.headerId === input.recordKey.HEADER_ID,
      );
      if (header) header.status = 'INPROCESS';
      return {
        cycleNo: cycles.length + 1,
        resumed: cycles.at(-1)?.status === 'RETURNED',
        alreadySubmitted: false,
      };
    },
    async sendQueued(result) {
      calls.queued.push(result);
    },
  };
}

describe('orientation training API', () => {
  let f;
  let hr;
  let staff;
  let nobody;
  beforeEach(async () => {
    f = setup();
    hr = await signIn(f.store, f.hrUser);
    staff = await signIn(f.store, f.staffUser);
    nobody = await signIn(f.store, f.nobody);
  });

  const get = (path, session = hr) =>
    request(f.app).get(`${BASE}${path}`).set('Cookie', session.cookie);
  const send = (method, path, session = hr, body) => {
    const call = request(f.app)
      [method](`${BASE}${path}`)
      .set('Cookie', session.cookie)
      .set('X-CSRF-Token', session.csrf);
    return body === undefined ? call : call.send(body);
  };
  const forbidden = (response, reason) => {
    assert.equal(response.status, 403, JSON.stringify(response.body));
    assert.equal(f.store.auditEvents('ACCESS_DENIED').at(-1).reasonCode, reason);
  };
  const state = () => f.store.state.orientationTrainings;

  it('denies unauthenticated and ungranted access by default', async () => {
    assert.equal((await request(f.app).get(BASE)).status, 401);
    forbidden(await get('/lookups/managers', nobody), 'NO_GRANT');
    forbidden(await send('post', '', nobody, BODY), 'NO_GRANT');
    forbidden(await get('/activities/mine', nobody), 'NO_GRANT');
    forbidden(await get('/activities/trainers', nobody), 'NO_GRANT');
    forbidden(
      await send('put', '/1/lines/1/outcome', nobody, { outcome: 'COMPLETED' }),
      'NO_GRANT',
    );
    forbidden(await send('put', '/1/lines/1/reschedule', nobody, { fromDate: TODAY }), 'NO_GRANT');
    forbidden(
      await send('put', '/1/lines/1/delegate', nobody, { trainerEmpNo: '1153' }),
      'NO_GRANT',
    );
  });

  it('requires CSRF for every mutation and honors explicit DENY', async () => {
    const noCsrf = await request(f.app).post(BASE).set('Cookie', hr.cookie).send(BODY);
    assert.equal(noCsrf.status, 403);
    assert.equal(noCsrf.body.error.code, 'CSRF_REJECTED');
    f.rbac.override(f.hrUser, f.permissions.CREATE, 'DENY');
    forbidden(await send('post', '', hr, BODY), 'EXPLICIT_DENY');
    assert.equal(state().headers.N.length, 0);
  });

  it('create (legacy newaddtrainee): PRODUCTION tables, Draft, server-filled header, To = From, Scheduled By', async () => {
    const created = await send('post', '', hr, BODY);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.data.headerId, '1');
    assert.equal(created.body.data.flag, 'N', 'legacy saves every new request as PRODUCTION');
    assert.equal(created.body.data.reference, 'Production/26/001');
    assert.equal(state().headers.Y.length, 0);
    const [header] = state().headers.N;
    assert.equal(header.status, 'Draft');
    // Read-only legacy fields come from the employee master, never from the body.
    assert.equal(header.empname, 'Employee E-100Y');
    assert.equal(header.section, 'Manufacturing');
    assert.equal(header.division, 'Production');
    assert.equal(header.position, 'Technician');
    assert.equal(header.empType, 'Employee');
    assert.equal(header.startDate, '2026-01-01');
    assert.equal(header.toOrient, header.fromOrient, 'legacy copies From into the read-only To');
    assert.equal(
      header.orientationBy,
      'Test Actor',
      'Scheduled By = the signed-in user (findActorName)',
    );
    assert.equal(state().flags[0].tableName, 'PRODUCTION');
    const [line] = state().lines.N;
    assert.equal(line.orientationPeriod, '8.00 Hrs');
    assert.equal(line.orientationDays, '0', 'legacy days are to - from: the same day is 0');
    assert.equal(line.timeFrom, '09:00:00', 'time inputs use step="1"');
    assert.equal(line.department, 'Training with safety Dept');
  });

  it('lines: every legacy row field is optional; days and time follow the legacy formulas', async () => {
    const created = await send('post', '', hr, {
      empNo: 'E-100Y',
      fromOrient: TODAY,
      lines: [
        { department: 'Training with HR Dept' },
        {
          department: 'Tour around factory',
          fromDate: TODAY,
          toDate: TWO_DAYS,
          timeFrom: '08:00:00',
          timeTo: '09:30:00',
        },
      ],
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const [blank, full] = state().lines.N;
    for (const key of ['departmentHead', 'fromDate', 'toDate', 'timeFrom', 'timeTo', 'remarks']) {
      assert.equal(blank[key], null, key);
    }
    assert.equal(blank.orientationDays, null);
    assert.equal(blank.orientationPeriod, null);
    assert.equal(full.orientationDays, '2');
    assert.equal(full.orientationPeriod, '1.30 Hrs', 'hours.minutes, not decimal hours');
  });

  it('validates: required employee and From, reversed line ranges, IDs, list bounds, unknown fields', async () => {
    const bad = async (body) => (await send('post', '', hr, body)).status;
    assert.equal(await bad({ ...BODY, extra: true }), 400);
    assert.equal(await bad({ ...BODY, fromOrient: undefined }), 400);
    assert.equal(await bad({ ...BODY, empNo: '' }), 400);
    assert.equal(await bad({ ...BODY, lines: [] }), 400);
    assert.equal(
      await bad({ ...BODY, lines: [{ ...BODY.lines[0], fromDate: TOMORROW, toDate: TODAY }] }),
      400,
    );
    const pastHeader = await send('post', '', hr, { ...BODY, fromOrient: YESTERDAY });
    assert.equal(pastHeader.status, 400);
    assert.equal(pastHeader.body.error.code, 'VALIDATION_ERROR');
    assert.deepEqual(pastHeader.body.error.details, [
      { field: 'fromOrient', message: 'From date must be today or a future date.' },
    ]);
    const pastSession = await send('post', '', hr, {
      ...BODY,
      lines: [{ ...BODY.lines[0], fromDate: YESTERDAY, toDate: YESTERDAY }],
    });
    assert.equal(pastSession.status, 400);
    assert.deepEqual(pastSession.body.error.details, [
      { field: 'lines.0.fromDate', message: 'From date must be today or a future date.' },
      { field: 'lines.0.toDate', message: 'To date must be today or a future date.' },
    ]);
    assert.equal((await send('post', '', hr, { ...BODY, fromOrient: TOMORROW })).status, 201);
    assert.equal(await bad({ ...BODY, lines: [{ ...BODY.lines[0], timeTo: '08:00' }] }), 400);
    assert.equal(
      await bad({ ...BODY, lines: [{ ...BODY.lines[0], remarks: 'x'.repeat(1001) }] }),
      400,
    );
    assert.equal((await get('/01')).status, 400);
    assert.equal((await get('/1?flag=X')).status, 400);
    assert.equal((await get('')).status, 400);
    assert.equal((await get('?flag=Y&pageSize=101')).status, 400);
  });

  it('employee scope (legacy getEmpNum): HR any current employee, others only themselves', async () => {
    assert.equal((await get('/lookups/employees')).body.data.length, 2);
    assert.deepEqual(
      (await get('/lookups/employees', staff)).body.data.map((item) => item.empNo),
      ['E-STAFF'],
    );
    assert.equal((await get('/lookups/employee-details?empNo=E-100Y', staff)).status, 403);
    assert.equal((await get('/lookups/employee-details?empNo=E-STAFF', staff)).status, 200);
    assert.equal((await send('post', '', staff, BODY)).status, 403);
    assert.equal((await send('post', '', staff, { ...BODY, empNo: 'E-STAFF' })).status, 201);
  });

  it('opens legacy shared-service records with no registry row, and by explicit flag', async () => {
    const id = f.store.seedOrientationTraining({ lines: [{ lineId: '1' }] });
    state().flags = [];
    const detail = await get(`/${id}`);
    assert.equal(detail.status, 200, JSON.stringify(detail.body));
    assert.equal(detail.body.data.flag, 'Y');
    assert.equal((await get(`/${id}?flag=Y`)).body.data.flag, 'Y');
    assert.equal((await get(`/${id}?flag=N`)).status, 404);
  });

  it('update: draft and rejected requests; saving sets Draft (legacy); in-process and approved are 409', async () => {
    const id = f.store.seedOrientationTraining({
      header: { status: 'REJECTED', orientationBy: 'Original Scheduler' },
      lines: [{ lineId: '1' }, { lineId: '2' }],
    });
    const updated = await send('put', `/${id}?flag=Y`, hr, {
      ...BODY,
      lines: [{ ...BODY.lines[0], department: 'Tour around factory' }],
    });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    const [header] = state().headers.Y;
    assert.equal(header.status, 'Draft');
    assert.equal(header.orientationBy, 'Original Scheduler', 'Scheduled By keeps its value');
    assert.equal(header.empname, 'Employee E-100Y');
    assert.deepEqual(
      state().lines.Y.map((line) => line.department),
      ['Tour around factory'],
    );
    for (const status of ['INPROCESS', 'Approved']) {
      header.status = status;
      const blocked = await send('put', `/${id}`, hr, BODY);
      assert.equal(blocked.status, 409, status);
      assert.equal(blocked.body.error.code, 'ORIENTATION_TRAINING_NOT_DRAFT');
      assert.equal((await send('delete', `/${id}/lines/1`)).status, 409);
    }
  });

  it('re-reads the status under a lock: a submit committed in between makes the save a 409', async () => {
    f.store.seedOrientationTraining({ lines: [{ lineId: '1' }] });
    f.store.beforeHeaderLock = (row) => {
      row.status = 'INPROCESS';
    };
    try {
      const blocked = await send('put', '/1', hr, BODY);
      assert.equal(blocked.status, 409, JSON.stringify(blocked.body));
      assert.equal(blocked.body.error.code, 'ORIENTATION_TRAINING_NOT_DRAFT');
      const removal = await send('delete', '/1');
      assert.equal(removal.status, 409, JSON.stringify(removal.body));
      assert.equal(
        state().headers.N.length + state().headers.Y.length,
        1,
        'the submitted request is not deleted',
      );
    } finally {
      delete f.store.beforeHeaderLock;
    }
  });

  it('deletes draft records only', async () => {
    f.store.seedOrientationTraining({ lines: [{ lineId: '1' }] });
    assert.equal((await send('delete', '/1')).status, 200);
    assert.equal(state().flags.length, 0);
    f.store.seedOrientationTraining({ header: { status: 'Rejected' }, lines: [{ lineId: '1' }] });
    assert.equal((await send('delete', '/1')).status, 409);
  });

  it('list (legacy newhiretrain_list): per variant, HR all / others own, mixed-case statuses as legacy labels', async () => {
    f.store.seedOrientationTraining({
      header: {
        headerId: '10',
        createdBy: f.hrUser.userId,
        status: 'INPROCESS',
        pendingAt: 'Approver Example',
      },
    });
    f.store.seedOrientationTraining({
      header: { headerId: '11', createdBy: f.staffUser.userId, status: 'Rejected' },
    });
    f.store.seedOrientationTraining({
      header: { headerId: '12', createdBy: f.staffUser.userId, status: 'REJECTED' },
    });
    const all = await get('?flag=Y&page=1&pageSize=1&sortBy=HEADER_ID&sortDir=asc');
    assert.equal(all.status, 200);
    assert.equal(all.body.pagination.total, 3);
    assert.equal(all.body.data[0].status, 'Inprocess');
    assert.equal(all.body.data[0].rawStatus, 'INPROCESS');
    assert.equal(all.body.data[0].pendingAt, 'Approver Example');
    assert.equal((await get('?flag=Y&status=inprocess')).body.pagination.total, 1);
    assert.equal((await get('?flag=Y&status=Rejected')).body.pagination.total, 2);
    assert.equal((await get('?flag=Y&status=Pending')).status, 400);
    assert.equal((await get('?flag=Y', staff)).body.pagination.total, 2, 'own requests only');
    assert.equal((await get('?flag=N')).body.pagination.total, 0);
  });

  it('lookups: flag, managers, employee details and the training rows of the employee type', async () => {
    assert.equal((await get('/lookups/flag?empNo=E-100Y')).body.data.flag, 'N');
    assert.equal((await get('/lookups/flag?empNo=MISSING')).status, 404);
    assert.equal((await get('/lookups/managers')).body.data[0].empNo, '1153');
    assert.equal((await get('/lookups/employee-details?empNo=E-100Y')).status, 200);
    assert.equal((await get('/lookups/employee-details?empNo=MISSING')).status, 404);
    assert.equal((await get('/lookups/skills?empType=Employee')).body.data.skills.length, 5);
    assert.equal((await get('/lookups/skills?empType=Manager')).body.data.skills.length, 7);
    const other = (await get('/lookups/skills?empType=Contractor')).body.data;
    assert.equal(other.empType, 'Employee', 'legacy CASE: any other category is Employee');
    assert.equal(other.skills.length, 5);
  });

  it('rolls back partial insert, update, and delete transactions', async () => {
    f.store.failures.orientation.insertLine = true;
    assert.equal((await send('post', '', hr, BODY)).status, 500);
    assert.equal(state().headers.N.length, 0);
    f.store.failures.orientation.insertLine = false;
    f.store.seedOrientationTraining({ lines: [{ lineId: '1' }] });
    f.store.failures.orientation.insertLine = true;
    assert.equal((await send('put', '/1', hr, BODY)).status, 500);
    assert.equal(state().headers.Y[0].empname, 'Employee E-100Y');
    assert.equal(state().headers.Y[0].status, 'Draft');
    assert.equal(state().lines.Y[0].lineId, '1');
    f.store.failures.orientation.insertLine = false;
    f.store.failures.orientation.deleteHeader = true;
    assert.equal((await send('delete', '/1')).status, 500);
    assert.equal(state().lines.Y.length, 1);
    assert.equal(state().flags.length, 1);
  });
});

describe('orientation training record access', () => {
  let f;
  let hr;
  let staff;
  beforeEach(async () => {
    f = setup();
    hr = await signIn(f.store, f.hrUser);
    staff = await signIn(f.store, f.staffUser);
  });
  const call = (method, path, session, body) => {
    const req = request(f.app)[method](`${BASE}${path}`).set('Cookie', session.cookie);
    if (method !== 'get') req.set('X-CSRF-Token', session.csrf);
    return body === undefined ? req : req.send(body);
  };
  const isForbidden = (response) => {
    assert.equal(response.status, 403, JSON.stringify(response.body));
    assert.equal(response.body.error.code, 'FORBIDDEN');
  };

  it("returns 403 for another user's record by ID on read, update, delete and line delete", async () => {
    const id = f.store.seedOrientationTraining({ lines: [{}] });
    isForbidden(await call('get', `/${id}`, staff));
    isForbidden(await call('put', `/${id}`, staff, BODY));
    isForbidden(await call('delete', `/${id}`, staff));
    isForbidden(await call('delete', `/${id}/lines/1`, staff));
    assert.equal(f.store.state.orientationTrainings.lines.Y.length, 1);
    assert.equal((await call('get', `/${id}`, hr)).status, 200, 'HR users keep access');
    assert.equal((await call('get', '/999', staff)).status, 404, 'unknown IDs stay 404');
  });

  it('allows the owner and same-department users holding VIEW', async () => {
    const own = f.store.seedOrientationTraining({ header: { createdBy: f.staffUser.userId } });
    assert.equal((await call('get', `/${own}`, staff)).status, 200);
    const other = f.store.seedOrientationTraining();
    f.store.state.orientationDepartments = { 'E-STAFF': '10', 'E-100Y': '10' };
    assert.equal((await call('get', `/${other}`, staff)).status, 200);
    f.rbac.override(f.staffUser, f.permissions.VIEW, 'DENY');
    isForbidden(await call('put', `/${other}`, staff, BODY));
  });
});

describe('orientation training IDs come from the identity columns', () => {
  it('creates when the identity is far above MAX(HEADER_ID)', async () => {
    const f = setup({ identityStart: 1081 });
    f.store.seedOrientationTraining({ header: { headerId: '38' }, flag: 'N' });
    const hr = await signIn(f.store, f.hrUser);
    const created = await request(f.app)
      .post(BASE)
      .set('Cookie', hr.cookie)
      .set('X-CSRF-Token', hr.csrf)
      .send(BODY);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.data.headerId, '1081');
    assert.equal(created.body.data.reference, 'Production/26/1081', 'IDs above 999 are not cut');
    const { flags } = f.store.state.orientationTrainings;
    assert.ok(flags.some((item) => item.headerId === '1081' && item.tableName === 'PRODUCTION'));
  });
});

describe('orientation training legacy rules', () => {
  it('days, time, status, division and dates follow the legacy formulas', () => {
    assert.equal(orientationDays('2026-10-25', '2026-10-25'), 0);
    assert.equal(orientationDays('2026-10-25', '2026-10-28'), 3);
    assert.equal(orientationDays('2026-10-25', '2026-10-24'), null);
    assert.equal(orientationDays('', '2026-10-24'), null);
    assert.equal(orientationPeriod('08:00:00', '09:30:00'), '1.30 Hrs');
    assert.equal(orientationPeriod('08:15:00', '08:20:00'), '0.05 Hrs');
    assert.equal(orientationPeriod('09:00:00', '08:00:00'), null);
    assert.equal(legacyTime('08:00'), '08:00:00');
    assert.equal(legacyTime('08:00:30'), '08:00:30');
    assert.deepEqual(
      ['Draft', 'INPROCESS', 'InProcess', 'Approved', 'REJECTED', 'Rejected', null].map(
        statusLabel,
      ),
      ['Draft', 'Inprocess', 'Inprocess', 'Approved', 'Rejected', 'Rejected', 'Draft'],
    );
    assert.deepEqual(['Draft', 'Rejected', 'REJECTED', 'INPROCESS', 'Approved'].map(isEditable), [
      true,
      true,
      true,
      false,
      false,
    ]);
    assert.equal(divisionName('300000003618177'), 'IPP BU');
    assert.equal(divisionName('300000000000001'), 'FPP BU');
    assert.equal(divisionName(null), null);
    assert.equal(employeeType('GM'), 'Employee', 'the SQL already maps GM to Manager');
    assert.equal(fromStoredDate('1970-01-01'), null, 'legacy blank date');
    assert.equal(fromStoredDate('2000-01-01'), null);
    assert.equal(fromStoredDate('2026-10-25'), '2026-10-25');
  });

  it('validate-for-submit follows legacy submitWorkflow', () => {
    assert.deepEqual(submitProblems({ headerId: '1', rawStatus: 'Draft' }), []);
    assert.deepEqual(submitProblems({ headerId: '1', rawStatus: 'Rejected' }), []);
    assert.deepEqual(submitProblems({ headerId: '1', rawStatus: 'REJECTED' }), []);
    for (const status of ['INPROCESS', 'Inprocess', 'Approved', 'APPROVED', 'Accepted']) {
      assert.match(
        submitProblems({ headerId: '1', rawStatus: status })[0].message,
        /Cannot Re-initialize Workflow/,
      );
    }
    assert.equal(submitProblems({}).at(0).field, 'headerId');
  });

  it.todo('submit route: mail the creator’s direct manager, XXPHP_WORKFLOW NHTF row, INPROCESS');
  it.todo(
    'step 1 / step 2 approve and reject, FYI mail to department heads, final Approved/Rejected',
  );
});

describe('orientation training Workflow Manager V2 submission', () => {
  it('submits a Production draft and resubmits a V2-rejected record', async () => {
    for (const { status, cycleStatus, eventCode } of [
      { status: 'Draft', cycleStatus: null, eventCode: 'SUBMIT' },
      { status: 'Rejected', cycleStatus: 'REJECTED', eventCode: 'RESUBMIT' },
    ]) {
      const cycles = cycleStatus ? [{ status: cycleStatus }] : [];
      const f = setup({ workflowRuntime: (store) => workflowRuntimeStub(store, cycles) });
      const runtime = f.workflowRuntime;
      const session = await signIn(f.store, f.hrUser);
      const headerId = f.store.seedOrientationTraining({
        header: { createdBy: String(f.hrUser.userId), status },
        flag: 'N',
      });
      const response = await request(f.app)
        .post(`${BASE}/${headerId}/submit?flag=N`)
        .set('Cookie', session.cookie)
        .set('X-CSRF-Token', session.csrf)
        .send({});

      assert.equal(response.status, 200, JSON.stringify(response.body));
      assert.equal(response.body.data.status, 'Inprocess');
      assert.equal(response.body.data.eventCode, eventCode);
      assert.equal(runtime.calls.submissions[0].formCode, 'ORIENTATION_TRAININGS');
      assert.equal(runtime.calls.submissions[0].eventCode, eventCode);
      assert.equal(runtime.calls.submissions[0].recordKey.HEADER_ID, headerId);
      assert.equal(runtime.calls.queued.length, 1);
    }
  });

  it('resumes a returned cycle with SUBMIT and refuses Shared Services records', async () => {
    const f = setup({
      workflowRuntime: (store) => workflowRuntimeStub(store, [{ status: 'RETURNED' }]),
    });
    const runtime = f.workflowRuntime;
    const session = await signIn(f.store, f.hrUser);
    const headerId = f.store.seedOrientationTraining({
      header: { createdBy: String(f.hrUser.userId), status: 'Draft' },
      flag: 'N',
    });
    const resumed = await request(f.app)
      .post(`${BASE}/${headerId}/submit?flag=N`)
      .set('Cookie', session.cookie)
      .set('X-CSRF-Token', session.csrf)
      .send({});
    assert.equal(resumed.status, 200, JSON.stringify(resumed.body));
    assert.equal(resumed.body.data.eventCode, 'SUBMIT');
    assert.equal(resumed.body.data.resumed, true);

    const sharedId = f.store.seedOrientationTraining({
      header: { createdBy: String(f.hrUser.userId), status: 'Draft' },
      flag: 'Y',
    });
    const rejected = await request(f.app)
      .post(`${BASE}/${sharedId}/submit?flag=Y`)
      .set('Cookie', session.cookie)
      .set('X-CSRF-Token', session.csrf)
      .send({});
    assert.equal(rejected.status, 409);
    assert.equal(rejected.body.error.code, 'ORIENTATION_VARIANT_NOT_SUPPORTED');
    assert.equal(runtime.calls.submissions.length, 1, 'Shared Services must not start V2 approval');
  });
});

describe('orientation training workflow handler', () => {
  it('uses the catalog code and maps V2 outcomes to the existing Production status', async () => {
    const updates = [];
    const production = { tableName: 'PRODUCTION' };
    const handler = createOrientationTrainingWorkflowHandler({
      repository: {
        TABLES: { N: production },
        async setWorkflowStatus(_connection, table, headerId, status) {
          updates.push({ table, headerId, status });
          return true;
        },
        async startActivities() {
          return 0;
        },
        async findHeadUsers() {
          return [];
        },
      },
    });

    assert.equal(handler.formCode, 'ORIENTATION_TRAININGS');
    for (const [outcome, status] of Object.entries(STATUS_BY_OUTCOME)) {
      await handler.applyStatus({}, { recordKey: { HEADER_ID: '42' }, status: outcome });
      assert.deepEqual(updates.at(-1), { table: production, headerId: '42', status });
    }
  });

  it('opens activities and notifies each department head once on final approval only', async () => {
    const started = [];
    const notifications = [];
    const handler = createOrientationTrainingWorkflowHandler({
      repository: {
        TABLES: { N: { tableName: 'PRODUCTION' } },
        async setWorkflowStatus() {
          return true;
        },
        async startActivities(_connection, headerId) {
          started.push(headerId);
          return 2;
        },
        async findHeadUsers() {
          return [
            { empNo: '1153', userId: '11' },
            { empNo: '1770', userId: '12' },
          ];
        },
      },
      notificationStore: {
        async insertNotification(_connection, notification) {
          notifications.push(notification);
          return 1;
        },
      },
      clock: () => new Date('2026-12-10T08:00:00Z'),
    });

    await handler.applyStatus(
      {},
      { recordKey: { HEADER_ID: '42' }, status: 'IN_PROCESS', instanceId: '9' },
    );
    await handler.applyStatus(
      {},
      { recordKey: { HEADER_ID: '42' }, status: 'REJECTED', instanceId: '9' },
    );
    assert.deepEqual(started, []);
    assert.equal(notifications.length, 0);

    await handler.applyStatus(
      {},
      { recordKey: { HEADER_ID: '42' }, status: 'APPROVED', instanceId: '9' },
    );
    assert.deepEqual(started, ['42']);
    assert.deepEqual(
      notifications.map(({ recipientUserId, instanceId, eventCode, dedupeKey }) => ({
        recipientUserId,
        instanceId,
        eventCode,
        dedupeKey,
      })),
      [
        {
          recipientUserId: '11',
          instanceId: '9',
          eventCode: 'ACTIVITY_ASSIGNED',
          dedupeKey: 'orient:42:assigned:1153',
        },
        {
          recipientUserId: '12',
          instanceId: '9',
          eventCode: 'ACTIVITY_ASSIGNED',
          dedupeKey: 'orient:42:assigned:1770',
        },
      ],
    );
  });

  it('keeps the approval when a head notification cannot be stored', async () => {
    const errors = [];
    const handler = createOrientationTrainingWorkflowHandler({
      repository: {
        TABLES: { N: { tableName: 'PRODUCTION' } },
        async setWorkflowStatus() {
          return true;
        },
        async startActivities() {
          return 1;
        },
        async findHeadUsers() {
          return [{ empNo: '1153', userId: '11' }];
        },
      },
      notificationStore: {
        async insertNotification() {
          throw Object.assign(new Error('ORA-02290: check constraint violated'), {
            errorNum: 2290,
          });
        },
      },
      logger: { error: (...args) => errors.push(args) },
    });

    await handler.applyStatus(
      {},
      { recordKey: { HEADER_ID: '42' }, status: 'APPROVED', instanceId: '9' },
    );
    assert.equal(errors.length, 1);
  });

  it('requires module VIEW for V2 record links and allows an approval participant', async () => {
    const repository = {
      TABLES: { N: { tableName: 'PRODUCTION' } },
      async findHeader() {
        return { createdBy: 'OTHER', empNo: 'EMPLOYEE' };
      },
      async isHrUser() {
        return false;
      },
      async findEmployeeNumberForUser() {
        return 'APPROVER';
      },
      async isSameDepartment() {
        return false;
      },
    };
    const runtime = {
      async timeline() {
        return [
          {
            requesterUserId: 'REQUESTER',
            tasks: [{ holderUserId: 'APPROVER_USER', originalUserId: 'ORIGINAL_APPROVER' }],
          },
        ];
      },
    };
    const withoutView = createOrientationTrainingWorkflowHandler({
      repository,
      runtime,
      holds: async () => false,
    });
    const withView = createOrientationTrainingWorkflowHandler({
      repository,
      runtime,
      holds: async () => true,
    });

    assert.equal(
      await withoutView.canView({}, { userId: 'APPROVER_USER', recordKey: { HEADER_ID: '42' } }),
      false,
    );
    assert.equal(
      await withView.canView({}, { userId: 'APPROVER_USER', recordKey: { HEADER_ID: '42' } }),
      true,
    );
  });
});

describe('orientation training new-hire journey', () => {
  let f;
  let hr;
  let staff;
  let nobody;
  beforeEach(async () => {
    f = setup({
      workflowRuntime: (store) =>
        workflowRuntimeStub(store, [
          { status: 'APPROVED', instanceId: '77', requesterUserId: '1' },
        ]),
    });
    hr = await signIn(f.store, f.hrUser);
    staff = await signIn(f.store, f.staffUser);
    nobody = await signIn(f.store, f.nobody);
  });
  const send = (method, path, session, body) =>
    request(f.app)
      [method](`${BASE}${path}`)
      .set('Cookie', session.cookie)
      .set('X-CSRF-Token', session.csrf)
      .send(body);
  const state = () => f.store.state.orientationTrainings;
  const grantActivities = (
    user = f.nobody,
    actions = ['VIEW', 'COMPLETE', 'SCHEDULE', 'ASSIGN'],
  ) => {
    const role = f.rbac.addRole(`ACT_${user.userId}_${Date.now()}`);
    for (const action of actions) f.rbac.grant(role, f.activityPermissions[action]);
    f.rbac.assign(user, role);
  };
  const seedApproved = (lines) =>
    f.store.seedOrientationTraining({
      header: { createdBy: 'E-HR', status: 'Approved', empNo: 'E-100Y' },
      flag: 'N',
      lines,
    });

  it('links a new schedule to a completed offer once, HR only', async () => {
    // Only Completed (HR recorded the acceptance date); a candidate-link Accepted or a legacy
    // Complete offer is not ready yet.
    f.store.state.orientationOffers = { 501: 'Completed', 502: 'Accepted', 503: 'Complete' };
    const created = await send('post', '', hr, { ...BODY, offerId: '501' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(state().headers.N.at(-1).offerId, '501');

    const duplicate = await send('post', '', hr, { ...BODY, offerId: '501' });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.error.code, 'ORIENTATION_EXISTS');

    const notReady = await send('post', '', hr, { ...BODY, offerId: '502' });
    assert.equal(notReady.status, 422);
    assert.equal(notReady.body.error.code, 'OFFER_NOT_READY');

    const fromComplete = await send('post', '', hr, { ...BODY, offerId: '503' });
    assert.equal(fromComplete.status, 422);
    assert.equal(fromComplete.body.error.code, 'OFFER_NOT_READY');

    const missing = await send('post', '', hr, { ...BODY, offerId: '999' });
    assert.equal(missing.status, 404);

    const staffLink = await send('post', '', staff, { ...BODY, empNo: 'E-STAFF', offerId: '501' });
    assert.equal(staffLink.status, 403);
  });

  it('refuses a head employee number that is not a listed manager or not the named head', async () => {
    for (const line of [
      { ...BODY.lines[0], departmentHeadEmpNo: '9999' },
      { ...BODY.lines[0], departmentHead: 'Someone Else', departmentHeadEmpNo: '1153' },
    ]) {
      const response = await send('post', '', hr, { ...BODY, lines: [line] });
      assert.equal(response.status, 422, JSON.stringify(response.body));
      assert.equal(response.body.error.code, 'INVALID_DEPARTMENT_HEAD');
    }
  });

  it('matches the head name regardless of extra spaces and letter case', async () => {
    // The comparison collapsed runs of the letter "s" instead of whitespace (/s+/ for /\s+/).
    const created = await send('post', '', hr, {
      ...BODY,
      lines: [
        { ...BODY.lines[0], departmentHead: '  manager   EXAMPLE ', departmentHeadEmpNo: '1153' },
      ],
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
  });

  it('stores the chosen head employee number and requires a head on every activity to submit', async () => {
    const created = await send('post', '', hr, {
      ...BODY,
      lines: [
        { ...BODY.lines[0], departmentHeadEmpNo: '1153' },
        {
          ...BODY.lines[0],
          department: 'Training with IT Dept',
          departmentHeadEmpNo: '',
          fromDate: TOMORROW,
          toDate: TOMORROW,
        },
      ],
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const headerId = created.body.data.headerId;
    assert.deepEqual(
      state()
        .lines.N.filter((line) => line.headerId === headerId)
        .map((line) => line.headEmpNo),
      ['1153', null],
    );

    const submitted = await send('post', `/${headerId}/submit?flag=N`, hr, {});
    assert.equal(submitted.status, 422, JSON.stringify(submitted.body));
    assert.equal(submitted.body.error.code, 'DEPARTMENT_HEAD_REQUIRED');
    assert.match(submitted.body.error.message, /Training with IT Dept/);
  });

  it('lets only the assigned head (or HR) record outcomes, from the activity date on', async () => {
    grantActivities(f.nobody);
    const headerId = seedApproved([
      { departmentHeadEmpNo: 'E-NONE', activityStatus: 'PENDING', fromDate: YESTERDAY },
      { departmentHeadEmpNo: 'E-NONE', activityStatus: 'PENDING', fromDate: TOMORROW },
      { departmentHeadEmpNo: 'E-STAFF', activityStatus: 'PENDING', fromDate: YESTERDAY },
    ]);

    const mine = await request(f.app).get(`${BASE}/activities/mine`).set('Cookie', nobody.cookie);
    assert.equal(mine.status, 200, JSON.stringify(mine.body));
    assert.equal(mine.body.data.length, 2);

    const notMine = await send('put', `/${headerId}/lines/3/outcome`, nobody, {
      outcome: 'COMPLETED',
    });
    assert.equal(notMine.status, 403);

    const early = await send('put', `/${headerId}/lines/2/outcome`, nobody, {
      outcome: 'COMPLETED',
    });
    assert.equal(early.status, 409);
    assert.equal(early.body.error.code, 'ACTIVITY_NOT_STARTED');

    const noReason = await send('put', `/${headerId}/lines/1/outcome`, nobody, {
      outcome: 'NOT_COMPLETED',
    });
    assert.equal(noReason.status, 400);

    const done = await send('put', `/${headerId}/lines/1/outcome`, nobody, {
      outcome: 'NOT_COMPLETED',
      remarks: 'Head was travelling',
    });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.deepEqual(done.body.data.progress, {
      total: 3,
      completed: 0,
      notCompleted: 1,
      pending: 2,
    });

    const byHr = await send('put', `/${headerId}/lines/3/outcome`, hr, { outcome: 'COMPLETED' });
    assert.equal(byHr.status, 200, JSON.stringify(byHr.body));
  });

  it('refuses outcomes before approval and once every activity has one', async () => {
    grantActivities(f.nobody);
    const draftId = f.store.seedOrientationTraining({
      header: { createdBy: 'E-HR', status: 'INPROCESS' },
      flag: 'N',
      lines: [{ departmentHeadEmpNo: 'E-NONE', fromDate: YESTERDAY }],
    });
    const notOpen = await send('put', `/${draftId}/lines/1/outcome`, nobody, {
      outcome: 'COMPLETED',
    });
    assert.equal(notOpen.status, 409);
    assert.equal(notOpen.body.error.code, 'ACTIVITY_NOT_OPEN');

    const headerId = seedApproved([
      { departmentHeadEmpNo: 'E-NONE', activityStatus: 'PENDING', fromDate: YESTERDAY },
    ]);
    const last = await send('put', `/${headerId}/lines/1/outcome`, nobody, {
      outcome: 'COMPLETED',
    });
    assert.equal(last.status, 200, JSON.stringify(last.body));
    assert.equal(last.body.data.progress.pending, 0);

    const again = await send('put', `/${headerId}/lines/1/outcome`, nobody, {
      outcome: 'NOT_COMPLETED',
      remarks: 'x',
    });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'ACTIVITIES_CLOSED');
  });

  it('refuses the activity filter on Shared Services schedules', async () => {
    const shared = await request(f.app)
      .get(`${BASE}?flag=Y&activity=OVERDUE`)
      .set('Cookie', hr.cookie);
    assert.equal(shared.status, 400);
    const production = await request(f.app)
      .get(`${BASE}?flag=N&activity=OVERDUE`)
      .set('Cookie', hr.cookie);
    assert.equal(production.status, 200, JSON.stringify(production.body));
  });

  it('lets the assigned head or HR postpone pending activities to today or a future date', async () => {
    grantActivities(f.nobody);
    const draftId = f.store.seedOrientationTraining({
      header: { createdBy: 'E-HR', status: 'INPROCESS' },
      flag: 'N',
      lines: [{ departmentHeadEmpNo: 'E-NONE', activityStatus: 'PENDING', fromDate: YESTERDAY }],
    });
    const notOpen = await send('put', `/${draftId}/lines/1/reschedule`, nobody, {
      fromDate: TOMORROW,
    });
    assert.equal(notOpen.status, 409);
    assert.equal(notOpen.body.error.code, 'ACTIVITY_NOT_OPEN');

    const headerId = seedApproved([
      { departmentHeadEmpNo: 'E-NONE', activityStatus: 'PENDING', fromDate: YESTERDAY },
      { departmentHeadEmpNo: 'E-NONE', activityStatus: 'PENDING', fromDate: TOMORROW },
      { departmentHeadEmpNo: 'E-NONE', activityStatus: 'COMPLETED', fromDate: YESTERDAY },
    ]);

    const notMine = await send('put', `/${headerId}/lines/1/reschedule`, staff, {
      fromDate: TOMORROW,
    });
    assert.equal(notMine.status, 403);

    const pastDate = await send('put', `/${headerId}/lines/1/reschedule`, nobody, {
      fromDate: YESTERDAY,
    });
    assert.equal(pastDate.status, 400);

    const badOrder = await send('put', `/${headerId}/lines/1/reschedule`, nobody, {
      fromDate: TOMORROW,
      toDate: YESTERDAY,
    });
    assert.equal(badOrder.status, 400);

    const postponed = await send('put', `/${headerId}/lines/1/reschedule`, nobody, {
      fromDate: TOMORROW,
      toDate: TOMORROW,
      remarks: 'Moved due to plant audit',
    });
    assert.equal(postponed.status, 200, JSON.stringify(postponed.body));
    assert.equal(postponed.body.data.fromDate, TOMORROW);
    assert.equal(postponed.body.data.toDate, TOMORROW);
    assert.equal(postponed.body.data.remarks, 'Moved due to plant audit');
    const updatedLine = state().lines.N.find(
      (line) => line.headerId === headerId && line.lineId === '1',
    );
    assert.equal(updatedLine.fromDate, TOMORROW);
    assert.equal(updatedLine.toDate, TOMORROW);
    assert.equal(updatedLine.orientationDays, '0');
    assert.equal(updatedLine.remarks, 'Moved due to plant audit');

    const byHrUpcoming = await send('put', `/${headerId}/lines/2/reschedule`, hr, {
      fromDate: TOMORROW,
    });
    assert.equal(byHrUpcoming.status, 200, JSON.stringify(byHrUpcoming.body));
    assert.equal(byHrUpcoming.body.data.toDate, TOMORROW);

    const completed = await send('put', `/${headerId}/lines/3/reschedule`, nobody, {
      fromDate: TOMORROW,
    });
    assert.equal(completed.status, 409);
    assert.equal(completed.body.error.code, 'ACTIVITY_ALREADY_DECIDED');
  });

  it('lets the assigned head or HR delegate pending activities to another trainer', async () => {
    grantActivities(f.nobody);
    const draftId = f.store.seedOrientationTraining({
      header: { createdBy: 'E-HR', status: 'INPROCESS' },
      flag: 'N',
      lines: [{ departmentHeadEmpNo: 'E-NONE', activityStatus: 'PENDING', fromDate: TODAY }],
    });
    const notOpen = await send('put', `/${draftId}/lines/1/delegate`, nobody, {
      trainerEmpNo: '1153',
    });
    assert.equal(notOpen.status, 409);
    assert.equal(notOpen.body.error.code, 'ACTIVITY_NOT_OPEN');

    const deniedLookup = await request(f.app)
      .get(`${BASE}/activities/trainers`)
      .set('Cookie', staff.cookie);
    assert.equal(deniedLookup.status, 403);

    const headerId = seedApproved([
      {
        departmentHeadEmpNo: 'E-NONE',
        departmentHead: 'Initial Head',
        activityStatus: 'PENDING',
        fromDate: TODAY,
      },
      {
        departmentHeadEmpNo: '1153',
        departmentHead: 'Manager Example',
        activityStatus: 'PENDING',
        fromDate: TOMORROW,
      },
      { departmentHeadEmpNo: 'E-NONE', activityStatus: 'COMPLETED', fromDate: YESTERDAY },
    ]);

    const trainersLookup = await request(f.app)
      .get(`${BASE}/activities/trainers`)
      .set('Cookie', nobody.cookie);
    assert.equal(trainersLookup.status, 200, JSON.stringify(trainersLookup.body));
    assert.deepEqual(trainersLookup.body.data, [{ empNo: '1153', fullName: 'Manager Example' }]);

    const notMine = await send('put', `/${headerId}/lines/1/delegate`, staff, {
      trainerEmpNo: '1153',
    });
    assert.equal(notMine.status, 403);

    const unknownTrainer = await send('put', `/${headerId}/lines/1/delegate`, nobody, {
      trainerEmpNo: '999999',
    });
    assert.equal(unknownTrainer.status, 422);
    assert.equal(unknownTrainer.body.error.code, 'INVALID_DEPARTMENT_HEAD');

    const sameTrainer = await send('put', `/${headerId}/lines/2/delegate`, hr, {
      trainerEmpNo: '1153',
    });
    assert.equal(sameTrainer.status, 409);
    assert.equal(sameTrainer.body.error.code, 'SAME_ACTIVITY_TRAINER');

    const delegated = await send('put', `/${headerId}/lines/1/delegate`, nobody, {
      trainerEmpNo: '1153',
      remarks: 'Original trainer is unavailable',
    });
    assert.equal(delegated.status, 200, JSON.stringify(delegated.body));
    assert.deepEqual(delegated.body.data, {
      headerId,
      lineId: '1',
      trainerEmpNo: '1153',
      trainerName: 'Manager Example',
      remarks: 'Original trainer is unavailable',
    });

    const lineAfter = state().lines.N.find(
      (line) => line.headerId === headerId && line.lineId === '1',
    );
    assert.equal(lineAfter.departmentHeadEmpNo, '1153');
    assert.equal(lineAfter.departmentHead, 'Manager Example');
    assert.equal(lineAfter.remarks, 'Original trainer is unavailable');

    const mineAfter = await request(f.app)
      .get(`${BASE}/activities/mine`)
      .set('Cookie', nobody.cookie);
    assert.equal(mineAfter.status, 200);
    assert.equal(mineAfter.body.data.length, 0);

    const completed = await send('put', `/${headerId}/lines/3/delegate`, nobody, {
      trainerEmpNo: '1153',
    });
    assert.equal(completed.status, 409);
    assert.equal(completed.body.error.code, 'ACTIVITY_ALREADY_DECIDED');
  });

  it('enforces Security Administration grants and explicit DENY overrides on orientation activities', async () => {
    const headerId = seedApproved([
      { departmentHeadEmpNo: 'E-NONE', activityStatus: 'PENDING', fromDate: TODAY },
    ]);

    const deniedView = await request(f.app)
      .get(`${BASE}/activities/mine`)
      .set('Cookie', nobody.cookie);
    assert.equal(deniedView.status, 403);
    assert.equal(f.store.auditEvents('ACCESS_DENIED').at(-1).reasonCode, 'NO_GRANT');

    grantActivities(f.nobody, ['VIEW']);
    const allowedView = await request(f.app)
      .get(`${BASE}/activities/mine`)
      .set('Cookie', nobody.cookie);
    assert.equal(allowedView.status, 200);
    assert.equal(allowedView.body.data.length, 1);

    const missingSchedule = await send('put', `/${headerId}/lines/1/reschedule`, nobody, {
      fromDate: TOMORROW,
    });
    assert.equal(missingSchedule.status, 403);
    assert.equal(f.store.auditEvents('ACCESS_DENIED').at(-1).reasonCode, 'NO_GRANT');

    f.rbac.override(f.nobody, f.activityPermissions.VIEW, 'DENY');
    const overriddenView = await request(f.app)
      .get(`${BASE}/activities/mine`)
      .set('Cookie', nobody.cookie);
    assert.equal(overriddenView.status, 403);
    assert.equal(f.store.auditEvents('ACCESS_DENIED').at(-1).reasonCode, 'EXPLICIT_DENY');
  });
});

describe('orientation activity outcomes (service)', () => {
  const build = ({ runtime, notificationStore, delivery, logger } = {}) => {
    const store = createAuthStore();
    installOrientationTrainings(store);
    const service = createOrientationTrainingService({
      repository: store.orientationTrainingRepository,
      withConnection: (_pool, work) => work({}),
      withTransaction: (_pool, work) => work({}),
      workflowRuntime: runtime,
      notificationStore,
      delivery,
      logger: logger ?? { error() {} },
    });
    const headerId = store.seedOrientationTraining({
      // CREATED_BY holds a user ID here; it must not be read as an employee number.
      header: { createdBy: '1234', status: 'Approved' },
      flag: 'N',
      lines: [{ departmentHeadEmpNo: '500', activityStatus: 'PENDING', fromDate: YESTERDAY }],
    });
    return { store, service, headerId };
  };
  const head = { userId: '9001', employeeNumber: '500' };

  it('records the acting USER_ID and tells the workflow requester when all are done', async () => {
    const sent = [];
    const { store, service, headerId } = build({
      runtime: {
        async timeline() {
          return [{ status: 'APPROVED', instanceId: '77', requesterUserId: '42' }];
        },
      },
      notificationStore: {
        async insertNotification(_connection, notification) {
          sent.push(notification);
        },
      },
    });
    const result = await service.recordActivityOutcome(head, headerId, '1', {
      outcome: 'COMPLETED',
    });
    assert.equal(result.progress.pending, 0);
    assert.equal(store.state.orientationTrainings.lines.N[0].actedBy, '9001');
    assert.deepEqual(
      sent.map(({ recipientUserId, instanceId, eventCode }) => ({
        recipientUserId,
        instanceId,
        eventCode,
      })),
      [{ recipientUserId: '42', instanceId: '77', eventCode: 'ACTIVITIES_DONE' }],
    );
  });

  it('still saves the last outcome when the notification cannot be built', async () => {
    const errors = [];
    const { store, service, headerId } = build({
      runtime: {
        async timeline() {
          throw new Error('timeline unavailable');
        },
      },
      logger: { error: (...args) => errors.push(args) },
    });
    const result = await service.recordActivityOutcome(head, headerId, '1', {
      outcome: 'COMPLETED',
    });
    assert.equal(result.progress.pending, 0);
    assert.equal(store.state.orientationTrainings.lines.N[0].activityStatus, 'COMPLETED');
    assert.equal(errors.length, 1);
  });

  it('delegates an activity to another trainer and notifies them when they hold an account', async () => {
    const sent = [];
    const { store, service, headerId } = build({
      runtime: {
        async timeline() {
          return [{ status: 'APPROVED', instanceId: '88', requesterUserId: '42' }];
        },
      },
      notificationStore: {
        async insertNotification(_connection, notification) {
          sent.push(notification);
        },
      },
    });
    store.state.users.push({ userId: '9002', employeeNumber: '1153', status: 'ACTIVE' });

    const delegated = await service.delegateActivity(head, headerId, '1', {
      trainerEmpNo: '1153',
      remarks: 'Covering while head is on leave',
    });
    assert.equal(delegated.trainerEmpNo, '1153');
    assert.equal(delegated.trainerName, 'Manager Example');
    assert.equal(store.state.orientationTrainings.lines.N[0].departmentHeadEmpNo, '1153');
    assert.equal(store.state.orientationTrainings.lines.N[0].actedBy, '9001');
    assert.deepEqual(
      sent.map(({ recipientUserId, instanceId, eventCode }) => ({
        recipientUserId,
        instanceId,
        eventCode,
      })),
      [{ recipientUserId: '9002', instanceId: '88', eventCode: 'ACTIVITY_ASSIGNED' }],
    );
  });

  it('emails affected users when an activity is postponed without failing if delivery errs', async () => {
    const emails = [];
    const errors = [];
    const { store, service, headerId } = build({
      delivery: {
        configured: true,
        async deliverWorkflowMessage(payload) {
          emails.push(payload);
          if (payload.to === 'hr@zamil.example') throw new Error('smtp temporary failure');
        },
      },
      logger: { error: (...args) => errors.push(args) },
    });
    store.state.orientationEmails = { 'E-100Y': 'Trainee@zamil.example' };
    store.state.users.push({
      userId: '1234',
      employeeNumber: 'E-SCHED',
      email: 'hr@zamil.example',
    });

    const updated = await service.rescheduleActivity(head, headerId, '1', {
      fromDate: TOMORROW,
      toDate: TWO_DAYS,
      remarks: 'Trainer travelling until next week',
    });
    assert.equal(updated.fromDate, TOMORROW);
    assert.equal(updated.toDate, TWO_DAYS);
    assert.equal(store.state.orientationTrainings.lines.N[0].fromDate, TOMORROW);
    assert.deepEqual(
      emails.map((entry) => entry.to),
      ['trainee@zamil.example', 'hr@zamil.example'],
    );
    assert.match(emails[0].subject, /Orientation activity postponed/);
    assert.match(emails[0].text, new RegExp(`${TOMORROW}.*${TWO_DAYS}`));
    assert.match(emails[0].html, /Trainer travelling until next week/);
    assert.equal(errors.length, 1);
  });
});
