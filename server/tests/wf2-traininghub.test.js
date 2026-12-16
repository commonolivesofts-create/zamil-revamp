import assert from 'node:assert/strict';
import express from 'express';
import { describe, it } from 'node:test';
import request from 'supertest';
import { POOLS } from '../src/database/oracle.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';
import {
  createTrainingRequestWorkflowRouter,
  hubPermissionsOf,
} from '../src/modules/workflow-manager-v2/integration/trainingHub.js';
import { deriveCsrfToken } from '../src/modules/auth/session.service.js';

const sessionToken = Buffer.alloc(32, 7).toString('base64url');
const csrfToken = deriveCsrfToken(sessionToken);
const body = { personId: 101, sessionId: 202, reason: 'Required for current duties' };

function createTestApp({ live = true, failSubmit = false } = {}) {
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
  const router = createTrainingRequestWorkflowRouter({
    db,
    runtime,
    authenticate,
    auditService,
    load,
    permissionsOf: async (permissionConnection, userId) => {
      assert.equal(permissionConnection, connection);
      assert.equal(userId, '7');
      return ['TRAINING_HUB.HUB:VIEW'];
    },
  });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.id = 'test-request';
    next();
  });
  app.use('/workflow-v2/hubs/training-requests', router);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return { app, state };
}

describe('TrainingHub Workflow Manager V2 bridge', () => {
  it('creates and submits on one transaction connection, then queues after commit', async () => {
    const { app, state } = createTestApp();
    const response = await request(app)
      .post('/workflow-v2/hubs/training-requests')
      .set('X-CSRF-Token', csrfToken)
      .send(body);

    assert.equal(response.status, 201);
    assert.deepEqual(response.body.data, { requestId: 303 });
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
    assert.deepEqual(await hubPermissionsOf({}, '7', list), [
      'TRAINING_HUB.REQUESTS:VIEW',
      'TRAINING_HUB.HUB:VIEW',
    ]);
  });

  it('rejects unknown input before opening a transaction', async () => {
    const { app, state } = createTestApp();
    const response = await request(app)
      .post('/workflow-v2/hubs/training-requests')
      .set('X-CSRF-Token', csrfToken)
      .send({ ...body, actorUserId: '999' });

    assert.equal(response.status, 400);
    assert.equal(state.transactionStarted, 0);
  });

  it('fails closed when the approval form is not live', async () => {
    const { app, state } = createTestApp({ live: false });
    const response = await request(app)
      .post('/workflow-v2/hubs/training-requests')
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
      .post('/workflow-v2/hubs/training-requests')
      .set('X-CSRF-Token', csrfToken)
      .send(body);

    assert.equal(response.status, 500);
    assert.equal(state.transactionCommitted, false);
    assert.equal(state.transactionRolledBack, true);
    assert.equal(state.queuedAfterCommit, false);
  });

  it('requires the authenticated session CSRF token', async () => {
    const { app, state } = createTestApp();
    const response = await request(app).post('/workflow-v2/hubs/training-requests').send(body);

    assert.equal(response.status, 403);
    assert.equal(state.transactionStarted, 0);
  });
});
