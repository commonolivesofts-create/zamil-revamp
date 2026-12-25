import assert from 'node:assert/strict';
import test from 'node:test';

import request from 'supertest';

import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { loadConfig } from '../src/config/index.js';
import { createMockEmployeeSource } from '../src/modules/training-hub/integrations/fusion/employees.js';
import { configureTrainingHubIntegration } from '../src/modules/training-hub/integrations/fusion/index.js';
import { startTrainingHubJobs } from '../src/modules/training-hub/trainingHub.jobs.js';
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
    startDate: '2027-01-05',
    endDate: '2027-01-05',
    startTime: '09:00',
    endTime: '12:00',
    capacity: 5,
    externalSeats: 0,
    bandFrom: 0,
    bandTo: 4,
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

const req = (id, personId, statusCode, sessionId = 100) => ({
  id,
  requestNo: `TR-${id}`,
  personId,
  sessionId,
  statusCode,
  currentStepNo: null,
  createdAt: 'x',
  updatedAt: 'x',
});

function seed() {
  return {
    employees: [person(1), person(3), person(4), person(5)],
    employeeExt: [],
    positionJobs: [],
    positions: [{ id: 50, name: 'Developer', versionNo: 1, statusCode: 'APPROVED' }],
    positionSkillsApproved: [],
    positionSkills: [],
    skills: [{ id: 7, code: 'JS', name: 'JavaScript', categoryId: 1, activeFlag: true }],
    categories: [{ id: 1, code: 'TECH', name: 'Technical', colorIndex: 1, sortOrder: 0 }],
    employeeSkills: [],
    skillHistory: [],
    sessions: [session(100), session(102, { trainerPersonId: 5, startDate: '2027-02-01' })],
    requests: [req(1, 1, 'APPROVED'), req(2, 4, 'APPROVED'), req(3, 5, 'WAITLISTED')],
    attendance: [],
    exams: [],
    examQuestions: [],
    examResults: [],
    approvalSteps: [],
    rules: [],
    settings: [{ settingKey: 'MIN_QUESTIONS', settingValue: '2' }],
    notifications: [],
    audit: [],
    syncRuns: [],
    holders: [],
  };
}

const as = (personId, permissions = ['HUB:VIEW'], data = seed()) =>
  buildTrainingHubApp({
    data,
    clock,
    permissions,
    user: { userId: `u${personId}`, employeeNumber: String(1000 + personId) },
  });

const send = (app, method, path, body) =>
  request(app)[method](`${BASE}${path}`).set(CSRF_HEADER, 'token-1').send(body);

/* ------------------------------ trainer access & attendance ------------------------------ */

test('trainer endpoints: the session trainer or SESSIONS:MANAGE only', async () => {
  const data = seed();
  const own = (
    await request(as(3, undefined, data).app)
      .get(`${BASE}/trainer/sessions`)
      .expect(200)
  ).body.data;
  assert.deepEqual(
    own.map((s) => [s.id, s.learners]),
    [[100, 2]],
  );
  await request(as(1, undefined, data).app)
    .get(`${BASE}/trainer/sessions/100/roster`)
    .expect(403);
  await request(as(1, ['HUB:VIEW', 'SESSIONS:MANAGE'], data).app)
    .get(`${BASE}/trainer/sessions/100/roster`)
    .expect(200);
  const hr = await request(as(1, ['HUB:VIEW', 'SESSIONS:MANAGE'], data).app).get(
    `${BASE}/trainer/sessions`,
  );
  assert.equal(hr.body.data.length, 2);
  await request(as(3, undefined, data).app)
    .get(`${BASE}/trainer/sessions/999/roster`)
    .expect(404);
});

test('writes need the CSRF token and refuse unknown keys', async () => {
  const { app } = as(3);
  await request(app)
    .put(`${BASE}/trainer/sessions/100/attendance`)
    .send({ marks: { 1: 'PRESENT' } })
    .expect(403);
  await send(app, 'put', '/trainer/sessions/100/attendance', {
    marks: { 1: 'PRESENT' },
    extra: 1,
  }).expect(400);
  await send(app, 'put', '/trainer/sessions/100/attendance', { marks: { 1: 'MAYBE' } }).expect(400);
});

test('attendance: roster only, lock needs every mark, then closes the waitlist', async () => {
  const { app, data } = as(3);
  await send(app, 'put', '/trainer/sessions/100/attendance', { marks: { 5: 'PRESENT' } }).expect(
    400,
  );
  const roster = await send(app, 'put', '/trainer/sessions/100/attendance', {
    marks: { 1: 'PRESENT' },
  }).expect(200);
  assert.equal(roster.body.data.rows.find((r) => r.personId === 1).mark, 'PRESENT');
  assert.equal(roster.body.data.canMark, true);
  await send(app, 'post', '/trainer/sessions/100/lock').expect(409);
  await send(app, 'put', '/trainer/sessions/100/attendance', { marks: { 4: 'ABSENT' } }).expect(
    200,
  );
  const lock = await send(app, 'post', '/trainer/sessions/100/lock').expect(200);
  assert.deepEqual(lock.body.data, { attended: 1, total: 2 });
  // No exam: the attendee completes; the absentee is a no-show; the waitlist is closed.
  assert.equal(data.requests.find((r) => r.id === 1).statusCode, 'COMPLETED');
  assert.equal(data.requests.find((r) => r.id === 2).statusCode, 'NO_SHOW');
  assert.equal(data.requests.find((r) => r.id === 3).statusCode, 'WITHDRAWN');
  await send(app, 'put', '/trainer/sessions/100/attendance', { marks: { 1: 'LATE' } }).expect(409);
  await send(app, 'post', '/trainer/sessions/100/lock').expect(409);
});

test('attendance cannot be marked before the session starts', async () => {
  const data = seed();
  data.requests.push(req(9, 1, 'APPROVED', 102));
  const { app } = as(5, undefined, data);
  await send(app, 'put', '/trainer/sessions/102/attendance', { marks: { 1: 'PRESENT' } }).expect(
    409,
  );
});

/* ------------------------------ exams ------------------------------ */

const question = (text, correctIndex = 0) => ({
  text,
  choices: ['Yes', 'No', 'Maybe'],
  correctIndex,
});

test('exam lifecycle: build, publish, submit, practical, release — answers never leak', async () => {
  const data = seed();
  const trainer = as(3, undefined, data).app;
  const learner = as(1, undefined, data).app;

  assert.equal((await request(trainer).get(`${BASE}/trainer/sessions/100/exam`)).body.data, null);
  const created = await send(trainer, 'post', '/trainer/sessions/100/exam').expect(201);
  assert.equal(created.body.data.status, 'DRAFT');
  await send(trainer, 'post', '/trainer/sessions/100/exam').expect(409);
  await send(trainer, 'post', '/trainer/sessions/100/exam/questions', {
    text: 'Is JS typed?',
    choices: ['a', 'A'],
    correctIndex: 0,
  }).expect(400);
  await send(trainer, 'post', '/trainer/sessions/100/exam/questions', {
    text: 'Is JS typed?',
    choices: ['a', 'b'],
    correctIndex: 2,
  }).expect(400);
  await send(trainer, 'post', '/trainer/sessions/100/exam/questions', question('Question one', 1));
  await send(trainer, 'post', '/trainer/sessions/100/exam/publish', { publish: true }).expect(409);
  const two = await send(
    trainer,
    'post',
    '/trainer/sessions/100/exam/questions',
    question('Question two', 0),
  ).expect(201);
  assert.equal(two.body.data.questions[0].correctIndex, 1, 'trainer sees answers');
  const qid = two.body.data.questions[1].id;
  await send(
    trainer,
    'put',
    `/trainer/sessions/100/exam/questions/${qid}`,
    question('Question 2b', 2),
  );
  await send(trainer, 'put', '/trainer/sessions/100/exam', {
    passTheory: 50,
    passPractical: 5,
    hasPractical: true,
  }).expect(200);
  await send(trainer, 'post', '/trainer/sessions/100/exam/publish', { publish: true }).expect(200);
  await send(trainer, 'post', '/trainer/sessions/100/exam/questions', question('Late add')).expect(
    409,
  );

  // A learner cannot reach the trainer's exam view (it carries the answers).
  await request(learner).get(`${BASE}/trainer/sessions/100/exam`).expect(403);

  await send(trainer, 'put', '/trainer/sessions/100/attendance', {
    marks: { 1: 'PRESENT', 4: 'PRESENT' },
  });
  await send(trainer, 'post', '/trainer/sessions/100/lock').expect(200);
  assert.equal(data.requests.find((r) => r.id === 1).statusCode, 'ATTENDED');

  const mine = (await request(learner).get(`${BASE}/assessments`).expect(200)).body.data;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].state, 'open');
  assert.equal(mine[0].questions.length, 2);
  for (const q of mine[0].questions) assert.equal(Object.hasOwn(q, 'correctIndex'), false);

  await send(learner, 'post', '/assessments/100/submit', { answers: [1] }).expect(400);
  const submitted = await send(learner, 'post', '/assessments/100/submit', {
    answers: [1, 0],
  }).expect(200);
  assert.deepEqual(submitted.body.data, { theory: 50 });
  await send(learner, 'post', '/assessments/100/submit', { answers: [1, 2] }).expect(409);
  await send(as(5, undefined, data).app, 'post', '/assessments/100/submit', {
    answers: [1, 2],
  }).expect(403);
  const marking = (await request(learner).get(`${BASE}/assessments`)).body.data[0];
  assert.equal(marking.state, 'marking');
  assert.equal(marking.questions.length, 0);
  assert.equal(marking.passed, null);

  await send(trainer, 'post', '/trainer/sessions/100/exam/publish', { publish: false }).expect(409);
  await send(trainer, 'put', '/trainer/sessions/100/practical', { marks: { 5: 6 } }).expect(400);
  await send(trainer, 'post', '/trainer/sessions/100/release').expect(400); // practical missing
  await send(trainer, 'put', '/trainer/sessions/100/practical', { marks: { 1: 6, 4: 9 } }).expect(
    200,
  );
  const confirm = await send(trainer, 'post', '/trainer/sessions/100/release').expect(409);
  assert.equal(confirm.body.error.details.confirm, true);
  const released = await send(trainer, 'post', '/trainer/sessions/100/release', {
    force: true,
  }).expect(200);
  assert.deepEqual(released.body.data, { passed: 1, total: 2 });
  assert.equal(data.requests.find((r) => r.id === 1).statusCode, 'COMPLETED');
  assert.equal(data.requests.find((r) => r.id === 2).statusCode, 'NOT_PASSED');
  assert.equal(data.employeeSkills.find((s) => s.personId === 1).skillLevel, 1);
  const done = (await request(learner).get(`${BASE}/assessments`)).body.data[0];
  assert.equal(done.state, 'released');
  assert.equal(done.passed, true);
  assert.equal(done.practical, 6);
  await send(trainer, 'post', '/trainer/sessions/100/release', { force: true }).expect(409);
});

/* ------------------------------ library ------------------------------ */

test('library CRUD needs SETUP:MANAGE; codes are unique; used skills cannot be deleted', async () => {
  const data = seed();
  const viewer = as(1, ['HUB:VIEW', 'SETUP:VIEW'], data).app;
  const admin = as(1, ['HUB:VIEW', 'SETUP:MANAGE'], data).app;
  assert.equal(
    (await request(viewer).get(`${BASE}/library`).expect(200)).body.data.skills.length,
    1,
  );
  await send(viewer, 'post', '/library/categories', { code: 'SOFT', name: 'Soft' }).expect(403);
  await send(admin, 'post', '/library/categories', { code: 'soft', name: 'Soft' }).expect(400);
  const cat = await send(admin, 'post', '/library/categories', {
    code: 'SOFT',
    name: 'Soft',
  }).expect(201);
  const soft = cat.body.data.categories.find((c) => c.code === 'SOFT');
  const skill = { code: 'TALK', name: 'Talking', categoryId: soft.id };
  await send(admin, 'post', '/library/skills', { ...skill, categoryId: 999 }).expect(400);
  const added = await send(admin, 'post', '/library/skills', skill).expect(201);
  const talk = added.body.data.skills.find((s) => s.code === 'TALK');
  await send(admin, 'delete', `/library/categories/${soft.id}`).expect(409);
  await send(admin, 'put', `/library/skills/${talk.id}`, { ...skill, active: false }).expect(200);
  assert.ok(data.audit.some((a) => a.action === 'Retired skill'));
  await send(admin, 'delete', '/library/skills/7').expect(409); // used by sessions
  await send(admin, 'delete', `/library/skills/${talk.id}`).expect(200);
  await send(admin, 'delete', `/library/categories/${soft.id}`).expect(200);
  await send(viewer, 'delete', '/library/skills/7').expect(403);
});

/* ------------------------------ setup ------------------------------ */

test('setup: SETUP:VIEW reads, SETUP:MANAGE writes', async () => {
  const data = seed();
  const none = as(1, ['HUB:VIEW'], data).app;
  const viewer = as(1, ['HUB:VIEW', 'SETUP:VIEW'], data).app;
  const admin = as(1, ['HUB:VIEW', 'SETUP:MANAGE'], data).app;
  await request(none).get(`${BASE}/setup/rules`).expect(403);
  await request(none).get(`${BASE}/setup/settings`).expect(403);
  const rules = (await request(viewer).get(`${BASE}/setup/rules`).expect(200)).body.data;
  assert.ok(rules.some((r) => r.code === 'CUTOFF_DAYS'));
  const st = (await request(admin).get(`${BASE}/setup/settings`).expect(200)).body.data;
  assert.equal(st.values.MIN_QUESTIONS, '2');
  assert.ok(st.definitions.MIN_QUESTIONS);

  const rule = { enabled: false, severity: 'WARN', paramValue: 3 };
  await send(viewer, 'put', '/setup/rules/CUTOFF_DAYS', rule).expect(403);
  await send(admin, 'put', '/setup/rules/NOPE', rule).expect(404);
  const saved = await send(admin, 'put', '/setup/rules/CUTOFF_DAYS', rule).expect(200);
  assert.equal(saved.body.data.find((r) => r.code === 'CUTOFF_DAYS').enabled, false);

  await send(viewer, 'put', '/setup/settings', { values: { MIN_QUESTIONS: '4' } }).expect(403);
  const bad = await send(admin, 'put', '/setup/settings', {
    values: { MIN_QUESTIONS: '0', PASS_THEORY_DEFAULT: 'x' },
  }).expect(400);
  assert.deepEqual(Object.keys(bad.body.error.details.fields).sort(), [
    'MIN_QUESTIONS',
    'PASS_THEORY_DEFAULT',
  ]);
  const ok = await send(admin, 'put', '/setup/settings', {
    values: { MIN_QUESTIONS: '4', UNKNOWN: 'x' },
  }).expect(200);
  assert.equal(ok.body.data.values.MIN_QUESTIONS, '4');

  // The screen sends every setting: an empty list of mandatory skills must not stop the others.
  const blank = await send(admin, 'put', '/setup/settings', {
    values: { MIN_QUESTIONS: '5', JSM_MANDATORY_SKILLS: '' },
  }).expect(200);
  assert.equal(blank.body.data.values.MIN_QUESTIONS, '5');
  assert.equal(blank.body.data.values.JSM_MANDATORY_SKILLS, '');
  // A setting that needs a number still refuses a blank.
  await send(admin, 'put', '/setup/settings', { values: { MIN_QUESTIONS: '' } }).expect(400);

  await request(viewer).get(`${BASE}/setup/employees`).expect(403);
  const dirView = as(1, ['HUB:VIEW', 'DIRECTORY:VIEW'], data).app;
  const emps = (await request(dirView).get(`${BASE}/setup/employees?q=person 4`).expect(200)).body
    .data;
  assert.deepEqual(
    emps.map((e) => e.personId),
    [4],
  );
  await send(dirView, 'put', '/setup/employees/4/position', { positionId: 50 }).expect(403);
  await send(admin, 'put', '/setup/employees/4/position', { positionId: 999 }).expect(404);
  await send(admin, 'put', '/setup/employees/4/position', { positionId: 50 }).expect(200);
  assert.equal(data.employeeExt[0].positionId, 50);
  await send(admin, 'put', '/setup/employees/4/position', { positionId: null }).expect(200);
  assert.equal(data.employeeExt.length, 0);
});

/* ------------------------------ audit & integration ------------------------------ */

test('audit needs AUDIT:VIEW (SETUP:MANAGE is not enough)', async () => {
  const data = seed();
  data.audit.push({
    id: 1,
    loggedAt: 'a',
    personId: null,
    action: 'Did it',
    entityType: 'X',
    entityRef: 'r',
  });
  await request(as(1, ['HUB:VIEW', 'SETUP:MANAGE'], data).app)
    .get(`${BASE}/audit`)
    .expect(403);
  const rows = (
    await request(as(1, ['HUB:VIEW', 'AUDIT:VIEW'], data).app).get(`${BASE}/audit?q=did`)
  ).body.data;
  assert.deepEqual(rows, [
    { id: 1, at: 'a', byName: 'System', action: 'Did it', entity: 'X', ref: 'r' },
  ]);
});

test('integration: VIEW or RUN reads status; RUN syncs; the drop guard blocks a bad extract', async () => {
  const data = seed();
  const viewer = as(1, ['HUB:VIEW', 'INTEGRATION:VIEW'], data);
  const runner = as(1, ['HUB:VIEW', 'INTEGRATION:RUN'], data);
  const people = [1, 3, 4, 5, 6].map((id) => ({
    ...person(id, { active: true, fullName: `Fusion ${id}` }),
    active: true,
  }));
  for (const { store } of [viewer, runner]) {
    configureTrainingHubIntegration(store, {
      fusion: { mode: 'mock', syncHour: 2, maxDrop: 0.2, baseUrl: null },
      source: createMockEmployeeSource(people),
    });
  }
  await request(as(1, ['HUB:VIEW'], data).app)
    .get(`${BASE}/integration/status`)
    .expect(403);
  const status = (await request(viewer.app).get(`${BASE}/integration/status`).expect(200)).body
    .data;
  assert.equal(status.fusionMode, 'mock');
  assert.deepEqual(status.employees, { total: 4, active: 4 });
  assert.equal(JSON.stringify(status).includes('password'), false);
  await send(viewer.app, 'post', '/integration/sync').expect(403);
  const run = (await send(runner.app, 'post', '/integration/sync').expect(200)).body.data;
  assert.equal(run.statusCode, 'SUCCESS');
  assert.equal(run.inserted, 1);
  assert.equal(run.updated, 4);
  assert.equal(data.employees.find((e) => e.personId === 4).fullName, 'Fusion 4');

  configureTrainingHubIntegration(runner.store, {
    fusion: { mode: 'mock', maxDrop: 0.2 },
    source: createMockEmployeeSource(people.slice(0, 2)),
  });
  const blocked = (await send(runner.app, 'post', '/integration/sync').expect(200)).body.data;
  assert.equal(blocked.statusCode, 'BLOCKED');
  const forced = (await send(runner.app, 'post', '/integration/sync', { force: true })).body.data;
  assert.equal(forced.statusCode, 'SUCCESS');
  assert.equal(forced.deactivated, 3);
});

test('integration sync is rate limited', async () => {
  const { app } = as(1, ['HUB:VIEW', 'INTEGRATION:RUN']);
  for (let i = 0; i < 5; i++) await send(app, 'post', '/integration/sync');
  await send(app, 'post', '/integration/sync').expect(429);
});

/* ------------------------------ jobs ------------------------------ */

test('jobs: nightly sync once per Riyadh day at the sync hour; reminders 08–17 when hour % 3 = 2', async () => {
  let now = new Date('2027-01-09T23:00:00.000Z'); // 02:00 Riyadh
  const fetched = [];
  const reminded = [];
  let intervalMs;
  let unrefCalled = false;
  let cleared = false;
  const timers = {
    setInterval: (_fn, ms) => {
      intervalMs = ms;
      return { unref: () => (unrefCalled = true) };
    },
    clearInterval: () => (cleared = true),
  };
  const stop = startTrainingHubJobs({
    // No employees yet, so the empty mock extract is a successful (not refused) sync.
    store: memoryStore({ ...seed(), employees: [], syncRuns: [] }),
    config: { fusion: { syncHour: 2, maxDrop: 0.2 } },
    source: {
      fetchEmployees: async (asOf) => {
        fetched.push(asOf);
        return { rows: [], report: 'mock', skipped: 0 };
      },
    },
    sendReminders: async (ctx) => {
      reminded.push(ctx.actor);
      return 0;
    },
    clock: () => now,
    timers,
  });
  assert.equal(intervalMs, 5 * 60_000);
  assert.equal(unrefCalled, true);
  await stop.tick();
  await stop.tick();
  assert.deepEqual(fetched, ['2027-01-10']);
  now = new Date('2027-01-10T08:00:00.000Z'); // 11:00 Riyadh: 11 % 3 = 2
  await stop.tick();
  await stop.tick();
  assert.deepEqual(reminded, [null]);
  now = new Date('2027-01-10T09:00:00.000Z'); // 12:00 Riyadh
  await stop.tick();
  now = new Date('2027-01-10T17:00:00.000Z'); // 20:00 Riyadh, outside office hours
  await stop.tick();
  assert.equal(reminded.length, 1);
  now = new Date('2027-01-10T23:00:00.000Z'); // next Riyadh day, 02:00
  await stop.tick();
  assert.deepEqual(fetched, ['2027-01-10', '2027-01-11']);
  await stop();
  assert.equal(cleared, true);
});

test('jobs: a failed nightly sync is retried within the hour; stop waits for a running job', async () => {
  const now = new Date('2027-01-09T23:00:00.000Z'); // 02:00 Riyadh
  let calls = 0;
  let release;
  const stop = startTrainingHubJobs({
    store: memoryStore({ ...seed(), employees: [], syncRuns: [] }),
    config: { fusion: { syncHour: 2, maxDrop: 0.2 } },
    source: {
      fetchEmployees: async () => {
        calls += 1;
        if (calls === 1) throw new Error('Fusion down');
        await new Promise((resolve) => (release = resolve));
        return { rows: [], report: 'mock', skipped: 0 };
      },
    },
    clock: () => now,
    timers: { setInterval: () => ({}), clearInterval: () => {} },
  });
  await stop.tick(); // fails
  const running = stop.tick(); // retried, still running
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 2, 'retried after the failure');
  let stopped = false;
  const stopping = stop().then(() => (stopped = true));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(stopped, false, 'stop waits for the running sync');
  release();
  await running;
  await stopping;
  assert.equal(stopped, true);
});

/* ------------------------------ config ------------------------------ */

test('config: Fusion credentials are required only by the mode that needs them', () => {
  const base = {
    NODE_ENV: 'test',
    AUTH_MFA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  };
  const defaults = loadConfig(base).trainingHub;
  assert.equal(defaults.jobsEnabled, false);
  assert.equal(defaults.fusion.mode, 'mock');
  assert.equal(defaults.fusion.syncHour, 2);
  assert.throws(
    () => loadConfig({ ...base, TRAINING_HUB_FUSION_MODE: 'live' }),
    /TRAINING_HUB_FUSION_BASE_URL/,
  );
  const live = loadConfig({
    ...base,
    TRAINING_HUB_FUSION_MODE: 'live',
    TRAINING_HUB_FUSION_BASE_URL: 'https://fusion.example.com/',
    TRAINING_HUB_FUSION_USER: 'svc',
    TRAINING_HUB_FUSION_PASSWORD: 'synthetic-secret',
  }).trainingHub.fusion;
  assert.equal(live.baseUrl, 'https://fusion.example.com');
  assert.throws(
    () => loadConfig({ ...base, TRAINING_HUB_FUSION_MODE: 'sql' }),
    /TRAINING_HUB_EMPLOYEE_SQL/,
  );
  assert.throws(
    () =>
      loadConfig({
        ...base,
        TRAINING_HUB_FUSION_MODE: 'sql',
        TRAINING_HUB_EMPLOYEE_SQL: 'DELETE FROM x',
      }),
    /must be a SELECT/,
  );
  assert.equal(
    loadConfig({
      ...base,
      TRAINING_HUB_FUSION_MODE: 'sql',
      TRAINING_HUB_EMPLOYEE_SQL: 'SELECT 1 FROM dual',
    }).trainingHub.fusion.employeeSql,
    'SELECT 1 FROM dual',
  );
  assert.throws(() => loadConfig({ ...base, TRAINING_HUB_FUSION_SYNC_HOUR: '24' }), /SYNC_HOUR/);
});
