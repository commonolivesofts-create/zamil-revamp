import assert from 'node:assert/strict';
import test from 'node:test';

import request from 'supertest';

import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { csvCell } from '../src/modules/training-hub/domain/insight.js';
import { buildTrainingHubApp, person } from './helpers/trainingHubFakes.js';

const clock = () => new Date('2027-01-10T08:00:00.000Z');
const BASE = '/api/v1/training-hub';

const skill = (id, extra = {}) => ({
  id,
  code: `S${id}`,
  name: `Skill ${id}`,
  categoryId: 1,
  activeFlag: true,
  ...extra,
});
const draftRow = (positionId, skillId, extra = {}) => ({
  id: positionId * 100 + skillId,
  positionId,
  skillId,
  requirementCode: 'R',
  targetLevel: 2,
  criticalFlag: false,
  ...extra,
});

// 1 reports to 2, 2 reports to 4 (so 4 manages 1 at the second level). 6 is unrelated.
function seed() {
  return {
    employees: [
      person(1, { supervisorPersonId: 2, jobName: 'Developer' }),
      person(2, { supervisorPersonId: 4, jobName: 'Lead' }),
      person(4, { jobName: 'Director' }),
      person(5, { jobName: 'HR' }),
      person(6, { jobName: 'Unmapped job' }),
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
      { id: 60, name: 'Tester', versionNo: 0, statusCode: 'DRAFT', ownerPersonId: null },
    ],
    positionSkillsApproved: [
      { ...draftRow(50, 7, { targetLevel: 3, criticalFlag: true }), versionNo: 1 },
    ],
    positionSkills: [draftRow(50, 7, { targetLevel: 3, criticalFlag: true })],
    skills: [skill(7), skill(8), skill(9), skill(10, { activeFlag: false })],
    categories: [],
    employeeSkills: [
      { id: 1, personId: 1, skillId: 7, skillLevel: 1, assessedAt: '2026-01-01', sourceCode: 'X' },
    ],
    skillHistory: [],
    sessions: [],
    requests: [],
    exams: [],
    examResults: [],
    approvalSteps: [],
    delegations: [],
    rules: [],
    settings: [{ settingKey: 'JSM_MIN_REQUIRED', settingValue: '1' }],
    notifications: [],
    audit: [],
    holders: [{ personId: 5, permission: 'TRAINING_HUB.POSITIONS:APPROVE' }],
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

/* ------------------------------ skills ------------------------------ */

test('GET /skills/me shows the profile, current levels and readiness', async () => {
  const { body } = await request(as(1).app).get(`${BASE}/skills/me`).expect(200);
  assert.equal(body.data.person.positionName, 'Developer');
  assert.equal(body.data.managerName, 'Person 2');
  assert.equal(body.data.readiness, 33);
  assert.deepEqual(body.data.rows[0], {
    skillId: 7,
    requirement: 'R',
    targetLevel: 3,
    critical: true,
    currentLevel: 1,
    assessedAt: '2026-01-01',
    source: 'X',
  });
});

test('GET /skills/person/:id: self, managers two levels up and SKILLS:VIEW only', async () => {
  await request(as(2).app).get(`${BASE}/skills/person/1`).expect(200);
  await request(as(4).app).get(`${BASE}/skills/person/1`).expect(200);
  await request(as(6).app).get(`${BASE}/skills/person/1`).expect(403);
  await request(as(6, ['HUB:VIEW', 'SKILLS:VIEW']).app)
    .get(`${BASE}/skills/person/1`)
    .expect(200);
  await request(as(1).app).get(`${BASE}/skills/person/999`).expect(404);
  await request(as(1).app).get(`${BASE}/skills/person/x`).expect(400);
});

test('POST /skills/assess writes levels, history, audit and a notification', async () => {
  const { app, data } = as(2);
  const { body } = await send(app, 'post', '/skills/assess', {
    personId: 1,
    levels: { 7: 3, 8: 2, 999: 4 },
    note: 'Review',
  }).expect(200);
  assert.equal(body.data.changed, 2, 'unknown skill skipped');
  assert.equal(data.skillHistory.length, 2);
  assert.deepEqual(
    data.skillHistory.map((h) => [h.skillId, h.fromLevel, h.toLevel, h.sourceCode, h.changedBy]),
    [
      [7, 1, 3, 'ASSESSMENT', 2],
      [8, 0, 2, 'ASSESSMENT', 2],
    ],
  );
  assert.equal(data.notifications[0].personId, 1);
  assert.equal(data.audit.length, 1);

  const again = await send(app, 'post', '/skills/assess', { personId: 1, levels: { 7: 3 } });
  assert.equal(again.body.data.changed, 0, 'unchanged level writes nothing');

  const mine = await request(as(1, ['HUB:VIEW'], data).app).get(`${BASE}/skills/me`);
  assert.equal(mine.body.data.history.length, 2);
  assert.equal(mine.body.data.history[0].byName, 'Person 2');
});

test('POST /skills/assess refuses self, strangers, bad input and a missing CSRF token', async () => {
  await send(as(1).app, 'post', '/skills/assess', { personId: 1, levels: { 7: 4 } }).expect(403);
  await send(as(6).app, 'post', '/skills/assess', { personId: 1, levels: { 7: 4 } }).expect(403);
  await send(as(6, ['HUB:VIEW', 'SKILLS:VIEW']).app, 'post', '/skills/assess', {
    personId: 1,
    levels: { 7: 4 },
  }).expect(403);
  await send(as(6, ['HUB:VIEW', 'SKILLS:UPDATE']).app, 'post', '/skills/assess', {
    personId: 1,
    levels: { 7: 4 },
  }).expect(200);
  const { app } = as(2);
  await send(app, 'post', '/skills/assess', { personId: 1, levels: { 7: 5 } }).expect(400);
  await send(app, 'post', '/skills/assess', { personId: 1, levels: {}, x: 1 }).expect(400);
  await send(app, 'post', '/skills/assess', {
    personId: 1,
    levels: {},
    note: 'n'.repeat(501),
  }).expect(400);
  await request(app)
    .post(`${BASE}/skills/assess`)
    .send({ personId: 1, levels: { 7: 2 } })
    .expect(403);
});

/* ------------------------------ team & gaps ------------------------------ */

test('GET /team lists two levels; SKILLS:VIEW without a team sees everyone mapped', async () => {
  const four = await request(as(4).app).get(`${BASE}/team`).expect(200);
  assert.deepEqual(four.body.data.map((p) => p.personId).sort(), [1, 2]);
  const one = four.body.data.find((p) => p.personId === 1);
  assert.equal(one.readiness, 33);
  assert.deepEqual(one.gaps, [
    { skillId: 7, current: 1, target: 3, critical: true, requirement: 'R' },
  ]);
  const none = await request(as(6).app).get(`${BASE}/team`).expect(200);
  assert.deepEqual(none.body.data, []);
  const hr = await request(as(6, ['HUB:VIEW', 'SKILLS:VIEW']).app).get(`${BASE}/team`);
  assert.deepEqual(
    hr.body.data.map((p) => p.personId),
    [1],
  );
});

test('GET /gaps: team managers, owners and SKILLS:VIEW; others refused', async () => {
  await request(as(6).app).get(`${BASE}/gaps`).expect(403);
  const owner = await request(as(2).app).get(`${BASE}/gaps?positionId=50`).expect(200);
  assert.deepEqual(
    owner.body.data.map((p) => p.personId),
    [1],
  );
  const empty = await request(as(6, ['HUB:VIEW', 'SKILLS:VIEW']).app)
    .get(`${BASE}/gaps?positionId=60`)
    .expect(200);
  assert.deepEqual(empty.body.data, []);
  await request(as(2).app).get(`${BASE}/gaps?positionId=abc`).expect(400);
  await request(as(2).app).get(`${BASE}/gaps?other=1`).expect(400);
});

/* ------------------------------ Job Skills Matrix ------------------------------ */

test('GET /positions and /positions/:id return counts, headcount and validation', async () => {
  const list = await request(as(1).app).get(`${BASE}/positions`).expect(200);
  const dev = list.body.data.find((p) => p.id === 50);
  assert.equal(dev.headcount, 1);
  assert.deepEqual(dev.counts, { R: 1, O: 0, U: 0, critical: 1 });
  assert.equal(dev.draftChanged, false);
  assert.deepEqual(dev.jobNames, ['Developer']);
  const tester = await request(as(1).app).get(`${BASE}/positions/60`).expect(200);
  assert.deepEqual(tester.body.data.validation, ['At least 1 required skills are needed (now 0).']);
  await request(as(1).app).get(`${BASE}/positions/999`).expect(404);
});

test('POST/PUT/DELETE /positions need POSITIONS:MANAGE (owners edit their own, not ownership)', async () => {
  const body = { name: 'Analyst', jobNames: ['Unmapped job'], ownerPersonId: 6 };
  await send(as(2).app, 'post', '/positions', body).expect(403);
  const hr = as(5, ['HUB:VIEW', 'POSITIONS:MANAGE']);
  const created = await send(hr.app, 'post', '/positions', body).expect(201);
  assert.equal(created.body.data.status, 'DRAFT');
  assert.deepEqual(created.body.data.jobNames, ['Unmapped job']);
  await send(hr.app, 'post', '/positions', { name: 'Clash', jobNames: ['Developer'] }).expect(400);
  await send(hr.app, 'post', '/positions', { name: 'A' }).expect(400);
  await send(hr.app, 'post', '/positions', { name: 'Okay', jobNames: Array(21).fill('j') }).expect(
    400,
  );

  const owner = as(2);
  const upd = await send(owner.app, 'put', '/positions/50', {
    name: 'Developer II',
    ownerPersonId: 6,
    requestLimit: 3,
  }).expect(200);
  assert.equal(upd.body.data.name, 'Developer II');
  assert.equal(upd.body.data.ownerPersonId, 2, 'owners cannot hand the profile over');
  assert.equal(upd.body.data.requestLimit, null);
  await send(as(6).app, 'put', '/positions/50', { name: 'Nope' }).expect(403);

  await send(owner.app, 'delete', '/positions/60').expect(403);
  await send(hr.app, 'delete', '/positions/50').expect(409);
  await send(hr.app, 'delete', '/positions/60').expect(200);
  assert.equal(
    hr.data.positions.some((p) => p.id === 60),
    false,
  );
});

test('Profile edits: add, update, replace, remove and copy put the profile back to DRAFT', async () => {
  const { app, data } = as(2);
  const added = await send(app, 'post', '/positions/50/skills', {
    skillId: 8,
    requirement: 'O',
    targetLevel: 2,
    critical: true,
  }).expect(201);
  assert.equal(added.body.data.status, 'DRAFT');
  assert.equal(added.body.data.draftChanged, true);
  const s8 = added.body.data.skills.find((s) => s.skillId === 8);
  assert.equal(s8.critical, false, 'only required skills can be critical');
  await send(app, 'post', '/positions/50/skills', {
    skillId: 8,
    requirement: 'R',
    targetLevel: 2,
  }).expect(409);
  await send(app, 'post', '/positions/50/skills', {
    skillId: 10,
    requirement: 'R',
    targetLevel: 2,
  }).expect(400);
  await send(app, 'post', '/positions/50/skills', {
    skillId: 8,
    requirement: 'X',
    targetLevel: 2,
  }).expect(400);

  const upd = await send(app, 'put', '/positions/50/skills/8', {
    requirement: 'R',
    targetLevel: 4,
    critical: true,
  }).expect(200);
  assert.deepEqual(
    upd.body.data.skills.find((s) => s.skillId === 8),
    { skillId: 8, requirement: 'R', targetLevel: 4, critical: true },
  );
  await send(app, 'put', '/positions/50/skills/9', { requirement: 'R', targetLevel: 1 }).expect(
    404,
  );

  const rep = await send(app, 'post', '/positions/50/skills/replace', {
    fromSkillId: 8,
    toSkillId: 9,
  }).expect(200);
  assert.ok(rep.body.data.skills.some((s) => s.skillId === 9 && s.targetLevel === 4));
  await send(app, 'post', '/positions/50/skills/replace', { fromSkillId: 9, toSkillId: 9 }).expect(
    400,
  );

  await send(app, 'delete', '/positions/50/skills/9').expect(200);
  await send(app, 'delete', '/positions/50/skills/9').expect(404);

  await send(as(6).app, 'post', '/positions/50/skills', {
    skillId: 8,
    requirement: 'R',
    targetLevel: 2,
  }).expect(403);

  const hr = as(5, ['HUB:VIEW', 'POSITIONS:MANAGE'], data);
  const copied = await send(hr.app, 'post', '/positions/60/copy', {
    fromPositionId: 50,
    mode: 'merge',
  }).expect(200);
  assert.deepEqual(
    copied.body.data.skills.map((s) => s.skillId),
    [7],
  );
  await send(hr.app, 'post', '/positions/60/copy', { fromPositionId: 60, mode: 'merge' }).expect(
    400,
  );
  await send(hr.app, 'post', '/positions/60/copy', { fromPositionId: 50, mode: 'x' }).expect(400);
});

test('JSM submit → HR returns → resubmit → HR approves a new version', async () => {
  const { app, data } = as(2);
  await send(app, 'post', '/positions/50/submit').expect(409, /No changes/);
  await send(app, 'post', '/positions/50/skills', {
    skillId: 8,
    requirement: 'R',
    targetLevel: 2,
  }).expect(201);
  const sub = await send(app, 'post', '/positions/50/submit').expect(200);
  assert.equal(sub.body.data.status, 'PENDING');
  assert.ok(data.notifications.some((n) => n.personId === 5 && n.linkPath === '/jsm?position=50'));
  await send(app, 'post', '/positions/50/submit').expect(409);

  await send(app, 'post', '/positions/50/decision', { action: 'approve' }).expect(403);
  const hr = as(5, ['HUB:VIEW', 'POSITIONS:APPROVE'], data);
  await send(hr.app, 'post', '/positions/50/decision', { action: 'return', comment: 'no' }).expect(
    400,
  );
  const ret = await send(hr.app, 'post', '/positions/50/decision', {
    action: 'return',
    comment: 'Raise the JS level',
  }).expect(200);
  assert.equal(ret.body.data.status, 'RETURNED');
  assert.equal(ret.body.data.returnComment, 'Raise the JS level');
  await send(hr.app, 'post', '/positions/50/decision', { action: 'approve' }).expect(409);

  await send(app, 'post', '/positions/50/submit').expect(200);
  const ok = await send(hr.app, 'post', '/positions/50/decision', {
    action: 'approve',
    comment: '',
  }).expect(200);
  assert.equal(ok.body.data.status, 'APPROVED');
  assert.equal(ok.body.data.versionNo, 2);
  assert.equal(ok.body.data.approvedByName, 'Person 5');
  assert.deepEqual(ok.body.data.approvedSkills.map((s) => s.skillId).sort(), [7, 8]);
  assert.equal(ok.body.data.draftChanged, false);
});

test('Submit is blocked by validation and approves at once for POSITIONS:APPROVE', async () => {
  const hr = as(5, ['HUB:VIEW', 'POSITIONS:MANAGE', 'POSITIONS:APPROVE']);
  const bad = await send(hr.app, 'post', '/positions/60/submit').expect(400);
  assert.ok(bad.body.error.details.fields.errors.length);
  await send(hr.app, 'post', '/positions/60/skills', {
    skillId: 8,
    requirement: 'R',
    targetLevel: 1,
  }).expect(201);
  const ok = await send(hr.app, 'post', '/positions/60/submit').expect(200);
  assert.equal(ok.body.data.status, 'APPROVED');
  assert.equal(ok.body.data.versionNo, 1);
});

test('GET /matrix returns the draft grid', async () => {
  const { body } = await request(as(1).app).get(`${BASE}/matrix`).expect(200);
  assert.deepEqual(body.data.cells['50']['7'], {
    skillId: 7,
    requirement: 'R',
    targetLevel: 3,
    critical: true,
  });
  assert.deepEqual(
    body.data.positions.map((p) => p.name),
    ['Developer', 'Tester'],
  );
});

/* ------------------------------ jobs ------------------------------ */

test('Job mapping needs SETUP; import creates and links with bounded input', async () => {
  await request(as(1).app).get(`${BASE}/jobs`).expect(403);
  const view = await request(as(5, ['HUB:VIEW', 'SETUP:VIEW']).app)
    .get(`${BASE}/jobs`)
    .expect(200);
  assert.equal(view.body.data.find((j) => j.jobName === 'Developer').positionName, 'Developer');
  await send(as(5, ['HUB:VIEW', 'SETUP:VIEW']).app, 'put', '/jobs', {
    jobName: 'Lead',
    positionId: 60,
  }).expect(403);

  const hr = as(5, ['HUB:VIEW', 'SETUP:MANAGE']);
  const mapped = await send(hr.app, 'put', '/jobs', { jobName: 'Lead', positionId: 60 }).expect(
    200,
  );
  assert.equal(mapped.body.data.find((j) => j.jobName === 'Lead').positionId, 60);
  await send(hr.app, 'put', '/jobs', { jobName: 'Lead', positionId: 999 }).expect(404);
  await send(hr.app, 'put', '/jobs', { jobName: 'Lead' }).expect(400);

  await send(hr.app, 'post', '/jobs/import', { jobNames: Array(2001).fill('x') }).expect(400);
  await send(hr.app, 'post', '/jobs/import', { jobNames: ['x'.repeat(241)] }).expect(400);
  const imp = await send(hr.app, 'post', '/jobs/import', { jobNames: ['Director'] }).expect(200);
  assert.deepEqual(imp.body.data, { created: 1, linked: 0 });
  assert.ok(hr.data.positions.some((p) => p.name === 'Director' && p.statusCode === 'DRAFT'));
  await send(as(5, ['HUB:VIEW', 'SETUP:VIEW']).app, 'post', '/jobs/import', {}).expect(403);
});

/* ------------------------------ reports ------------------------------ */

function withRequests() {
  const data = seed();
  data.sessions.push({
    id: 100,
    title: '=HYPERLINK("http://x")',
    skillId: 8,
    sessionType: 'EXTERNAL',
    startDate: '2027-02-01',
    endDate: '2027-02-01',
    startTime: '09:00',
    endTime: '12:00',
    capacity: 5,
    externalSeats: 0,
    costHalalas: 150000,
    statusCode: 'SCHEDULED',
  });
  data.requests.push(
    {
      id: 1,
      requestNo: 'TR-1',
      personId: 1,
      sessionId: 100,
      statusCode: 'APPROVED',
      createdAt: '2027-01-01T00:00:00Z',
      decidedAt: '2027-01-03T00:00:00Z',
    },
    {
      id: 2,
      requestNo: 'TR-2',
      personId: 6,
      sessionId: 100,
      statusCode: 'PENDING',
      createdAt: '2027-01-02T00:00:00Z',
      decidedAt: null,
    },
  );
  data.employees[0].fullName = '@SUM(A1) "Ann"';
  return data;
}

test('GET /reports: REPORTS:VIEW sees all, managers their team, others refused', async () => {
  await request(as(6, ['HUB:VIEW'], withRequests()).app)
    .get(`${BASE}/reports`)
    .expect(403);
  const hr = await request(as(6, ['HUB:VIEW', 'REPORTS:VIEW'], withRequests()).app)
    .get(`${BASE}/reports`)
    .expect(200);
  assert.equal(hr.body.data.scope, 'All employees');
  assert.equal(hr.body.data.kpis.requests, 2);
  assert.equal(hr.body.data.kpis.spend, 3000);
  assert.equal(hr.body.data.kpis.avgApproval, 2);
  assert.deepEqual(hr.body.data.spendByMonth, [{ month: '2027-02', amount: 3000 }]);
  const mgr = await request(as(2, ['HUB:VIEW'], withRequests()).app)
    .get(`${BASE}/reports`)
    .expect(200);
  assert.equal(mgr.body.data.scope, 'Your team');
  assert.equal(mgr.body.data.kpis.requests, 1);

  // Seats left count every seated learner, also those outside the manager's team.
  const data = withRequests();
  data.sessions[0].skillId = 7; // person 1 (the manager's team) lacks skill 7
  data.requests.push({
    id: 3,
    requestNo: 'TR-3',
    personId: 6,
    sessionId: 100,
    statusCode: 'APPROVED',
    createdAt: '2027-01-02T00:00:00Z',
    decidedAt: '2027-01-02T00:00:00Z',
  });
  const seats = await request(as(2, ['HUB:VIEW'], data).app)
    .get(`${BASE}/reports`)
    .expect(200);
  assert.equal(seats.body.data.kpis.requests, 1, 'only the team in the figures');
  const demand = seats.body.data.demand.find((d) => d.skillId === 7);
  assert.equal(demand?.seats, 3, 'capacity 5 minus two seated learners');
});

test('GET /reports/requests.csv needs REPORTS:EXPORT and neutralises formulas', async () => {
  await request(as(6, ['HUB:VIEW', 'REPORTS:VIEW'], withRequests()).app)
    .get(`${BASE}/reports/requests.csv`)
    .expect(403)
    .expect('Content-Type', /json/);
  const res = await request(as(6, ['HUB:VIEW', 'REPORTS:EXPORT'], withRequests()).app)
    .get(`${BASE}/reports/requests.csv`)
    .expect(200)
    .expect('Content-Type', 'text/csv; charset=utf-8')
    .expect('Content-Disposition', 'attachment; filename="training-requests.csv"');
  const lines = res.text.replace(/^\uFEFF/, '').split('\r\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].startsWith('"Request","Person number"'));
  const ann = lines.find((l) => l.startsWith('"TR-1"'));
  assert.ok(ann.includes(`"'@SUM(A1) ""Ann"""`), ann);
  assert.ok(ann.includes(`"'=HYPERLINK(""http://x"")"`), ann);
  assert.ok(ann.includes('"1500"'));
});

test('csvCell quotes, doubles quotes and prefixes formula starters', () => {
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.equal(csvCell(null), '""');
  for (const c of ['=', '+', '-', '@', '\t', '\r']) assert.equal(csvCell(`${c}x`), `"'${c}x"`);
  assert.equal(csvCell(-5), '"-5"', 'numbers stay numbers');
  assert.equal(csvCell('plain'), '"plain"');
});
