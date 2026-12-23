import assert from 'node:assert/strict';
import test from 'node:test';

import express from 'express';
import request from 'supertest';

import { errorHandler } from '../src/middleware/errorHandler.js';
import { CSRF_HEADER } from '../src/middleware/csrf.js';
import { AppError } from '../src/shared/errors/AppError.js';
import {
  createTrainingHubStore,
  trainingHubTablePrefix,
} from '../src/modules/training-hub/data/trainingHub.store.js';
import { invalidateDirectory } from '../src/modules/training-hub/domain/context.js';
import { createTrainingHubRouter } from '../src/modules/training-hub/trainingHub.routes.js';
import { registerTrainingHubRoutes } from '../src/modules/training-hub/trainingHub.module.js';

/* ------------------------------ store SQL ------------------------------ */

test('TrainingHub store: reporting reads use the analytical pool, except inside a transaction', async () => {
  const pools = [];
  const connection = { execute: async () => ({ rows: [] }) };
  const store = createTrainingHubStore({
    withConnection: async (pool, work) => (pools.push(pool), work(connection)),
    withTransaction: async (pool, work) => (pools.push(`tx:${pool}`), work(connection)),
    poolName: 'LOW',
    reportPoolName: 'HIGH',
  });
  await store.find('requests');
  await store.reporting().find('requests');
  await store.tx(() => store.reporting().find('requests'));
  assert.deepEqual(pools, ['LOW', 'HIGH', 'tx:LOW'], 'a transaction keeps its own connection');

  const single = createTrainingHubStore({
    withConnection: async (pool, work) => (pools.push(pool), work(connection)),
    withTransaction: async () => {},
  });
  await single.reporting().find('requests');
  assert.equal(pools.at(-1), 'LOW', 'without a report pool, the main pool');
});

function recordingStore(rows = [], schema = 'THOWNER') {
  const calls = [];
  const connection = {
    async execute(sql, binds, options) {
      calls.push({ sql, binds, options });
      if (/^INSERT/.test(sql)) return { outBinds: { outId: [9] }, rowsAffected: 1 };
      if (/^(UPDATE|DELETE)/.test(sql)) return { rowsAffected: 2 };
      return { rows };
    },
    commit: async () => calls.push({ sql: 'COMMIT' }),
  };
  const store = createTrainingHubStore({
    withConnection: async (_pool, work) => work(connection),
    withTransaction: async (_pool, work) => {
      const out = await work(connection);
      await connection.commit();
      return out;
    },
    schema,
  });
  return { store, calls };
}

test('TrainingHub store: permission holders follow Security Administration precedence', async () => {
  const { store, calls } = recordingStore([
    { PERSON_ID: 5, PERMISSION_KEY: 'TRAINING_HUB.REQUESTS:MANAGE' },
  ]);
  assert.deepEqual(await store.permissionHolders(['TRAINING_HUB.REQUESTS:MANAGE']), [
    { personId: 5, permission: 'TRAINING_HUB.REQUESTS:MANAGE' },
  ]);
  const { sql, binds } = calls[0];
  assert.deepEqual(binds, { k0: 'TRAINING_HUB.REQUESTS:MANAGE' });
  assert.match(sql, /FROM THOWNER\.TH_EMPLOYEES t/);
  // Correlated per user, never the request's :userId; DENY first, then role grant or ALLOW.
  assert.doesNotMatch(sql, /:userId/);
  assert.match(
    sql,
    /AND NOT EXISTS \(\s*SELECT 1 FROM xx_zrv_user_permission_overrides o\s+WHERE o\.user_id = u\.user_id[\s\S]*'DENY'/,
  );
  assert.match(sql, /ur\.user_id = u\.user_id/);
  assert.match(sql, /override_effect = 'ALLOW'/);
  assert.match(sql, /p\.is_active = 1 AND res\.is_active = 1 AND m\.is_active = 1/);
  assert.deepEqual(await store.permissionHolders([]), [], 'no keys, no query');
});

test('TrainingHub store qualifies tables with the owning schema and binds every value', async () => {
  const { store, calls } = recordingStore([]);
  await store.find(
    'notifications',
    { personId: 5, readFlag: false },
    {
      orderBy: ['-createdAt'],
      limit: 50,
    },
  );
  const { sql, binds, options } = calls[0];
  assert.match(sql, /FROM THOWNER\.TH_NOTIFICATIONS WHERE PERSON_ID = :w0 AND READ_FLAG = :w1/);
  assert.match(sql, /ORDER BY CREATED_AT DESC NULLS LAST FETCH FIRST 50 ROWS ONLY$/);
  assert.deepEqual(binds, { w0: 5, w1: 'N' });
  assert.equal(options.autoCommit, true);
});

test('TrainingHub store maps Oracle rows to camelCase values with types', async () => {
  const { store } = recordingStore([
    { ID: '3', PERSON_ID: '5', MESSAGE: 'Hi', LINK_PATH: null, CREATED_AT: 'x', READ_FLAG: 'Y' },
  ]);
  const [row] = await store.find('notifications');
  assert.deepEqual(row, {
    id: 3,
    personId: 5,
    message: 'Hi',
    linkPath: null,
    createdAt: 'x',
    readFlag: true,
  });
});

test('TrainingHub store refuses unknown tables, columns, whole-table deletes and bad schema', async () => {
  const { store } = recordingStore();
  await assert.rejects(store.find('users'), /Unknown TrainingHub table/);
  await assert.rejects(store.find('notifications', { 'x; DROP': 1 }), /Unknown column/);
  await assert.rejects(store.find('notifications', {}, { orderBy: ['nope'] }), /Unknown column/);
  await assert.rejects(store.remove('notifications', {}), /whole table/);
  assert.throws(() => trainingHubTablePrefix('th; drop table x'), /Invalid TRAINING_HUB_DB_SCHEMA/);
  assert.equal(trainingHubTablePrefix(null), 'TH_');
  assert.equal(trainingHubTablePrefix('th_owner'), 'TH_OWNER.TH_');
});

test('TrainingHub store splits IN lists above 900 items and treats [] as no rows', async () => {
  const { store, calls } = recordingStore();
  await store.find('notifications', { id: Array.from({ length: 1000 }, (_, i) => i + 1) });
  await store.count('notifications', { id: [] });
  assert.match(calls[0].sql, /\(ID IN \(.+\) OR ID IN \(.+\)\)/);
  assert.match(calls[1].sql, /WHERE 1 = 0/);
});

test('TrainingHub store runs every call of a transaction on one connection without autocommit', async () => {
  const { store, calls } = recordingStore([{ ID: 9 }]);
  await store.tx(async () => {
    await store.update('notifications', { personId: 5 }, { readFlag: true });
  });
  assert.equal(calls[0].options.autoCommit, undefined);
  assert.equal(calls.at(-1).sql, 'COMMIT');
});

test('TrainingHub store turns ORA-00001 into a 409 at the router', async () => {
  const store = createTrainingHubStore({
    withConnection: async () => {
      throw Object.assign(new Error('ORA-00001'), { errorNum: 1 });
    },
    withTransaction: async () => undefined,
  });
  await assert.rejects(
    store.insert('notifications', {
      personId: 1,
      message: 'x',
      createdAt: new Date().toISOString(),
    }),
    { name: 'UniqueViolation' },
  );
});

/* ------------------------------ routes ------------------------------ */

/** In-memory store with just what this slice uses. */
function memoryStore(data) {
  const match = (row, where = {}) =>
    Object.entries(where).every(([k, v]) =>
      v === undefined ? true : Array.isArray(v) ? v.includes(row[k]) : row[k] === v,
    );
  return {
    async find(table, where, opts) {
      let rows = (data[table] ?? []).filter((r) => match(r, where));
      if (opts?.limit) rows = rows.slice(0, opts.limit);
      return rows.map((r) => ({ ...r }));
    },
    async update(table, where, patch) {
      const rows = (data[table] ?? []).filter((r) => match(r, where));
      for (const r of rows) Object.assign(r, patch);
      return rows.length;
    },
    async permissionHolders(keys) {
      return (data.holders ?? []).filter((h) => keys.includes(h.permission));
    },
  };
}

function seed() {
  return {
    employees: [
      {
        personId: 1,
        personNumber: '1001',
        fullName: 'Ali',
        activeFlag: true,
        jobName: 'Dev',
        supervisorPersonId: 2,
      },
      {
        personId: 2,
        personNumber: '1002',
        fullName: 'Sara',
        activeFlag: true,
        jobName: 'Lead',
        supervisorPersonId: null,
      },
      {
        personId: 3,
        personNumber: '1003',
        fullName: 'Omar',
        activeFlag: true,
        jobName: 'Ops',
        supervisorPersonId: null,
      },
      {
        personId: 4,
        personNumber: '1004',
        fullName: 'Left',
        activeFlag: false,
        jobName: 'X',
        supervisorPersonId: null,
      },
    ],
    employeeExt: [],
    positionJobs: [],
    positions: [],
    categories: [],
    skills: [],
    positionSkills: [],
    notifications: [
      {
        id: 10,
        personId: 1,
        message: 'Mine',
        linkPath: '/requests/1',
        createdAt: 'b',
        readFlag: false,
      },
      { id: 11, personId: 1, message: 'Mine 2', linkPath: null, createdAt: 'a', readFlag: false },
      { id: 12, personId: 3, message: 'Not mine', linkPath: null, createdAt: 'a', readFlag: false },
    ],
  };
}

function buildApp({
  data = seed(),
  user = { userId: 'u1', employeeNumber: '1001' },
  permissions = ['HUB:VIEW'],
} = {}) {
  const store = memoryStore(data);
  invalidateDirectory({ store });
  const authenticate = (req, _res, next) => {
    req.auth = { ...user, csrfToken: 'token-1' };
    next();
  };
  const authorize = (resource, action) => (_req, _res, next) =>
    permissions.includes(`${resource.split('.')[1]}:${action}`)
      ? next()
      : next(new AppError(403, 'FORBIDDEN', 'You do not have permission for this action.'));
  const authorizationService = {
    effectivePermissions: async () =>
      permissions.map((p) => {
        const [resourceCode, actionCode] = p.split(':');
        return { moduleCode: 'TRAINING_HUB', resourceCode, actionCode };
      }),
  };
  const auditService = { recordIndependently: async () => undefined };
  const app = express();
  app.use(express.json());
  app.use(
    '/api/v1/training-hub',
    createTrainingHubRouter({ store, authenticate, authorize, authorizationService, auditService }),
  );
  app.use(errorHandler);
  return { app, data };
}

test('TrainingHub routes refuse a user without TRAINING_HUB.HUB:VIEW', async () => {
  const { app } = buildApp({ permissions: [] });
  const res = await request(app).get('/api/v1/training-hub/notifications');
  assert.equal(res.status, 403);
});

test('TrainingHub routes refuse a Zamil user with no active TrainingHub profile', async () => {
  const { app } = buildApp({ user: { userId: 'u4', employeeNumber: '1004' } });
  const res = await request(app).get('/api/v1/training-hub/notifications');
  assert.equal(res.status, 403);
  assert.match(res.body.error?.message ?? res.text, /No active TrainingHub profile/);
});

test('GET /notifications returns only the caller’s notifications, no-store', async () => {
  const { app } = buildApp();
  const res = await request(app).get('/api/v1/training-hub/notifications');
  assert.equal(res.status, 200);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.deepEqual(
    res.body.data.map((n) => n.id),
    [10, 11],
  );
  assert.equal(res.body.data[1].link, '/');
});

test('POST /notifications/read needs the CSRF token and marks only the caller’s rows', async () => {
  const { app, data } = buildApp();
  const refused = await request(app).post('/api/v1/training-hub/notifications/read').send({});
  assert.equal(refused.status, 403);

  const res = await request(app)
    .post('/api/v1/training-hub/notifications/read')
    .set(CSRF_HEADER, 'token-1')
    .send({});
  assert.equal(res.status, 200);
  assert.deepEqual(
    data.notifications.map((n) => n.readFlag),
    [true, true, false],
  );
});

test('POST /notifications/read cannot mark someone else’s notification', async () => {
  const { app, data } = buildApp();
  await request(app)
    .post('/api/v1/training-hub/notifications/read')
    .set(CSRF_HEADER, 'token-1')
    .send({ id: 12 })
    .expect(200);
  assert.equal(data.notifications[2].readFlag, false);
});

test('POST /notifications/read rejects unknown fields and bad ids', async () => {
  const { app } = buildApp();
  for (const body of [{ id: 'abc' }, { id: -1 }, { extra: 1 }]) {
    const res = await request(app)
      .post('/api/v1/training-hub/notifications/read')
      .set(CSRF_HEADER, 'token-1')
      .send(body);
    assert.equal(res.status, 400, JSON.stringify(body));
  }
});

test('GET /lookups hides job, manager and position outside the team without DIRECTORY:VIEW', async () => {
  const { app } = buildApp({ user: { userId: 'u2', employeeNumber: '1002' } });
  const res = await request(app).get('/api/v1/training-hub/lookups').expect(200);
  const people = new Map(res.body.data.people.map((p) => [p.personId, p]));
  assert.equal(people.has(4), false, 'inactive people are not listed');
  assert.equal(people.get(1).jobName, 'Dev', 'own team keeps detail');
  assert.equal(people.get(3).jobName, null, 'others are reduced to name and number');
  assert.equal(people.get(3).fullName, 'Omar');
});

test('GET /lookups shows the full directory with DIRECTORY:VIEW', async () => {
  const { app } = buildApp({
    user: { userId: 'u2', employeeNumber: '1002' },
    permissions: ['HUB:VIEW', 'DIRECTORY:VIEW'],
  });
  const res = await request(app).get('/api/v1/training-hub/lookups').expect(200);
  const omar = res.body.data.people.find((p) => p.personId === 3);
  assert.equal(omar.jobName, 'Ops');
});

test('TrainingHub module is not mounted unless enabled', () => {
  const mounted = [];
  const router = { use: (path) => mounted.push(path) };
  registerTrainingHubRoutes(router, { trainingHub: { enabled: false } }, {}, {});
  assert.deepEqual(mounted, []);
  registerTrainingHubRoutes(
    router,
    { trainingHub: { enabled: true } },
    {},
    { db: {}, authenticate() {}, authorize: () => () => {}, auditService: {} },
  );
  assert.deepEqual(mounted, ['/training-hub']);
});

test('directory warm-up retries until the pools are ready, then serves the cached copy', async () => {
  const { warmDirectory, directory } =
    await import('../src/modules/training-hub/domain/context.js');
  const fakes = await import('./helpers/trainingHubFakes.js');
  const base = fakes.memoryStore({
    employees: [],
    employeeExt: [],
    positionJobs: [],
    positions: [],
  });
  let finds = 0;
  const waits = [];
  const store = {
    ...base,
    find: async (...args) => {
      finds += 1;
      if (waits.length < 2) throw new Error('pool not ready');
      return base.find(...args);
    },
  };
  const ok = await warmDirectory({ store }, { wait: async (ms) => waits.push(ms) });
  assert.equal(ok, true);
  assert.deepEqual(waits, [5000, 5000], 'retried twice');
  const before = finds;
  await directory({ store });
  assert.equal(finds, before, 'the next request uses the warmed copy');
});
