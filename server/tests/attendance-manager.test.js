import assert from 'node:assert/strict';
import test from 'node:test';

import express from 'express';
import request from 'supertest';

import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createAttendanceRouter } from '../src/modules/attendance/attendance.routes.js';
import { createAttendanceDb } from '../src/modules/attendance/data/attendance.db.js';
import { ebsSource } from '../src/modules/attendance/data/ebsSource.js';
import { managerRepository } from '../src/modules/attendance/data/manager.repository.js';
import {
  EBS_UNAVAILABLE_MESSAGE,
  buildManagerView,
} from '../src/modules/attendance/routes/manager.routes.js';

const HUB = 'ATTENDANCE.HUB:VIEW';
const TEAM = [
  { empNo: '2001', fullName: 'Ali', jobTitle: 'Clerk' },
  { empNo: '2002', fullName: 'Sara', jobTitle: 'Engineer' },
];

function fakeRepo(overrides = {}) {
  const calls = [];
  const repo = {
    team: async (employeeNumber) => {
      calls.push(['team', employeeNumber]);
      return employeeNumber === '1001' ? TEAM : [];
    },
    todayPunches: async () => new Map([['2001', { punchIn: '07:01:00', punchOut: null }]]),
    periodPunches: async () => [
      { empNo: '2001', late: 120, dutyDuration: 28800, totalWorked: 34200 },
      { empNo: '2001', late: 0, dutyDuration: 28800, totalWorked: 28800 },
      { empNo: '2002', late: 0.4, dutyDuration: 28800, totalWorked: 30600 },
    ],
    approvedLeaveDays: async () => new Map([['2002', 2.5]]),
    pendingRequests: async (empNos) => {
      calls.push(['pending', empNos]);
      return [
        {
          empNo: '2002',
          fullName: 'S. (absence feed)',
          leaveType: 'Annual',
          leaveStartDate: '01-12-26',
          leaveEndDate: '02-12-26',
          totalDays: '2',
          approvalStatus: 'AWAITING',
        },
      ];
    },
    ...overrides,
  };
  return { repo, calls };
}

function appWith(manager, { keys = [HUB], employeeNumber = '1001' } = {}) {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/v1/attendance',
    createAttendanceRouter({
      services: { manager },
      authenticate: (req, _res, next) => {
        req.auth = { userId: 'u1', employeeNumber, csrfToken: 't' };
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

test('buildManagerView: CI3 figures over the resolved team', async () => {
  const { repo } = fakeRepo();
  const view = await buildManagerView(repo, TEAM, { now: new Date(2026, 11, 24, 9) });
  assert.deepEqual(view.period, {
    fromLabel: '21 Nov 2026',
    toLabel: '20 Dec 2026',
    todayLabel: '24 Dec 2026',
  });
  assert.deepEqual(view.summary, {
    teamSize: 2,
    presentToday: 1,
    lateToday: 0,
    absentToday: 1,
    onLeaveToday: 0,
    pendingApprovals: 1,
  });
  assert.deepEqual(view.employees[0], {
    empNo: '2001',
    fullName: 'Ali',
    jobTitle: 'Clerk',
    todayStatus: { key: 'present', label: 'Present' },
    periodAbsenceDays: 0,
    periodLateDays: 1,
    periodOvertimeHours: '1.5',
    pendingCount: 0,
  });
  assert.equal(view.employees[1].periodLateDays, 0); // trunc(0.4) = 0
  assert.equal(view.employees[1].periodOvertimeHours, '0.5');
  assert.equal(view.employees[1].pendingCount, 1);
  assert.equal(view.approvals[0].fullName, 'Sara'); // master name, as CI3
  assert.equal(view.ebsAvailable, true);
  assert.equal(view.decisionsEnabled, false);
});

test('buildManagerView: biometric mirror down -> ADW part still shown', async () => {
  const { repo } = fakeRepo({
    periodPunches: async () => {
      throw new Error('ORA-00942: table or view does not exist');
    },
  });
  const warnings = [];
  const view = await buildManagerView(repo, TEAM, { log: { warn: (...a) => warnings.push(a) } });
  assert.equal(view.ebsAvailable, false);
  assert.equal(view.ebsMessage, EBS_UNAVAILABLE_MESSAGE);
  assert.doesNotMatch(view.ebsMessage, /ORA-/);
  assert.equal(view.summary.absentToday, null); // unknown, not "everyone absent"
  assert.equal(view.employees[0].todayStatus, null);
  assert.equal(view.employees[1].periodAbsenceDays, 2.5);
  assert.equal(warnings.length, 1);
});

test('GET /manager: HUB:VIEW + manages someone; team resolved from the session employee', async () => {
  const { repo, calls } = fakeRepo();
  const res = await request(appWith(repo)).get('/api/v1/attendance/manager');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.summary.teamSize, 2);
  assert.deepEqual(calls[0], ['team', '1001']);
  assert.deepEqual(calls.find((c) => c[0] === 'pending')[1], ['2001', '2002']);
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('GET /manager: 403 without HUB:VIEW, without a team, or without an employee number', async () => {
  const { repo } = fakeRepo();
  assert.equal(
    (await request(appWith(repo, { keys: [] })).get('/api/v1/attendance/manager')).status,
    403,
  );
  const noTeam = await request(appWith(repo, { employeeNumber: '9999' })).get(
    '/api/v1/attendance/manager',
  );
  assert.equal(noTeam.status, 403);
  assert.match(noTeam.body.error.message, /line managers only/);
  assert.equal(
    (await request(appWith(repo, { employeeNumber: '' })).get('/api/v1/attendance/manager')).status,
    403,
  );
});

test('POST /manager/decision is not registered (D6: decisions stay in the standalone app)', async () => {
  const { repo, calls } = fakeRepo();
  const res = await request(appWith(repo))
    .post('/api/v1/attendance/manager/decision')
    .set(CSRF_HEADER, 't')
    .send({
      empNo: '2002',
      leaveStartDate: '01-12-26',
      leaveEndDate: '02-12-26',
      decision: 'APPROVE',
    });
  assert.equal(res.status, 404);
  assert.equal(calls.length, 0);
});

test('managerRepository: team by employee number, mirror names, binds, chunked IN lists', async () => {
  const statements = [];
  const db = createAttendanceDb({
    withConnection: async (pool, work) =>
      work({
        execute: async (sql, binds) => {
          statements.push({ pool, sql, binds });
          return {
            rows: sql.includes('FULL_NAME') ? [{ EMP_NO: ' 2001 ', FULL_NAME: 'Ali' }] : [],
          };
        },
      }),
    schema: 'ATT',
  });
  const repo = managerRepository(db, ebsSource('adw', 'ATT'));
  assert.deepEqual(await repo.team(' 1001'.trim()), [
    { empNo: '2001', fullName: 'Ali', jobTitle: null },
  ]);
  assert.deepEqual(statements[0].binds, { employeeNumber: '1001' });
  assert.match(statements[0].sql, /ATT\.XX_DIGI_EMP_MASTER/);

  const many = Array.from({ length: 950 }, (_, i) => String(3000 + i));
  await repo.todayPunches('2026-12-24', many);
  const punches = statements.slice(1);
  assert.equal(punches.length, 2); // 900 + 50
  assert.match(punches[0].sql, /ATT\.XX_EBS_ICLOCK_TRANSACTION/);
  assert.match(punches[0].sql, /ATT\.XX_EBS_PERSONNEL_EMPLOYEE/);
  assert.equal(punches[1].binds.e49, '3949');
  for (const s of statements) {
    assert.equal(s.pool, 'LOW');
    assert.doesNotMatch(s.sql, /ZPI\.|UPDATE/);
  }
});
