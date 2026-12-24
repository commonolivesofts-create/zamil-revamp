import assert from 'node:assert/strict';
import test from 'node:test';

import request from 'supertest';

import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { buildTrainingHubApp, person } from './helpers/trainingHubFakes.js';

// Riyadh business date 2027-01-10.
const clock = () => new Date('2027-01-10T08:00:00.000Z');
const BASE = '/api/v1/training-hub';

function seed() {
  return {
    employees: [
      person(1, { supervisorPersonId: 2, jobName: 'Developer' }),
      person(2, { jobName: 'Lead' }),
      person(3, { jobName: 'Trainer' }),
      person(5, { jobName: 'HR' }),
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
      session(101, { title: 'Old cancelled', statusCode: 'CANCELLED' }),
    ],
    requests: [],
    exams: [],
    examResults: [],
    approvalSteps: [],
    delegations: [],
    rules: [],
    settings: [],
    notifications: [
      { id: 1, personId: 1, message: 'Hi', linkPath: '/', createdAt: 'a', readFlag: false },
    ],
    audit: [],
    holders: [],
  };
}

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

const sessionBody = (extra = {}) => ({
  title: 'Advanced JS',
  skillId: 7,
  sessionType: 'INTERNAL',
  trainerPersonId: 3,
  startDate: '2027-02-01',
  endDate: '2027-02-01',
  startTime: '09:00',
  endTime: '12:00',
  capacity: 10,
  bandFrom: 0,
  bandTo: 2,
  costSar: 0,
  location: 'Room 2',
  deliveryMode: 'IN_PERSON',
  ...extra,
});

const as = (personId, permissions = ['HUB:VIEW'], data = seed()) =>
  buildTrainingHubApp({
    data,
    clock,
    permissions,
    user: { userId: `u${personId}`, employeeNumber: String(1000 + personId) },
  });

/* ------------------------------ /me ------------------------------ */

test('GET /me returns the caller, their counts and their TrainingHub permissions', async () => {
  const { app } = as(1, ['HUB:VIEW', 'REPORTS:VIEW']);
  const { body } = await request(app).get(`${BASE}/me`).expect(200);
  const me = body.data;
  assert.equal(me.personId, 1);
  assert.equal(me.positionName, 'Developer');
  assert.equal(me.managerName, 'Person 2');
  assert.equal(me.isManager, false);
  assert.equal(me.counts.unread, 1);
  assert.equal(me.counts.profilesPending, 0);
  assert.deepEqual(me.permissions, ['TRAINING_HUB.HUB:VIEW', 'TRAINING_HUB.REPORTS:VIEW']);
});

test('GET /me marks managers, trainers and JSM owners', async () => {
  const manager = (await request(as(2).app).get(`${BASE}/me`).expect(200)).body.data;
  assert.equal(manager.isManager, true);
  assert.equal(manager.canEditJsm, true, 'owns the Developer profile');
  const trainer = (await request(as(3).app).get(`${BASE}/me`).expect(200)).body.data;
  assert.equal(trainer.isTrainer, true);
  assert.equal(
    trainer.roles,
    undefined,
    'no Training Hub roles: access is Security Administration',
  );
});

/* ------------------------------ catalog & eligibility ------------------------------ */

test('GET /catalog lists scheduled sessions with the caller’s eligibility', async () => {
  const { body } = await request(as(1).app).get(`${BASE}/catalog`).expect(200);
  assert.deepEqual(
    body.data.map((s) => s.id),
    [100],
  );
  const [s] = body.data;
  assert.equal(s.skillName, 'JavaScript');
  assert.equal(s.trainerName, 'Person 3');
  assert.equal(s.seatsLeft, 2);
  assert.equal(s.hours, 3);
  assert.equal(s.eligibility.ok, true, JSON.stringify(s.eligibility.errors));
  assert.equal(s.eligibility.currentLevel, 1);
  assert.equal(s.eligibility.targetLevel, 3);
});

test('GET /catalog for someone else needs to be their manager or hold REQUESTS:MANAGE', async () => {
  await request(as(3).app).get(`${BASE}/catalog?personId=1`).expect(403);
  await request(as(2).app).get(`${BASE}/catalog?personId=1`).expect(200);
  await request(as(5, ['HUB:VIEW', 'REQUESTS:MANAGE']).app)
    .get(`${BASE}/catalog?personId=1`)
    .expect(200);
});

test('GET /sessions/:id/eligibility applies the rules (trainer self, no position)', async () => {
  const { body } = await request(as(3).app).get(`${BASE}/sessions/100/eligibility`).expect(200);
  const codes = body.data.errors.map((e) => e.code);
  assert.ok(codes.includes('TRAINER_SELF'));
  assert.ok(codes.includes('POSITION_MAPPED'));
  assert.equal(body.data.ok, false);
});

test('Eligibility honours HR rule settings (a disabled rule is skipped)', async () => {
  const data = seed();
  data.rules.push({
    ruleCode: 'TRAINER_SELF',
    enabledFlag: false,
    severity: 'BLOCK',
    sortOrder: 0,
  });
  const { body } = await request(as(3, ['HUB:VIEW'], data).app)
    .get(`${BASE}/sessions/100/eligibility`)
    .expect(200);
  assert.equal(
    body.data.errors.some((e) => e.code === 'TRAINER_SELF'),
    false,
  );
});

test('Session reads validate ids and dates', async () => {
  const { app } = as(1);
  await request(app).get(`${BASE}/sessions/abc`).expect(400);
  await request(app).get(`${BASE}/sessions?from=01-01-2027`).expect(400);
  await request(app).get(`${BASE}/sessions/999`).expect(404);
  const { body } = await request(app).get(`${BASE}/sessions?from=2027-01-15`).expect(200);
  assert.deepEqual(
    body.data.map((s) => s.id),
    [100, 101],
  );
});

/* ------------------------------ create / edit / cancel ------------------------------ */

test('POST /sessions needs SESSIONS:MANAGE and the CSRF token', async () => {
  await request(as(5).app)
    .post(`${BASE}/sessions`)
    .set(CSRF_HEADER, 'token-1')
    .send(sessionBody())
    .expect(403);
  await request(as(5, ['HUB:VIEW', 'SESSIONS:MANAGE']).app)
    .post(`${BASE}/sessions`)
    .send(sessionBody())
    .expect(403);
});

test('POST /sessions publishes, audits and notifies matching employees and the trainer', async () => {
  const { app, data } = as(5, ['HUB:VIEW', 'SESSIONS:MANAGE']);
  const { body } = await request(app)
    .post(`${BASE}/sessions`)
    .set(CSRF_HEADER, 'token-1')
    .send(sessionBody())
    .expect(201);
  assert.equal(body.data.notified, 1);
  const created = data.sessions.find((s) => s.id === body.data.id);
  assert.equal(created.statusCode, 'SCHEDULED');
  assert.equal(created.createdBy, 5);
  assert.deepEqual(
    data.notifications.filter((n) => n.id !== 1).map((n) => n.personId),
    [1, 3],
  );
  assert.equal(data.audit[0].action, 'Published session');
});

test('POST /sessions rejects bad input before touching data', async () => {
  const { app, data } = as(5, ['HUB:VIEW', 'SESSIONS:MANAGE']);
  const send = (body) =>
    request(app).post(`${BASE}/sessions`).set(CSRF_HEADER, 'token-1').send(body);
  for (const body of [
    sessionBody({ endTime: '08:00' }),
    sessionBody({ sessionType: 'EXTERNAL', trainerPersonId: null, provider: 'Acme', costSar: 0 }),
    sessionBody({ bandFrom: 3, bandTo: 1 }),
    sessionBody({ capacity: 0 }),
    sessionBody({ deliveryMode: 'TELEPATHY' }),
    sessionBody({ extra: 'x' }),
  ]) {
    const res = await send(body);
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  const past = await send(sessionBody({ startDate: '2027-01-10', endDate: '2027-01-10' }));
  assert.equal(past.status, 400);
  assert.equal(past.body.error.details.fields.startDate, 'Must be after today');
  assert.equal(data.sessions.length, 2);
});

test('POST /sessions refuses a trainer who is already booked at that time', async () => {
  const { app } = as(5, ['HUB:VIEW', 'SESSIONS:MANAGE']);
  const res = await request(app)
    .post(`${BASE}/sessions`)
    .set(CSRF_HEADER, 'token-1')
    .send(sessionBody({ startDate: '2027-01-20', endDate: '2027-01-20', startTime: '10:00' }));
  assert.equal(res.status, 400);
  assert.match(res.body.error.details.fields.trainerPersonId, /already training/);
});

test('PUT /sessions/:id keeps capacity above confirmed seats and promotes the waitlist', async () => {
  const data = seed();
  data.requests.push(
    { id: 1, personId: 1, sessionId: 100, statusCode: 'APPROVED', createdAt: '2027-01-01' },
    { id: 2, personId: 2, sessionId: 100, statusCode: 'APPROVED', createdAt: '2027-01-01' },
    {
      id: 3,
      personId: 3,
      sessionId: 100,
      statusCode: 'WAITLISTED',
      waitlistedAt: 'a',
      createdAt: '2027-01-01',
    },
  );
  const { app } = as(5, ['HUB:VIEW', 'SESSIONS:MANAGE'], data);
  const put = (body) =>
    request(app).put(`${BASE}/sessions/100`).set(CSRF_HEADER, 'token-1').send(body);

  const tooSmall = await put(
    sessionBody({ capacity: 1, startDate: '2027-01-20', endDate: '2027-01-20' }),
  );
  assert.equal(tooSmall.status, 400);
  assert.match(tooSmall.body.error.details.fields.capacity, /Cannot be below 2/);

  const { body } = await put(
    sessionBody({ capacity: 3, startDate: '2027-01-20', endDate: '2027-01-20' }),
  ).expect(200);
  assert.equal(body.data.capacity, 3);
  assert.equal(data.requests[2].statusCode, 'APPROVED', 'waitlisted request got the new seat');
});

test('POST /sessions/:id/cancel needs a reason and withdraws open requests', async () => {
  const data = seed();
  data.requests.push(
    { id: 1, personId: 1, sessionId: 100, statusCode: 'PENDING', createdAt: '2027-01-01' },
    { id: 2, personId: 2, sessionId: 100, statusCode: 'REJECTED', createdAt: '2027-01-01' },
  );
  data.approvalSteps.push({ id: 1, requestId: 1, stepNo: 1, statusCode: 'PENDING' });
  const { app } = as(5, ['HUB:VIEW', 'SESSIONS:MANAGE'], data);
  const cancel = (comment) =>
    request(app).post(`${BASE}/sessions/100/cancel`).set(CSRF_HEADER, 'token-1').send({ comment });

  assert.equal((await cancel('no')).status, 400);
  const { body } = await cancel('Trainer is unavailable').expect(200);
  assert.deepEqual(body.data, { withdrawn: 1 });
  assert.equal(data.sessions[0].statusCode, 'CANCELLED');
  assert.equal(data.requests[0].statusCode, 'WITHDRAWN');
  assert.equal(data.requests[1].statusCode, 'REJECTED');
  assert.equal(data.approvalSteps[0].statusCode, 'CANCELLED');
  assert.ok(data.notifications.some((n) => n.personId === 1 && /was cancelled/.test(n.message)));
});
