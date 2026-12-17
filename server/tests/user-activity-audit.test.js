import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import {
  createUserActivityAuditService,
  parseUserAgent,
  serializeAuditJson,
} from '../src/modules/audit/userActivityAudit.service.js';
import { createUserActivityAuditRouter } from '../src/modules/audit/userActivityAudit.routes.js';
import { createActivityAuditMiddleware } from '../src/middleware/activityAudit.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

describe('Centralized User Activity Audit', () => {
  it('redacts sensitive fields and produces valid JSON for CLOB columns', () => {
    const json = serializeAuditJson({
      username: 'alice',
      password: 'SecretPassword!',
      token: 'raw-session-token',
      nested: { csrfToken: 'csrf-123', department: 'HR' },
    });
    const parsed = JSON.parse(json);
    assert.equal(parsed.username, 'alice');
    assert.equal(parsed.password, undefined);
    assert.equal(parsed.token, undefined);
    assert.equal(parsed.nested.csrfToken, undefined);
    assert.equal(parsed.nested.department, 'HR');
  });

  it('parses browser, OS, and device type from user-agent', () => {
    const info = parseUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
    );
    assert.equal(info.browserName, 'Chrome');
    assert.equal(info.operatingSystem, 'Windows');
    assert.equal(info.deviceType, 'Desktop');
  });

  it('records activities, supports filtering/pagination, and enforces read-only & permission checks', async () => {
    const rows = [];
    const repo = {
      async insertActivityAudit(_conn, entry) {
        rows.push({
          auditId: rows.length + 1,
          ...entry,
          createdAt: new Date(),
        });
      },
      async queryActivityAudits(_conn, filters) {
        let filtered = [...rows];
        if (filters.userId) {
          filtered = filtered.filter((r) => String(r.userId) === String(filters.userId));
        }
        if (filters.employeeNumber) {
          filtered = filtered.filter((r) => r.employeeNumber === filters.employeeNumber);
        }
        if (filters.username) {
          filtered = filtered.filter((r) => r.username === filters.username);
        }
        if (filters.eventCategory) {
          filtered = filtered.filter((r) => r.eventCategory === filters.eventCategory);
        }
        const page = Number(filters.page) || 1;
        const pageSize = Number(filters.pageSize) || 25;
        return {
          items: filtered.slice((page - 1) * pageSize, page * pageSize),
          pagination: {
            page,
            pageSize,
            total: filtered.length,
            totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
          },
        };
      },
      async listAuditEmployees() {
        return [
          { employeeNumber: '9001', fullName: 'Alice Employee', username: 'alice' },
          { employeeNumber: '9002', fullName: 'Bob Employee', username: 'bob' },
        ];
      },
    };

    const auditService = createUserActivityAuditService({
      repo,
      withConnection: async (_p, fn) => fn({}),
      withTransaction: async (_p, fn) => fn({}),
    });

    await auditService.logActivity({
      userId: '1001',
      employeeNumber: '9001',
      username: 'alice',
      eventCategory: 'AUTHENTICATION',
      actionType: 'LOGIN_SUCCESS',
      status: 'SUCCESS',
    });

    await auditService.logActivity({
      userId: '1001',
      employeeNumber: '9001',
      username: 'alice',
      sessionId: 'sess-1',
      eventCategory: 'SESSION',
      actionType: 'LOGOUT',
      sessionDurationSeconds: 120,
      status: 'SUCCESS',
    });

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.auth = {
        userId: req.header('x-user-id') || '1001',
        employeeNumber: req.header('x-emp-no') || '9001',
        username: 'alice',
        sessionId: 'sess-1',
      };
      next();
    });
    app.use(createActivityAuditMiddleware({ auditService }));

    app.post('/api/v1/hr/requisitions/:id/approve', (req, res) => {
      res.json({ ok: true });
    });

    const requirePermission = (resourceKey, actionCode) => (req, res, next) => {
      if (
        req.header('x-has-audit-perm') === 'true' &&
        resourceKey === 'SECURITY_ADMINISTRATION.SECURITY_AUDIT' &&
        actionCode === 'VIEW'
      ) {
        return next();
      }
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN' } });
    };

    app.use(
      '/api/v1/audit',
      createUserActivityAuditRouter({
        authenticate: (_req, _res, next) => next(),
        requirePermission,
        auditService,
      }),
    );
    app.use(errorHandler);

    // Trigger HR approval activity
    const approveRes = await request(app)
      .post('/api/v1/hr/requisitions/42/approve')
      .send({ comment: 'Approved' });
    assert.equal(approveRes.status, 200);
    assert.equal(rows.length, 3);
    assert.equal(rows[2].actionType, 'APPROVE');
    assert.equal(rows[2].recordId, '42');

    // Unauthorized user (including unlock-only user 2172 without audit perm) is denied
    const deniedRes = await request(app)
      .get('/api/v1/audit/activities')
      .set('x-user-id', '300000004800434')
      .set('x-emp-no', '2172');
    assert.equal(deniedRes.status, 403);

    // Another employee's activity must never leak to a non-Super Administrator.
    await auditService.logActivity({
      userId: '2002',
      employeeNumber: '9002',
      username: 'bob',
      eventCategory: 'AUTHENTICATION',
      actionType: 'LOGIN_SUCCESS',
      status: 'SUCCESS',
    });

    // Authorized non-Super Administrator only sees their own rows and cannot widen via query params.
    const okRes = await request(app)
      .get('/api/v1/audit/activities?eventCategory=SESSION')
      .set('x-has-audit-perm', 'true');
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.data.scope, 'SELF');
    assert.equal(okRes.body.data.items.length, 1);
    assert.equal(okRes.body.data.items[0].actionType, 'LOGOUT');

    const scopedRes = await request(app)
      .get('/api/v1/audit/activities?username=bob&userId=2002&employeeNumber=9002')
      .set('x-has-audit-perm', 'true');
    assert.equal(scopedRes.status, 200);
    assert.equal(scopedRes.body.data.scope, 'SELF');
    assert.equal(scopedRes.body.data.pagination.total, 3);
    assert.ok(scopedRes.body.data.items.every((item) => item.username === 'alice'));

    const selfEmployeesRes = await request(app)
      .get('/api/v1/audit/employees')
      .set('x-has-audit-perm', 'true');
    assert.equal(selfEmployeesRes.status, 200);
    assert.deepEqual(selfEmployeesRes.body.data.items, []);

    // Only the Super Administrator sees every user and the employee filter list.
    const superRes = await request(app)
      .get('/api/v1/audit/activities')
      .set('x-has-audit-perm', 'true')
      .set('x-user-id', '300000004800434')
      .set('x-emp-no', '2172');
    assert.equal(superRes.status, 200);
    assert.equal(superRes.body.data.scope, 'ALL');
    assert.equal(superRes.body.data.pagination.total, 4);

    const superEmployeesRes = await request(app)
      .get('/api/v1/audit/employees')
      .set('x-has-audit-perm', 'true')
      .set('x-emp-no', '2172');
    assert.equal(superEmployeesRes.status, 200);
    assert.equal(superEmployeesRes.body.data.items.length, 2);

    // Audit records cannot be modified or deleted
    const delRes = await request(app).delete('/api/v1/audit/activities/1');
    assert.equal(delRes.status, 404);
  });
});
