import assert from 'node:assert/strict';
import test from 'node:test';

import request from 'supertest';

import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { invalidateDirectory } from '../src/modules/training-hub/domain/context.js';
import { createTrainingHubWorkflowV2 } from '../src/modules/training-hub/domain/workflowV2.js';
import {
  loadTrainingHub,
  selectTrainingHubLoader,
} from '../src/modules/workflow-manager-v2/integration/hubs/trainingRequest.adapter.js';
import { buildTrainingHubApp, memoryStore, person } from './helpers/trainingHubFakes.js';

// Riyadh business date 2027-01-10.
const clock = () => new Date('2027-01-10T08:00:00.000Z');
const BASE = '/api/v1/training-hub';

function session(id, extra = {}) {
  return {
    id,
    title: `Session ${id}`,
    skillId: 7,
    sessionType: 'INTERNAL',
    trainerPersonId: 3,
    provider: null,
    startDate: '2027-01-20',
    endDate: '2027-01-20',
    startTime: '09:00',
    endTime: '12:00',
    capacity: 2,
    externalSeats: 0,
    bandFrom: 0,
    bandTo: 2,
    costHalalas: 0,
    location: 'Room 1',
    deliveryMode: 'IN_PERSON',
    description: null,
    statusCode: 'SCHEDULED',
    attendanceLockedAt: null,
    createdAt: 'x',
    updatedAt: 'x',
    ...extra,
  };
}

const step = (id, requestId, stepNo, extra = {}) => ({
  id,
  requestId,
  stepNo,
  label: `Step ${stepNo}`,
  approverType: 'DIRECT_MANAGER',
  roleCode: null,
  approverPersonId: null,
  originalPersonId: null,
  delegatedFrom: null,
  forwardedFrom: null,
  statusCode: 'WAITING',
  sinceAt: null,
  actedAt: null,
  actedBy: null,
  comments: null,
  remindedAt: null,
  ...extra,
});

const req = (id, extra = {}) => ({
  id,
  requestNo: `TR-2027-${String(id).padStart(5, '0')}`,
  personId: 1,
  sessionId: 100,
  reason: 'Need it',
  statusCode: 'PENDING',
  currentStepNo: 1,
  createdBy: 1,
  createdAt: '2027-01-05T08:00:00.000Z',
  decidedAt: null,
  waitlistedAt: null,
  updatedAt: '2027-01-05T08:00:00.000Z',
  ...extra,
});

/**
 * Person 1 reports to 2; 3 is the trainer; 4 is unrelated; 5 holds REQUESTS:MANAGE (HR pool). Request 500 is on the
 * local engine (manager step pending, HR Lead waiting); request 501 is a V2 request.
 */
function seed() {
  return {
    employees: [
      person(1, { supervisorPersonId: 2, jobName: 'Developer' }),
      person(2, { jobName: 'Lead' }),
      person(3, { jobName: 'Trainer' }),
      person(4),
      person(5, { jobName: 'HR' }),
      person(6, { activeFlag: false }),
      person(7),
    ],
    employeeExt: [],
    positionJobs: [{ id: 1, positionId: 50, jobName: 'Developer' }],
    positions: [
      {
        id: 50,
        name: 'Developer',
        versionNo: 1,
        statusCode: 'APPROVED',
        ownerPersonId: 2,
        requestLimit: null,
      },
    ],
    positionSkillsApproved: [
      {
        id: 1,
        positionId: 50,
        versionNo: 1,
        skillId: 7,
        requirementCode: 'R',
        targetLevel: 3,
        criticalFlag: false,
      },
    ],
    positionSkills: [],
    skills: [{ id: 7, code: 'JS', name: 'JavaScript', categoryId: 1, activeFlag: true }],
    categories: [],
    employeeSkills: [
      { id: 1, personId: 1, skillId: 7, skillLevel: 1, assessedAt: 'x', sourceCode: 'X' },
    ],
    sessions: [
      session(100, { title: 'JS basics' }),
      session(102, { title: 'Second' }),
      session(103, { title: 'Third', startDate: '2027-01-25', endDate: '2027-01-25' }),
    ],
    requests: [req(500), req(501, { sessionId: 102, currentStepNo: null })],
    exams: [],
    examResults: [],
    approvalSteps: [
      step(1, 500, 1, {
        approverPersonId: 2,
        originalPersonId: 2,
        statusCode: 'PENDING',
        sinceAt: '2027-01-07T08:00:00.000Z',
      }),
      step(2, 500, 2, { approverType: 'ROLE', roleCode: 'HR_LEAD', label: 'HR Lead' }),
    ],
    delegations: [],
    rules: [],
    settings: [],
    notifications: [],
    audit: [],
    // 5 holds REQUESTS:MANAGE, so legacy steps routed to a hub role (HR_LEAD) go to them.
    holders: [{ personId: 5, permission: 'TRAINING_HUB.REQUESTS:MANAGE' }],
  };
}

const as = (personId, permissions = ['HUB:VIEW'], data = seed()) =>
  buildTrainingHubApp({
    data,
    clock,
    permissions,
    user: { userId: `u${personId}`, employeeNumber: String(1000 + personId) },
  });

const post = (app, path, body = {}) =>
  request(app).post(`${BASE}${path}`).set(CSRF_HEADER, 'token-1').send(body);

/* ------------------------------ submit ------------------------------ */

test('POST /requests is refused with 409 while V2 is not live, after the hub checks pass', async () => {
  const data = seed();
  const { body } = await post(as(1, undefined, data).app, '/requests', {
    personId: 1,
    sessionId: 103,
    reason: 'I want to learn this',
  }).expect(409);
  assert.equal(body.error.code, 'INVALID_STATE');
  assert.equal(
    body.error.message,
    'Training request approvals are not configured in Workflow Manager V2.',
  );
  assert.equal(data.requests.length, 2, 'nothing is written');
});

test('POST /requests points to V2 when it is live', async () => {
  const data = { ...seed(), wf2Live: true };
  const { body } = await post(as(1, undefined, data).app, '/requests', {
    personId: 1,
    sessionId: 103,
    reason: 'I want to learn this',
  }).expect(409);
  assert.equal(body.error.message, 'Submit this training request through Workflow Manager V2.');
});

test('POST /requests refuses another person outside the team, bad bodies and missing CSRF', async () => {
  const forbidden = await post(as(4).app, '/requests', {
    personId: 1,
    sessionId: 102,
    reason: 'x',
  }).expect(403);
  assert.equal(forbidden.body.error.code, 'FORBIDDEN');
  await post(as(1).app, '/requests', { personId: 1, sessionId: 102, reason: '' }).expect(400);
  await post(as(1).app, '/requests', {
    personId: 1,
    sessionId: 102,
    reason: 'ok',
    statusCode: 'APPROVED',
  }).expect(400);
  await request(as(1).app)
    .post(`${BASE}/requests`)
    .send({ personId: 1, sessionId: 102, reason: 'ok' })
    .expect(403);
});

test('GET /requests/approval-mode reports whether V2 is live', async () => {
  const { body } = await request(as(1).app).get(`${BASE}/requests/approval-mode`).expect(200);
  assert.deepEqual(body.data, { managedInV2: false });
});

/* ------------------------------ read models ------------------------------ */

test('GET /requests scopes: mine, team, and all only with REQUESTS:VIEW', async () => {
  const mine = (await request(as(1).app).get(`${BASE}/requests`).expect(200)).body.data;
  assert.deepEqual(mine.map((r) => r.id).sort(), [500, 501]);
  assert.equal(mine.find((r) => r.id === 500).positionName, 'Developer');
  assert.equal(mine.find((r) => r.id === 500).canWithdraw, true);
  assert.equal(mine.find((r) => r.id === 501).canWithdraw, false, 'V2 requests withdraw in V2');

  const team = (await request(as(2).app).get(`${BASE}/requests?scope=team`).expect(200)).body.data;
  assert.equal(team.length, 2);
  assert.equal(team.find((r) => r.id === 500).canDecide, true);

  const refused = await request(as(4).app).get(`${BASE}/requests?scope=all`).expect(403);
  assert.equal(refused.body.error.details.reason, 'MISSING_PERMISSION');
  await request(as(4, ['HUB:VIEW', 'REQUESTS:VIEW']).app)
    .get(`${BASE}/requests?scope=all`)
    .expect(200);
  await request(as(1).app).get(`${BASE}/requests?scope=other`).expect(400);
});

test('GET /requests/:id is visible to the requester, approvers and trainer only', async () => {
  const r = (await request(as(2).app).get(`${BASE}/requests/500`).expect(200)).body.data;
  assert.equal(r.steps.length, 2);
  assert.ok(Array.isArray(r.eligibilityNow), 'deciders see current eligibility');
  await request(as(3).app).get(`${BASE}/requests/500`).expect(200);
  await request(as(4).app).get(`${BASE}/requests/500`).expect(403);
  await request(as(4, ['HUB:VIEW', 'REQUESTS:VIEW']).app)
    .get(`${BASE}/requests/500`)
    .expect(200);
  await request(as(1).app).get(`${BASE}/requests/999`).expect(404);
  await request(as(1).app).get(`${BASE}/requests/abc`).expect(400);
});

/* ------------------------------ local engine ------------------------------ */

test('local engine: manager approves, HR Lead approves, the seat is confirmed', async () => {
  const data = seed();
  const inbox = (
    await request(as(2, undefined, data).app)
      .get(`${BASE}/approvals`)
      .expect(200)
  ).body.data;
  assert.deepEqual(
    inbox.waiting.map((r) => r.id),
    [500],
  );
  assert.equal(inbox.waiting[0].waitingDays, 3);

  const afterManager = (
    await post(as(2, undefined, data).app, '/requests/500/decision', {
      action: 'approve',
    }).expect(200)
  ).body.data;
  assert.equal(afterManager.currentStepNo, 2);
  assert.equal(afterManager.steps[0].status, 'APPROVED');
  assert.equal(afterManager.steps[1].status, 'PENDING');

  await post(as(4, undefined, data).app, '/requests/500/decision', { action: 'approve' }).expect(
    409,
  );
  const done = (
    await post(as(5, undefined, data).app, '/requests/500/decision', {
      action: 'approve',
    }).expect(200)
  ).body.data;
  assert.equal(done.status, 'APPROVED');
  assert.ok(
    data.notifications.some((n) => n.personId === 1 && /seat is confirmed/.test(n.message)),
  );
  // Each decision locks the request, then its session, before reading them (no double approval,
  // no overbooking under concurrent decisions).
  const sessionId = data.requests.find((r) => r.id === 500).sessionId;
  assert.deepEqual(data.locks.slice(0, 2), [
    ['requests', { id: 500 }],
    ['sessions', { id: sessionId }],
  ]);
});

test("legacy role steps: decided by REQUESTS:MANAGE (live) or a holder's delegate, nobody else", async () => {
  // At the HR_LEAD step; nobody is in the directory's holder list.
  const atRoleStep = () => {
    const data = seed();
    data.holders = [];
    data.approvalSteps[0].statusCode = 'APPROVED';
    data.approvalSteps[1].statusCode = 'PENDING';
    data.requests[0].currentStepNo = 2;
    return data;
  };
  // Without the permission (a system administrator is not automatically the HR pool): refused.
  await post(as(4, undefined, atRoleStep()).app, '/requests/500/decision', {
    action: 'approve',
  }).expect(409);
  // The caller's own REQUESTS:MANAGE counts at once, before the directory cache refreshes.
  const live = atRoleStep();
  const done = (
    await post(as(4, ['HUB:VIEW', 'REQUESTS:MANAGE'], live).app, '/requests/500/decision', {
      action: 'approve',
    }).expect(200)
  ).body.data;
  assert.equal(done.status, 'APPROVED');

  // A delegate acts for an absent holder.
  const delegated = atRoleStep();
  delegated.holders = [{ personId: 5, permission: 'TRAINING_HUB.REQUESTS:MANAGE' }];
  delegated.delegations.push({
    id: 9,
    fromPersonId: 5,
    toPersonId: 4,
    startDate: '2027-01-01',
    endDate: '2027-01-31',
    reason: null,
    cancelledFlag: false,
    createdBy: 5,
    createdAt: 'x',
  });
  const inbox = (await request(as(4, undefined, delegated).app).get(`${BASE}/approvals`)).body.data;
  assert.deepEqual(
    inbox.waiting.map((r) => r.id),
    [500],
  );
});

test('local engine: reject needs a reason and closes the route', async () => {
  const data = seed();
  const app = as(2, undefined, data).app;
  await post(app, '/requests/500/decision', { action: 'reject', comment: 'no' }).expect(400);
  await post(app, '/requests/500/decision', { action: 'forward' }).expect(400);
  const r = (
    await post(app, '/requests/500/decision', {
      action: 'reject',
      comment: 'Not this quarter',
    }).expect(200)
  ).body.data;
  assert.equal(r.status, 'REJECTED');
  assert.equal(r.steps[1].status, 'CANCELLED');
});

test('local engine: forward goes to an active colleague, not the trainee', async () => {
  const data = seed();
  const app = as(2, undefined, data).app;
  await post(app, '/requests/500/decision', { action: 'forward', forwardTo: 1 }).expect(400);
  await post(app, '/requests/500/decision', { action: 'forward', forwardTo: 6 }).expect(400);
  await post(app, '/requests/500/decision', { action: 'forward', forwardTo: 4 }).expect(200);
  assert.equal(data.approvalSteps[0].approverPersonId, 4);
  assert.equal(data.approvalSteps[0].forwardedFrom, 2);
});

test('bulk approve skips paid sessions and requests not waiting for the caller', async () => {
  const data = seed();
  data.sessions[1].costHalalas = 50000;
  const { body } = await post(as(2, undefined, data).app, '/requests/bulk-approve', {
    ids: [500, 501, 999],
  }).expect(200);
  assert.equal(body.data.approved, 1);
  assert.deepEqual(
    body.data.skipped.map((s) => s.id),
    [501, 999],
  );
  await post(as(2).app, '/requests/bulk-approve', { ids: [] }).expect(400);
});

test('withdraw: requester or REQUESTS:MANAGE; V2 requests withdraw in V2', async () => {
  const data = seed();
  await post(as(4, undefined, data).app, '/requests/500/withdraw').expect(403);
  const v2 = await post(as(1, undefined, data).app, '/requests/501/withdraw').expect(409);
  assert.equal(v2.body.error.message, 'Withdraw this request in Workflow Manager V2.');
  const r = (
    await post(as(1, undefined, data).app, '/requests/500/withdraw', { comment: 'Busy' }).expect(
      200,
    )
  ).body.data;
  assert.equal(r.status, 'WITHDRAWN');
  assert.ok(r.steps.every((s) => s.status === 'CANCELLED'));
  await post(as(1, undefined, data).app, '/requests/500/withdraw').expect(409);
});

test('withdrawing a seated request promotes the waitlist when enabled', async () => {
  const data = seed();
  data.settings.push({ settingKey: 'WAITLIST_AUTO_PROMOTE', settingValue: 'Y' });
  data.sessions[0].capacity = 1;
  data.requests[0] = req(500, { statusCode: 'APPROVED', currentStepNo: null });
  data.requests.push(
    req(502, { personId: 7, createdBy: 7, statusCode: 'WAITLISTED', currentStepNo: null }),
  );
  await post(as(1, undefined, data).app, '/requests/500/withdraw').expect(200);
  assert.equal(data.requests.find((r) => r.id === 502).statusCode, 'APPROVED');
});

/* ------------------------------ delegations ------------------------------ */

test('delegations: create, list, overlap and self refused, cancel by owner only', async () => {
  const data = seed();
  const app2 = as(2, undefined, data).app;
  const created = await post(app2, '/delegations', {
    toPersonId: 4,
    startDate: '2027-01-10',
    endDate: '2027-01-15',
  }).expect(201);
  assert.equal(created.body.data.length, 1);
  assert.equal(created.body.data[0].active, true);

  await post(app2, '/delegations', {
    toPersonId: 3,
    startDate: '2027-01-12',
    endDate: '2027-01-20',
  }).expect(409);
  await post(app2, '/delegations', {
    toPersonId: 2,
    startDate: '2027-02-01',
    endDate: '2027-02-02',
  }).expect(400);
  await post(app2, '/delegations', {
    toPersonId: 3,
    startDate: '2027-02-05',
    endDate: '2027-02-01',
  }).expect(400);
  await post(as(4, undefined, data).app, '/delegations', {
    fromPersonId: 2,
    toPersonId: 3,
    startDate: '2027-02-01',
    endDate: '2027-02-02',
  }).expect(403);

  const id = created.body.data[0].id;
  const others = (await request(as(5, undefined, data).app).get(`${BASE}/delegations?all=1`)).body
    .data;
  assert.equal(others.length, 0, 'all=1 without DELEGATIONS:MANAGE lists only mine');
  const all = (
    await request(as(5, ['HUB:VIEW', 'DELEGATIONS:MANAGE'], data).app).get(
      `${BASE}/delegations?all=1`,
    )
  ).body.data;
  assert.equal(all.length, 1);

  await request(as(5, undefined, data).app)
    .delete(`${BASE}/delegations/${id}`)
    .set(CSRF_HEADER, 'token-1')
    .expect(403);
  await request(app2).delete(`${BASE}/delegations/${id}`).expect(403); // no CSRF token
  await request(app2).delete(`${BASE}/delegations/${id}`).set(CSRF_HEADER, 'token-1').expect(200);
  assert.equal(data.delegations[0].cancelledFlag, true);
});

test('a delegate receives the next person step and can decide it', async () => {
  const data = seed();
  data.approvalSteps = [
    step(1, 500, 1, { approverType: 'ROLE', roleCode: 'HR_LEAD', statusCode: 'PENDING' }),
    step(2, 500, 2, { approverPersonId: 2, originalPersonId: 2 }),
  ];
  data.delegations.push({
    id: 9,
    fromPersonId: 2,
    toPersonId: 4,
    startDate: '2027-01-01',
    endDate: '2027-01-31',
    reason: null,
    cancelledFlag: false,
    createdBy: 2,
    createdAt: 'x',
  });
  await post(as(5, undefined, data).app, '/requests/500/decision', { action: 'approve' }).expect(
    200,
  );
  assert.equal(data.approvalSteps[1].approverPersonId, 4);
  assert.equal(data.approvalSteps[1].delegatedFrom, 2);
  const inbox = (await request(as(4, undefined, data).app).get(`${BASE}/approvals`)).body.data;
  assert.deepEqual(
    inbox.waiting.map((r) => r.id),
    [500],
  );
});

/* ------------------------------ Workflow Manager V2 ------------------------------ */

function v2(data) {
  const store = memoryStore(data);
  invalidateDirectory({ store });
  const locks = [];
  const hub = createTrainingHubWorkflowV2({
    clock,
    bind: () => ({
      store,
      run: (fn) => store.tx(fn),
      lock: async (table, id) => locks.push(`${table}:${id}`),
    }),
  });
  return { hub, locks };
}

test('V2 submit creates the request on the V2 connection and starts the approval', async () => {
  const data = seed();
  const { hub, locks } = v2(data);
  let started;
  const id = await hub.submitV2TrainingRequest(
    {},
    '1001',
    { personId: 1, sessionId: 103, reason: 'Grow my JavaScript skills' },
    async (requestId) => {
      started = requestId;
    },
    ['TRAINING_HUB.HUB:VIEW'],
  );
  assert.equal(started, id);
  assert.deepEqual(locks, ['sessions:103']);
  const row = data.requests.find((r) => r.id === id);
  assert.equal(row.statusCode, 'PENDING');
  assert.equal(row.currentStepNo, null);
  assert.match(row.requestNo, /^TR-2027-/);
});

test('V2 submit refuses bad bodies, unknown accounts, outsiders and trainees without a manager', async () => {
  const { hub } = v2(seed());
  const noop = async () => undefined;
  await assert.rejects(
    hub.submitV2TrainingRequest({}, '1001', { personId: 1 }, noop),
    (e) => e.code === 'VALIDATION',
  );
  await assert.rejects(
    hub.submitV2TrainingRequest({}, '9999', { personId: 1, sessionId: 102, reason: 'x' }, noop),
    (e) => e.statusCode === 403,
  );
  await assert.rejects(
    hub.submitV2TrainingRequest({}, '1004', { personId: 1, sessionId: 102, reason: 'x' }, noop),
    (e) => e.statusCode === 403,
  );
  await assert.rejects(
    hub.submitV2TrainingRequest({}, '1004', { personId: 4, sessionId: 102, reason: 'x' }, noop),
    (e) => e.code === 'POLICY_BLOCK' && /direct manager/.test(e.message),
  );
});

test('V2 canView and outcomes: approve seats, trainee cannot decide, withdraw rules', async () => {
  const data = seed();
  const { hub } = v2(data);
  assert.equal(await hub.canViewV2TrainingRequest({}, '1001', 501), true);
  assert.equal(await hub.canViewV2TrainingRequest({}, '1004', 501), false);
  assert.equal(await hub.canViewV2TrainingRequest({}, '1004', 777), false);

  await assert.rejects(
    hub.applyV2TrainingOutcome({}, '1001', 501, 'APPROVED'),
    (e) => e.statusCode === 403,
  );
  await assert.rejects(
    hub.applyV2TrainingOutcome({}, '1002', 500, 'APPROVED'),
    (e) => e.code === 'INVALID_STATE',
    'local-engine requests are not V2 records',
  );
  await assert.rejects(
    hub.applyV2TrainingOutcome({}, '1002', 501, 'RETURNED'),
    (e) => e.code === 'INVALID_STATE',
  );
  await assert.rejects(
    hub.applyV2TrainingOutcome({}, '1004', 501, 'WITHDRAWN'),
    (e) => e.statusCode === 403,
  );
  await hub.applyV2TrainingOutcome({}, '1002', 501, 'IN_PROCESS');
  assert.equal(data.requests[1].statusCode, 'PENDING');
  await hub.applyV2TrainingOutcome({}, '1002', 501, 'APPROVED');
  assert.equal(data.requests[1].statusCode, 'APPROVED');
});

test('V2 outcomes: Workflow Manager tells the trainee, the hub tells only who raised it for them', async () => {
  const own = seed();
  await v2(own).hub.applyV2TrainingOutcome({}, '1002', 501, 'REJECTED');
  assert.equal(own.requests[1].statusCode, 'REJECTED');
  assert.deepEqual(own.notifications, [], 'no second message for the trainee');

  const nominated = seed();
  nominated.requests[1].createdBy = 5;
  await v2(nominated).hub.applyV2TrainingOutcome({}, '1002', 501, 'REJECTED');
  assert.deepEqual(
    nominated.notifications.map((n) => n.personId),
    [5],
  );
  assert.match(nominated.notifications[0].message, /^Training request rejected: ./);

  const approved = seed();
  approved.requests[1].createdBy = 5;
  await v2(approved).hub.applyV2TrainingOutcome({}, '1002', 501, 'APPROVED');
  assert.deepEqual(
    approved.notifications.map((n) => n.personId),
    [5],
  );
});

test('V2 approval of a full session still tells the trainee about the waitlist', async () => {
  const data = seed();
  data.sessions.find((s) => s.id === data.requests[1].sessionId).capacity = 0;
  await v2(data).hub.applyV2TrainingOutcome({}, '1002', 501, 'APPROVED');
  assert.equal(data.requests[1].statusCode, 'WAITLISTED');
  assert.ok(data.notifications.some((n) => n.personId === 1 && /waitlist/.test(n.message)));
});

test('the adapter uses the in-process module only when TRAINING_HUB_MODULE_ENABLED is on', async () => {
  assert.equal(selectTrainingHubLoader({ trainingHub: { enabled: false } }), loadTrainingHub);
  const load = selectTrainingHubLoader({ trainingHub: { enabled: true, dbSchema: null } });
  const hub = await load();
  assert.equal(await load(), hub, 'created once');
  assert.equal(typeof hub.submitV2TrainingRequest, 'function');
  assert.equal(typeof hub.canViewV2TrainingRequest, 'function');
  assert.equal(typeof hub.applyV2TrainingOutcome, 'function');
});
