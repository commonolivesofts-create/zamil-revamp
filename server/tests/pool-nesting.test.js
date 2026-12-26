import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthorizationService } from '../src/modules/access-control/authorization.service.js';
import { createPersonalStatusService } from '../src/modules/hr/employee-services/personal-status-change/personalStatusChange.service.js';
import { createApprovalsService } from '../src/modules/workflow-manager-v2/runtime/approvals.service.js';
import { createSubmissionService } from '../src/modules/workflow-manager-v2/runtime/submission.service.js';
import { createFormHandlerRegistry } from '../src/modules/workflow-manager-v2/integration/formHandlers.js';

/*
 * A request must never wait for a second pooled connection while it holds one: with a pool of N,
 * N such requests each hold one and wait for another until the queue times out (503), sometimes
 * while holding row locks. These services run here on a pool of ONE connection: any nested,
 * awaited acquisition times out instead of completing.
 */
function singleConnectionPool({ queueTimeoutMs = 300 } = {}) {
  let busy = false;
  const waiting = [];
  const acquire = () =>
    new Promise((resolve, reject) => {
      if (!busy) {
        busy = true;
        resolve();
        return;
      }
      const entry = { resolve };
      entry.timer = setTimeout(() => {
        waiting.splice(waiting.indexOf(entry), 1);
        reject(Object.assign(new Error('pool queue timeout'), { code: 'POOL_TIMEOUT' }));
      }, queueTimeoutMs);
      waiting.push(entry);
    });
  const release = () => {
    const next = waiting.shift();
    if (next) {
      clearTimeout(next.timer);
      next.resolve();
    } else busy = false;
  };
  const withConnection = async (_pool, work) => {
    await acquire();
    try {
      return await work({ id: 'connection' });
    } finally {
      release();
    }
  };
  return { withConnection, withTransaction: withConnection };
}

const silentLogger = { info() {}, warn() {}, error() {}, debug() {} };

test('holds() runs on the caller’s connection when given one', async () => {
  const used = [];
  const service = createAuthorizationService({
    repository: {
      findPermissionDecision: async (connection) => {
        used.push(connection);
        return { catalogActive: true, denied: false, allowedByRole: true };
      },
    },
    withConnection: async () => {
      throw new Error('must not take another connection');
    },
    auditService: { recordIndependently: async () => {} },
  });
  const connection = { id: 'caller' };
  assert.equal(await service.holds('7', { moduleCode: 'HR' }, { connection }), true);
  assert.deepEqual(used, [connection]);
});

test('personal status change: a department viewer can delete on a pool of one', async () => {
  const pool = singleConnectionPool();
  const service = createPersonalStatusService({
    ...pool,
    // holds() takes its own pooled connection, as the authorization service does.
    holds: (_userId, _permission) => pool.withConnection('LOW', async () => true),
    repository: {
      lockRow: async () => ({ CREATED_BY: 'someone-else', EMP_NO: 'E1', STATUS: 'DRAFT' }),
      isHrUser: async () => false,
      isSameDepartment: async () => true,
      delete: async () => ({ rowsAffected: 1 }),
    },
  });
  await service.delete('5', { userId: '7', employeeNumber: 'E9' });
});

test('workflow request page: monitor/recovery rights are not checked on a second connection', async () => {
  const pool = singleConnectionPool();
  const approvals = createApprovalsService({
    ...pool,
    logger: silentLogger,
    canMonitor: () => pool.withConnection('LOW', async () => false),
    canRecover: () => pool.withConnection('LOW', async () => false),
    repository: {
      findRequest: async () => ({ instanceId: '1', formCode: 'PR' }),
      isParticipant: async () => false,
      findProgress: async () => ({ stages: [], tasks: [], openRfis: [] }),
      listActions: async () => [],
      listRfis: async () => [],
      unreadFyisOf: async () => [],
    },
    // The request's workflow is missing: an outsider must not learn that the request exists.
    workflows: { findVersion: async () => null },
  });
  // Not a participant and no rights: the same 404 as a missing request, not a pool timeout.
  await assert.rejects(approvals.getRequest({ userId: '7' }, '1'), { statusCode: 404 });
});

test('workflow submission: a refusal is recorded once the caller’s transaction ends', async () => {
  const pool = singleConnectionPool();
  const exceptions = [];
  const submission = createSubmissionService({
    ...pool,
    logger: silentLogger,
    forms: {
      findFormByCode: async () => ({
        formId: '1',
        isActive: true,
        runtimeEnabled: true,
        triggerEvents: ['SUBMIT'],
      }),
    },
    handlers: createFormHandlerRegistry([
      { formCode: 'PR', canView: async () => true, applyStatus: async () => {} },
    ]),
    mappings: { findPublishedMapping: async () => null },
    repository: { insertException: async (_c, exception) => exceptions.push(exception) },
  });

  await assert.rejects(
    pool.withTransaction('LOW', (c) =>
      submission.submit(c, { formCode: 'PR', recordKey: { ID: 1 }, actorUserId: '7' }),
    ),
    { code: 'WORKFLOW_CANNOT_START' },
  );
  // The record runs in its own transaction as soon as the caller's connection is free.
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(
    exceptions.map((e) => e.errorCode),
    ['MAPPING_NOT_PUBLISHED'],
  );
});
