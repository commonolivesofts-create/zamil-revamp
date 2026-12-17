import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { createAuthService } from '../src/modules/auth/auth.service.js';
import { createAccountLockoutService } from '../src/modules/auth/accountLockout.service.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { createAuthRouter } from '../src/modules/auth/auth.routes.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

function createInMemoryStore() {
  const users = new Map();
  const securityStatus = new Map();
  const activityAudit = [];
  const securityAudit = [];
  const locks = new Map();

  async function acquireLock(userId) {
    while (locks.get(userId)) {
      await locks.get(userId);
    }
    let release;
    const promise = new Promise((resolve) => {
      release = resolve;
    });
    locks.set(userId, promise);
    return () => {
      locks.delete(userId);
      release();
    };
  }

  const securityStatusRepository = {
    async recordFailedAttempt(
      _conn,
      { userId, employeeNumber, username, maxFailures = 5, lockReason },
    ) {
      const release = await acquireLock(userId);
      try {
        let row = securityStatus.get(userId);
        if (!row) {
          row = {
            userId,
            employeeNumber,
            username,
            failedLoginAttempts: 0,
            isLocked: 'N',
            lastFailedLoginAt: null,
            lastSuccessfulLoginAt: null,
            lockedAt: null,
            lockReason: null,
            unlockedAt: null,
            unlockedBy: null,
            unlockReason: null,
            updatedAt: new Date(),
          };
          securityStatus.set(userId, row);
        }
        if (row.isLocked === 'Y') return null;

        const nextAttempts = Math.min(row.failedLoginAttempts + 1, maxFailures);
        const locked = nextAttempts >= maxFailures;
        row.failedLoginAttempts = nextAttempts;
        row.lastFailedLoginAt = new Date();
        row.updatedAt = new Date();
        if (locked) {
          row.isLocked = 'Y';
          row.lockedAt = new Date();
          row.lockReason = lockReason || 'Account locked after 5 consecutive failed login attempts';
        }
        return { failedAttempts: nextAttempts, locked };
      } finally {
        release();
      }
    },

    async recordSuccessfulLogin(_conn, { userId, employeeNumber, username }) {
      let row = securityStatus.get(userId);
      if (!row) {
        row = {
          userId,
          employeeNumber,
          username,
          failedLoginAttempts: 0,
          isLocked: 'N',
          lastFailedLoginAt: null,
          lastSuccessfulLoginAt: new Date(),
          lockedAt: null,
          lockReason: null,
          unlockedAt: null,
          unlockedBy: null,
          unlockReason: null,
          updatedAt: new Date(),
        };
        securityStatus.set(userId, row);
      } else if (row.isLocked === 'N') {
        row.failedLoginAttempts = 0;
        row.lastSuccessfulLoginAt = new Date();
        row.updatedAt = new Date();
      }
    },

    async findEmployeeNumberByUserId() {
      return null;
    },

    async listLockedAccounts() {
      return [...securityStatus.values()].filter((r) => r.isLocked === 'Y');
    },

    async unlockAccount(_conn, { userId, unlockedBy, unlockReason }) {
      const row = securityStatus.get(userId);
      if (!row || row.isLocked !== 'Y') return false;
      row.isLocked = 'N';
      row.failedLoginAttempts = 0;
      row.unlockedAt = new Date();
      row.unlockedBy = unlockedBy;
      row.unlockReason = unlockReason;
      row.updatedAt = new Date();
      return true;
    },

    async recordUserActivityAudit(_conn, entry) {
      activityAudit.push({ ...entry, createdAt: new Date() });
    },
  };

  const authRepository = {
    async findLoginCandidates(_conn, username) {
      const user = [...users.values()].find(
        (u) => u.username.toLowerCase() === username.trim().toLowerCase(),
      );
      if (!user) return [];
      const uss = securityStatus.get(user.userId);
      return [
        {
          employeeNumber: user.employeeNumber,
          employee: {
            username: user.username,
            fullName: user.fullName,
            email: `${user.username}@example.com`,
            jobTitle: 'Engineer',
            department: 'IT',
            currentEmployeeFlag: 'Y',
            terminationStatus: 'NONE',
            employeeRowCount: 1,
          },
          account: {
            userId: user.userId,
            passwordHash: user.passwordHash,
            passwordChangedAt: new Date(),
            accountStatus: 'ACTIVE',
            failedLoginAttempts: user.failedLoginAttempts,
            lockedUntil: null,
            ussIsLocked: uss?.isLocked ?? 'N',
            ussFailedAttempts: uss?.failedLoginAttempts ?? 0,
            employeeNumber: user.employeeNumber,
            mfaEnrolled: false,
            isPrivilegedRoleMember: false,
            hasSecurityAdministration: false,
          },
          dbNow: new Date(),
        },
      ];
    },
    async recordFailedAttempt(_conn, { userId, maxFailures }) {
      const user = users.get(userId);
      if (!user) return null;
      user.failedLoginAttempts = Math.min(user.failedLoginAttempts + 1, maxFailures);
      return {
        failedAttempts: user.failedLoginAttempts,
        locked: user.failedLoginAttempts >= maxFailures,
      };
    },
    async resetFailedAttempts(_conn, userId) {
      const user = users.get(userId);
      if (user) user.failedLoginAttempts = 0;
    },
    async recordLoginSuccess(_conn, userId) {
      const user = users.get(userId);
      const uss = securityStatus.get(userId);
      if (!user || uss?.isLocked === 'Y') return false;
      user.failedLoginAttempts = 0;
      return true;
    },
  };

  const sessionRepository = {
    async revokeSessionByTokenHash() {},
    async insertSession() {
      return {
        sessionId: 'sess-1',
        expiresAt: new Date(Date.now() + 3600_000),
        idleTimeoutMs: 1800_000,
      };
    },
  };

  const auditService = {
    async record() {},
    async recordIndependently(entry) {
      securityAudit.push(entry);
    },
  };

  const withConnection = async (_pool, fn) => fn({});
  const withTransaction = async (_pool, fn) => fn({});

  return {
    users,
    securityStatus,
    activityAudit,
    securityAudit,
    securityStatusRepository,
    authRepository,
    sessionRepository,
    auditService,
    withConnection,
    withTransaction,
  };
}

const TEST_ARGON2_COST = { memoryKiB: 65536, passes: 3, parallelism: 1 };

describe('Account Lockout & Restricted Unlock System', () => {
  it('Scenarios 1-4: 4 failed attempts do not lock; 5th locks only that user; locked user cannot login with correct password; other user unaffected', async () => {
    const store = createInMemoryStore();
    const validHash = await hashPassword('CorrectPass123!', TEST_ARGON2_COST);
    store.users.set('1001', {
      userId: '1001',
      employeeNumber: '9001',
      username: 'alice.user',
      fullName: 'Alice User',
      passwordHash: validHash,
      failedLoginAttempts: 0,
    });
    store.users.set('1002', {
      userId: '1002',
      employeeNumber: '9002',
      username: 'bob.user',
      fullName: 'Bob User',
      passwordHash: validHash,
      failedLoginAttempts: 0,
    });

    const authService = createAuthService({
      authRepository: store.authRepository,
      securityStatusRepository: store.securityStatusRepository,
      sessionRepository: store.sessionRepository,
      auditService: store.auditService,
      withConnection: store.withConnection,
      withTransaction: store.withTransaction,
      argon2Cost: TEST_ARGON2_COST,
      adminMfaRequired: false,
    });

    const ctx = { requestId: 'req-1', ipAddress: '127.0.0.1', userAgent: 'node-test' };

    // Scenario 1: First 4 incorrect attempts do not lock
    for (let i = 1; i <= 4; i++) {
      await assert.rejects(() =>
        authService.login({ username: 'alice.user', password: 'WrongPassword!' }, ctx),
      );
      const uss = store.securityStatus.get('1001');
      assert.equal(uss.failedLoginAttempts, i);
      assert.equal(uss.isLocked, 'N');
    }

    // Scenario 2: 5th incorrect attempt locks only Alice
    await assert.rejects(() =>
      authService.login({ username: 'alice.user', password: 'WrongPassword!' }, ctx),
    );
    const aliceUss = store.securityStatus.get('1001');
    assert.equal(aliceUss.failedLoginAttempts, 5);
    assert.equal(aliceUss.isLocked, 'Y');
    assert.ok(aliceUss.lockedAt instanceof Date);
    assert.ok(aliceUss.lockReason);

    // Scenario 3: Correct password cannot log in while locked
    await assert.rejects(() =>
      authService.login({ username: 'alice.user', password: 'CorrectPass123!' }, ctx),
    );

    // Scenario 4: Another user's login remains unaffected
    const bobSession = await authService.login(
      { username: 'bob.user', password: 'CorrectPass123!' },
      ctx,
    );
    assert.equal(bobSession.kind, 'SESSION');
    assert.equal(bobSession.user.id, '1002');
  });

  it('Scenarios 5-10: Only 2172, 2444, 2493 can unlock; others and direct API calls are denied; unlock resets attempts and audits', async () => {
    const store = createInMemoryStore();
    store.securityStatus.set('1001', {
      userId: '1001',
      employeeNumber: '9001',
      username: 'alice.user',
      failedLoginAttempts: 5,
      isLocked: 'Y',
      lockedAt: new Date(),
      lockReason: '5 consecutive failed login attempts',
      updatedAt: new Date(),
    });

    const lockoutService = createAccountLockoutService({
      securityStatusRepository: store.securityStatusRepository,
      authRepository: store.authRepository,
      withConnection: store.withConnection,
      withTransaction: store.withTransaction,
    });

    // Build Express app with auth router to test direct API/URL access
    const app = express();
    app.use(express.json());
    const authenticate = (req, _res, next) => {
      req.auth = { userId: req.header('x-test-user-id') };
      next();
    };
    const router = createAuthRouter({
      authService: {},
      sessionService: {},
      mfaService: null,
      auditService: store.auditService,
      recoveryService: {},
      authenticate,
      authConfig: {
        cookie: { name: 'sid' },
        mfa: { cookieName: 'mfa' },
        loginRateLimit: { windowMs: 60000, max: 100 },
      },
      profileImageService: {},
      accountLockoutService: lockoutService,
    });
    // Bypass CSRF for unit test of route authorization
    app.use(
      '/api/v1/auth',
      (req, _res, next) => {
        req.cookies = {};
        next();
      },
      router,
    );
    app.use(errorHandler);

    // Scenario 8 & 9: Unauthorized user (e.g. 999999) is denied on both list and unlock
    const deniedList = await request(app)
      .get('/api/v1/auth/lockouts')
      .set('x-test-user-id', '999999');
    assert.equal(deniedList.status, 403);

    await assert.rejects(
      () =>
        lockoutService.unlockAccount({
          targetUserId: '1001',
          actorUserId: '999999',
          reason: 'Unauthorized attempt',
        }),
      (err) => err.statusCode === 403,
    );

    // Scenarios 5, 6, 7, 10: Authorized users 2172 (300000004800434), 2444 (300000004800408), 2493 (300000004802271)
    const authorizedIds = ['300000004800434', '300000004800408', '300000004802271'];
    for (const actorId of authorizedIds) {
      // Re-lock for each authorized user test
      const row = store.securityStatus.get('1001');
      row.isLocked = 'Y';
      row.failedLoginAttempts = 5;

      const listRes = await request(app)
        .get('/api/v1/auth/lockouts')
        .set('x-test-user-id', actorId);
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.success, true);
      assert.equal(listRes.body.data.items.length, 1);

      const result = await lockoutService.unlockAccount({
        targetUserId: '1001',
        actorUserId: actorId,
        reason: `Verified by ${actorId}`,
        context: { ipAddress: '127.0.0.1', userAgent: 'node-test' },
      });
      assert.deepEqual(result, { unlocked: true, userId: '1001' });
      assert.equal(row.isLocked, 'N');
      assert.equal(row.failedLoginAttempts, 0);
      assert.equal(row.unlockedBy, actorId);
      assert.equal(row.unlockReason, `Verified by ${actorId}`);
      assert.ok(row.unlockedAt instanceof Date);
    }

    assert.equal(store.activityAudit.length, 3);
    assert.equal(store.activityAudit[0].activityType, 'ACCOUNT_UNLOCKED');
  });

  it('Scenario 11: Concurrent failed login attempts cannot exceed 5 attempts', async () => {
    const store = createInMemoryStore();
    const validHash = await hashPassword('CorrectPass123!', TEST_ARGON2_COST);
    store.users.set('1003', {
      userId: '1003',
      employeeNumber: '9003',
      username: 'charlie.user',
      fullName: 'Charlie User',
      passwordHash: validHash,
      failedLoginAttempts: 0,
    });

    const authService = createAuthService({
      authRepository: store.authRepository,
      securityStatusRepository: store.securityStatusRepository,
      sessionRepository: store.sessionRepository,
      auditService: store.auditService,
      withConnection: store.withConnection,
      withTransaction: store.withTransaction,
      argon2Cost: TEST_ARGON2_COST,
      adminMfaRequired: false,
    });

    const ctx = { requestId: 'req-concurrent', ipAddress: '127.0.0.1', userAgent: 'node-test' };
    await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        authService.login({ username: 'charlie.user', password: 'WrongPassword!' }, ctx),
      ),
    );

    const uss = store.securityStatus.get('1003');
    assert.equal(uss.failedLoginAttempts, 5);
    assert.equal(uss.isLocked, 'Y');
  });

  it('Exempts the 3 authorized unlockers (2172, 2444, 2493) from account lockout after 5+ failed attempts', async () => {
    const store = createInMemoryStore();
    const validHash = await hashPassword('CorrectPass123!', TEST_ARGON2_COST);
    store.users.set('300000004800434', {
      userId: '300000004800434',
      employeeNumber: '2172',
      username: 'unlocker.user',
      fullName: 'Authorized Unlocker',
      passwordHash: validHash,
      failedLoginAttempts: 0,
    });

    const authService = createAuthService({
      authRepository: store.authRepository,
      securityStatusRepository: store.securityStatusRepository,
      sessionRepository: store.sessionRepository,
      auditService: store.auditService,
      withConnection: store.withConnection,
      withTransaction: store.withTransaction,
      argon2Cost: TEST_ARGON2_COST,
      adminMfaRequired: false,
    });

    const ctx = { requestId: 'req-exempt', ipAddress: '127.0.0.1', userAgent: 'node-test' };
    for (let i = 0; i < 7; i++) {
      await assert.rejects(() =>
        authService.login({ username: 'unlocker.user', password: 'WrongPassword!' }, ctx),
      );
    }

    assert.equal(store.securityStatus.get('300000004800434'), undefined);

    const session = await authService.login(
      { username: 'unlocker.user', password: 'CorrectPass123!' },
      ctx,
    );
    assert.equal(session.kind, 'SESSION');
    assert.equal(session.user.id, '300000004800434');
  });
});
