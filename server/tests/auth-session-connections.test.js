import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSessionService, generateSessionToken } from '../src/modules/auth/session.service.js';

// Every signed-in request authenticates, so the session check must cost one pooled connection
// and never open a separate transaction just to record activity.
const MINUTE = 60 * 1000;

function harness({ lastActivityAgoMs, touchResult = true }) {
  const now = new Date('2026-12-11T10:00:00Z');
  const calls = { connections: 0, transactions: 0, touches: [], touchConnection: null };
  const connection = { id: 'conn-1' };
  const row = {
    sessionId: 's1',
    userId: 'u1',
    employeeNumber: '100',
    accountStatus: 'ACTIVE',
    lastActivityAt: new Date(now.getTime() - lastActivityAgoMs),
    expiresAt: new Date(now.getTime() + 60 * MINUTE),
    revokedAt: null,
    mfaVerifiedAt: null,
    mfaEnrolled: false,
    isPrivilegedRoleMember: false,
    hasSecurityAdministration: false,
    passwordChangedAt: now,
    employee: {
      currentEmployeeFlag: 'Y',
      terminationStatus: 'NONE',
      employeeRowCount: 1,
    },
    dbNow: now,
  };
  const service = createSessionService({
    repository: {
      findSessionByTokenHash: async () => [row],
      touchSession: async (used, args) => {
        calls.touchConnection = used;
        calls.touches.push(args);
        return touchResult;
      },
    },
    auditService: { record: async () => {}, recordIndependently: async () => {} },
    withConnection: async (_pool, work) => {
      calls.connections += 1;
      return work(connection);
    },
    withTransaction: async () => {
      calls.transactions += 1;
      throw new Error('no transaction expected');
    },
    touchIntervalMs: MINUTE,
  });
  return { service, calls, connection };
}

describe('session authentication connection use', () => {
  it('reads and records activity on one connection, without a transaction', async () => {
    const { service, calls, connection } = harness({ lastActivityAgoMs: 2 * MINUTE });
    const result = await service.authenticate(generateSessionToken(), {});
    assert.equal(result.ok, true);
    assert.equal(calls.connections, 1);
    assert.equal(calls.transactions, 0);
    assert.deepEqual(calls.touches, [{ sessionId: 's1', userId: 'u1' }]);
    assert.equal(calls.touchConnection, connection);
  });

  it('does not write when activity was recorded within the interval', async () => {
    const { service, calls } = harness({ lastActivityAgoMs: 10 * 1000 });
    assert.equal((await service.authenticate(generateSessionToken(), {})).ok, true);
    assert.equal(calls.connections, 1);
    assert.equal(calls.touches.length, 0);
  });

  it('rejects the request when the session was revoked between the read and the touch', async () => {
    const { service } = harness({ lastActivityAgoMs: 2 * MINUTE, touchResult: false });
    assert.deepEqual(await service.authenticate(generateSessionToken(), {}), {
      ok: false,
      reason: 'SESSION_REVOKED',
    });
  });
});
