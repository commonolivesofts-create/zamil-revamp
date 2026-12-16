import assert from 'node:assert/strict';
import express from 'express';
import { describe, it } from 'node:test';
import request from 'supertest';
import { POOLS } from '../src/database/oracle.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';
import { createFormHandlerRegistry } from '../src/modules/workflow-manager-v2/integration/formHandlers.js';
import {
  createHubAdapters,
  createHubWorkflowRouter,
  registerHubWorkflows,
} from '../src/modules/workflow-manager-v2/integration/hubs/index.js';
import {
  createHubEntryLoader,
  hubPermissionsOf,
} from '../src/modules/workflow-manager-v2/integration/hubs/hubContext.js';
import { deriveCsrfToken } from '../src/modules/auth/session.service.js';

const sessionToken = Buffer.alloc(32, 7).toString('base64url');
const csrfToken = deriveCsrfToken(sessionToken);
const body = { personId: 101, sessionId: 202, reason: 'Required for current duties' };

function createTestApp({
  live = true,
  failSubmit = false,
  permissions = ['TRAINING_HUB.HUB:VIEW'],
  hubError = null,
} = {}) {
  const state = {
    transactionStarted: 0,
    transactionCommitted: false,
    transactionRolledBack: false,
    submittedOnConnection: null,
    queuedAfterCommit: false,
    requestBody: null,
  };
  const connection = {
    async execute(sql, binds) {
      assert.match(sql, /FROM xx_zrv_users/);
      assert.deepEqual(binds, { userId: '7' });
      return { rows: [['E101']] };
    },
  };
  state.connection = connection;
  const db = {
    async withTransaction(pool, work) {
      assert.equal(pool, POOLS.LOW);
      state.transactionStarted += 1;
      try {
        const result = await work(connection);
        state.transactionCommitted = true;
        return result;
      } catch (error) {
        state.transactionRolledBack = true;
        throw error;
      }
    },
  };
  const runtime = {
    async isLive(_connection, formCode) {
      assert.equal(formCode, 'TRAINING_REQUEST');
      return live;
    },
    async submit(submittedConnection, payload) {
      state.submittedOnConnection = submittedConnection;
      assert.equal(payload.formCode, 'TRAINING_REQUEST');
      assert.deepEqual(payload.recordKey, { ID: 303 });
      assert.equal(payload.actorUserId, '7');
      if (failSubmit) throw new Error('simulated submit failure');
      return { queued: true };
    },
    async sendQueued() {
      state.queuedAfterCommit = state.transactionCommitted;
    },
  };
  const load = async () => ({
    async submitV2TrainingRequest(
      submittedConnection,
      employeeNumber,
      input,
      startApproval,
      permissions,
    ) {
      state.requestBody = input;
      state.permissions = permissions;
      if (hubError) throw hubError;
      assert.equal(submittedConnection, connection);
      assert.equal(employeeNumber, 'E101');
      await startApproval(303);
      return 303;
    },
  });
  const authenticate = (req, _res, next) => {
    req.auth = { userId: '7', sessionId: '9', csrfToken };
    next();
  };
  const auditService = { recordIndependently: async () => {} };
  const router = createHubWorkflowRouter({
    db,
    runtime,
    authenticate,
    auditService,
    adapters: createHubAdapters({ loadTrainingHub: load }),
    permissionsOf: async (permissionConnection, userId, moduleCode) => {
      assert.equal(permissionConnection, connection);
      assert.equal(userId, '7');
      assert.equal(moduleCode, 'TRAINING_HUB');
      return permissions;
    },
  });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.id = 'test-request';
    next();
  });
  app.use('/workflow-v2/hubs', router);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return { app, state };
}

describe('Hub forms on Workflow Manager V2 (TRAINING_REQUEST)', () => {
  it('creates and submits on one transaction connection, then queues after commit', async () => {
    const { app, state } = createTestApp();
    const response = await request(app)
      .post('/workflow-v2/hubs/TRAINING_REQUEST')
      .set('X-CSRF-Token', csrfToken)
      .send(body);

    assert.equal(response.status, 201);
    assert.deepEqual(response.body.data, { recordId: 303 });
    assert.equal(state.transactionStarted, 1);
    assert.equal(state.transactionCommitted, true);
    assert.equal(state.transactionRolledBack, false);
    assert.equal(state.submittedOnConnection, state.connection);
    assert.deepEqual(state.requestBody, body);
    assert.deepEqual(state.permissions, ['TRAINING_HUB.HUB:VIEW']);
    assert.equal(state.queuedAfterCommit, true);
  });

  it("passes the caller's TRAINING_HUB permissions as the hub's keys", async () => {
    const list = async () => [
      { moduleCode: 'TRAINING_HUB', resourceCode: 'REQUESTS', actionCode: 'VIEW' },
      { moduleCode: 'ATTENDANCE', resourceCode: 'HUB', actionCode: 'VIEW' },
      { moduleCode: 'TRAINING_HUB', resourceCode: 'HUB', actionCode: 'VIEW' },
    ];
    assert.deepEqual(await hubPermissionsOf({}, '7', 'TRAINING_HUB', list), [
      'TRAINING_HUB.REQUESTS:VIEW',
      'TRAINING_HUB.HUB:VIEW',
    ]);
  });

  it('rejects unknown input before opening a transaction', async () => {
    const { app, state } = createTestApp();
    const response = await request(app)
      .post('/workflow-v2/hubs/TRAINING_REQUEST')
      .set('X-CSRF-Token', csrfToken)
      .send({ ...body, actorUserId: '999' });

    assert.equal(response.status, 400);
    assert.equal(state.transactionStarted, 0);
  });

  it('fails closed when the approval form is not live', async () => {
    const { app, state } = createTestApp({ live: false });
    const response = await request(app)
      .post('/workflow-v2/hubs/TRAINING_REQUEST')
      .set('X-CSRF-Token', csrfToken)
      .send(body);

    assert.equal(response.status, 409);
    assert.equal(state.transactionStarted, 1);
    assert.equal(state.transactionCommitted, false);
    assert.equal(state.transactionRolledBack, true);
    assert.equal(state.queuedAfterCommit, false);
  });

  it('rolls back the training write if Workflow Manager V2 submission fails', async () => {
    const { app, state } = createTestApp({ failSubmit: true });
    const response = await request(app)
      .post('/workflow-v2/hubs/TRAINING_REQUEST')
      .set('X-CSRF-Token', csrfToken)
      .send(body);

    assert.equal(response.status, 500);
    assert.equal(state.transactionCommitted, false);
    assert.equal(state.transactionRolledBack, true);
    assert.equal(state.queuedAfterCommit, false);
  });

  it('refuses a caller without TRAINING_HUB.HUB:VIEW before anything is written', async () => {
    const { app, state } = createTestApp({ permissions: [] });
    const response = await request(app)
      .post('/workflow-v2/hubs/TRAINING_REQUEST')
      .set('X-CSRF-Token', csrfToken)
      .send(body);

    assert.equal(response.status, 403);
    assert.equal(response.body.error.details.reason, 'NO_HUB_ACCESS');
    assert.equal(state.requestBody, null);
    assert.equal(state.transactionCommitted, false);
  });

  it("passes the hub's client errors through (422 policy block) but hides the rest", async () => {
    const policy = Object.assign(new Error('Outside the request window.'), {
      httpStatus: 422,
      code: 'POLICY_BLOCK',
    });
    const blocked = await request(createTestApp({ hubError: policy }).app)
      .post('/workflow-v2/hubs/TRAINING_REQUEST')
      .set('X-CSRF-Token', csrfToken)
      .send(body);
    assert.equal(blocked.status, 422);
    assert.equal(blocked.body.error.code, 'POLICY_BLOCK');

    const faked = Object.assign(new Error('x'), { httpStatus: 401, code: 'UNAUTHENTICATED' });
    const hidden = await request(createTestApp({ hubError: faked }).app)
      .post('/workflow-v2/hubs/TRAINING_REQUEST')
      .set('X-CSRF-Token', csrfToken)
      .send(body);
    assert.equal(hidden.status, 500);
  });

  it('requires the authenticated session CSRF token', async () => {
    const { app, state } = createTestApp();
    const response = await request(app).post('/workflow-v2/hubs/TRAINING_REQUEST').send(body);

    assert.equal(response.status, 403);
    assert.equal(state.transactionStarted, 0);
  });

  it('answers 404 for a form that is not a hub form, before opening a transaction', async () => {
    const { app, state } = createTestApp();
    const unknown = await request(app)
      .post('/workflow-v2/hubs/EXPENSE_REPORT')
      .set('X-CSRF-Token', csrfToken)
      .send(body);
    const malformed = await request(app)
      .post('/workflow-v2/hubs/training-requests')
      .set('X-CSRF-Token', csrfToken)
      .send(body);

    assert.equal(unknown.status, 404);
    assert.equal(malformed.status, 400);
    assert.equal(state.transactionStarted, 0);
  });

  it('registers a V2 handler per adapter that runs the hub with the actor and permissions', async () => {
    const registry = createFormHandlerRegistry();
    const calls = [];
    const connection = {
      async execute() {
        return { rows: [['E101']] };
      },
    };
    registerHubWorkflows({
      registry,
      adapters: createHubAdapters({
        loadTrainingHub: async () => ({
          async canViewV2TrainingRequest(_c, employeeNumber, id, permissions) {
            calls.push(['view', employeeNumber, id, permissions]);
            return true;
          },
          async applyV2TrainingOutcome(_c, employeeNumber, id, status, permissions) {
            calls.push(['apply', employeeNumber, id, status, permissions]);
          },
        }),
      }),
      permissionsOf: async (_c, userId, moduleCode) => [`${moduleCode}.HUB:VIEW:${userId}`],
    });
    const handler = registry.get('TRAINING_REQUEST');
    assert.equal(
      await handler.canView(connection, { userId: '7', recordKey: { ID: '303' } }),
      true,
    );
    await handler.applyStatus(connection, {
      recordKey: { ID: 303 },
      status: 'APPROVED',
      actorUserId: '8',
    });
    assert.deepEqual(calls, [
      ['view', 'E101', 303, ['TRAINING_HUB.HUB:VIEW:7']],
      ['apply', 'E101', 303, 'APPROVED', ['TRAINING_HUB.HUB:VIEW:8']],
    ]);
    await assert.rejects(() =>
      handler.canView(connection, { userId: '7', recordKey: { ID: 'x' } }),
    );
    // Registering again is a no-op (start-up may run twice in tests).
    registerHubWorkflows({
      registry,
      adapters: createHubAdapters({ loadTrainingHub: async () => ({}) }),
    });
  });
});

describe('hub workflow entry loader', () => {
  const root = new URL('file:///repo/');

  it('imports the built bundle when it exists', async () => {
    const imported = [];
    const load = createHubEntryLoader({
      hubDir: 'traininghub',
      entry: 'workflow-v2',
      source: 'apps/api/src/domain/workflow-v2.ts',
      root,
      env: { NODE_ENV: 'production' },
      exists: () => true,
      importModule: async (url) => {
        imported.push(url);
        return { ok: true };
      },
    });
    assert.deepEqual(await load(), { ok: true });
    assert.equal(await load(), await load(), 'the module is loaded once');
    assert.deepEqual(imported, ['file:///repo/traininghub/apps/api/dist/workflow-v2.mjs']);
  });

  it('refuses TypeScript in production when the bundle is missing, and retries later', async () => {
    let built = false;
    const load = createHubEntryLoader({
      hubDir: 'traininghub',
      entry: 'workflow-v2',
      source: 'apps/api/src/domain/workflow-v2.ts',
      root,
      env: { NODE_ENV: 'production' },
      exists: () => built,
      importModule: async () => ({ ok: true }),
    });
    await assert.rejects(load, /npm run build:workflow/);
    built = true;
    assert.deepEqual(await load(), { ok: true });
  });

  it('refuses TypeScript on uat too: only development and test may compile hub sources', async () => {
    const load = createHubEntryLoader({
      hubDir: 'traininghub',
      entry: 'workflow-v2',
      source: 'apps/api/src/domain/workflow-v2.ts',
      root,
      env: { NODE_ENV: 'uat' },
      exists: () => false,
      importModule: async () => {
        throw new Error('must not import');
      },
    });
    await assert.rejects(load, /npm run build:workflow/);
  });
});
