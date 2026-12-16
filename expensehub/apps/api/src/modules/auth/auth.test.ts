// API §2 / TRD §5: sign-in (Zamil SSO, dev quick-login), session cookie, permissions, 401/403.
// Local passwords were removed on 2026-12-16 (supersedes D-58).
import { PERMISSIONS, meResponseSchema, prerequisitesResponseSchema } from '@expensehub/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { SESSION_COOKIE } from '../../auth/session';
import { seededApp, signedIn, testClock } from '../../test-utils';

const H = { 'X-Requested-With': 'ExpenseHub' };

function login(app: Parameters<typeof request>[0], personNumber: string) {
  return request(app).post('/api/v1/auth/dev-login').set(H).send({ personNumber });
}

function sessionCookie(res: request.Response): string {
  const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  const cookie = cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!cookie) throw new Error('no session cookie');
  return cookie;
}

describe('sign-in', () => {
  it('signs in a demo user and sets a hardened cookie', async () => {
    const { app } = await seededApp();
    const res = await login(app, '1011').expect(200);
    const me = meResponseSchema.parse(res.body);
    expect(me.user).toMatchObject({
      personNumber: '1011',
      fullName: 'Ahmed Al-Subaie',
      businessUnit: 'IPP',
    });
    expect(me.capabilities).toEqual(['EMPLOYEE']);
    expect(me.permissions).toEqual([PERMISSIONS.HUB_VIEW]);
    expect(me.businessUnits).toEqual([]);
    const cookie = sessionCookie(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).not.toMatch(/Secure/i); // only in production
  });

  it('has no password sign-in or password-link routes', async () => {
    const { app } = await seededApp();
    for (const path of ['/auth/login', '/auth/password/request', '/auth/password/reset']) {
      const res = await request(app).post(`/api/v1${path}`).set(H).send({}).expect(404);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
  });

  it('refuses the inactive employee 1017 (no user) and validates input', async () => {
    const { app } = await seededApp();
    await login(app, '1017').expect(404);
    const bad = await request(app).post('/api/v1/auth/dev-login').set(H).send({}).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION');
  });

  it('requires the CSRF header like every mutating request', async () => {
    const { app } = await seededApp();
    await request(app).post('/api/v1/auth/dev-login').send({ personNumber: '1011' }).expect(403);
  });
});

describe('session (TRD §5)', () => {
  it('answers /auth/me for a signed-in user and 401 otherwise', async () => {
    const { app } = await seededApp();
    const anon = await request(app).get('/api/v1/auth/me').expect(401);
    expect(anon.body.error.code).toBe('UNAUTHENTICATED');
    const agent = await signedIn(app, '1005');
    const me = meResponseSchema.parse((await agent.get('/api/v1/auth/me').expect(200)).body);
    expect(me.capabilities).toEqual(['EMPLOYEE', 'ACCOUNTANT']);
    expect(me.roles).toEqual(
      expect.arrayContaining([
        { role: 'ACCOUNTANT', businessUnit: 'IPP', isBackup: false },
        { role: 'ACCOUNTANT', businessUnit: 'FPP', isBackup: true },
      ]),
    );
  });

  it('ignores a tampered cookie', async () => {
    const { app } = await seededApp();
    const cookie = sessionCookie(await login(app, '1011'));
    const tampered = cookie.replace(/=([^.]+)\./, '=$1x.');
    await request(app).get('/api/v1/auth/me').set('Cookie', tampered).expect(401);
  });

  it('expires after 30 minutes idle, slides on activity, ends at 8 hours', async () => {
    const t = testClock();
    const { app } = await seededApp({ clock: t.clock });
    const agent = await signedIn(app, '1011');

    // Active every 20 minutes → stays signed in (sliding refresh)…
    for (let i = 0; i < 23; i += 1) {
      t.advance(20 * 60_000);
      await agent.get('/api/v1/auth/me').expect(200);
    }
    // …until the 8-hour absolute limit.
    t.advance(20 * 60_000);
    await agent.get('/api/v1/auth/me').expect(401);

    const idle = await signedIn(app, '1012');
    t.advance(31 * 60_000);
    await idle.get('/api/v1/auth/me').expect(401);
  });

  it('signs out on logout', async () => {
    const { app } = await seededApp();
    const agent = await signedIn(app, '1011');
    await agent.post('/api/v1/auth/logout').set(H).expect(200);
    await agent.get('/api/v1/auth/me').expect(401);
  });

  it('ends the session when the user is deactivated', async () => {
    const { app, data } = await seededApp();
    const agent = await signedIn(app, '1011');
    await data.withTransaction(async (r) => {
      const e = await r.employees.getByPersonNumber('1011');
      await r.employees.upsert({ ...e!, active: 'N' });
    });
    await agent.get('/api/v1/auth/me').expect(401);
  });
});

describe('prerequisites on /auth/me (FR-SET-02, FR-POL-06)', () => {
  it.each([
    ['1011', true, []],
    ['1014', false, ['PAYEE']],
    ['1016', false, ['LINE_MANAGER']],
    ['1001', true, []], // CEO: no supervisor needed (D-37)
  ])('person %s ok=%s failing=%j', async (personNumber, ok, failing) => {
    const { app } = await seededApp();
    const res = await login(app, personNumber).expect(200);
    const me = meResponseSchema.parse(res.body);
    expect(me.prerequisites.ok).toBe(ok);
    expect(me.prerequisites.checks.filter((c) => !c.ok).map((c) => c.code)).toEqual(failing);
  });
});

describe('dev quick-login (D-33)', () => {
  it("lists the 16 demo users and gives a persona its roles' permissions", async () => {
    const { app } = await seededApp();
    const users = await request(app).get('/api/v1/auth/dev-users').expect(200);
    expect(users.body.users).toHaveLength(16);
    expect(users.body.password).toBeUndefined();
    const res = await request(app)
      .post('/api/v1/auth/dev-login')
      .set(H)
      .send({ personNumber: '1009' })
      .expect(200);
    const me = meResponseSchema.parse(res.body);
    expect(me.permissions).toEqual(
      expect.arrayContaining([PERMISSIONS.SETUP_MANAGE, PERMISSIONS.INTEGRATIONS_RUN]),
    );
    expect(me.permissions).not.toContain(PERMISSIONS.PAYABLES_MANAGE);
    expect(me.businessUnits).toEqual(['IPP', 'FPP', 'APP']);
    expect(me.dev.quickLogin).toBe(true);
  });

  it('does not exist when disabled', async () => {
    const { app } = await seededApp({ env: { DEV_QUICK_LOGIN: 'false' } });
    await request(app).get('/api/v1/auth/dev-users').expect(404);
    await request(app)
      .post('/api/v1/auth/dev-login')
      .set(H)
      .send({ personNumber: '1009' })
      .expect(404);
    await request(app).get('/api/v1/dev/mail').expect(404);
  });
});

describe('permission guards — GET /setup/prerequisites (FR-SET-02)', () => {
  it('401 when signed out, 403 for an employee', async () => {
    const { app } = await seededApp();
    await request(app).get('/api/v1/setup/prerequisites').expect(401);
    const employee = await signedIn(app, '1011');
    const res = await employee.get('/api/v1/setup/prerequisites').expect(403);
    expect(res.body.error).toMatchObject({
      code: 'FORBIDDEN',
      details: { reason: 'MISSING_PERMISSION', required: [PERMISSIONS.PREREQUISITES_VIEW] },
    });
  });

  it('shows the admin every BU and failing employees only on request', async () => {
    const { app } = await seededApp();
    const admin = await signedIn(app, '1009');
    const all = prerequisitesResponseSchema.parse(
      (await admin.get('/api/v1/setup/prerequisites').expect(200)).body,
    );
    expect(all.items).toHaveLength(16);
    const failing = prerequisitesResponseSchema.parse(
      (await admin.get('/api/v1/setup/prerequisites?failingOnly=true').expect(200)).body,
    );
    expect(failing.items.map((i) => i.personNumber)).toEqual(['1014', '1016']);
  });

  it('limits a Finance user to their business units', async () => {
    const { app } = await seededApp();
    // 1006's business-unit scope is every BU; ?bu narrows it.
    const acct = await signedIn(app, '1006');
    const res = await acct.get('/api/v1/setup/prerequisites?bu=FPP').expect(200);
    expect(res.body.items.every((i: { businessUnit: string }) => i.businessUnit === 'FPP')).toBe(
      true,
    );
    const bad = await acct.get('/api/v1/setup/prerequisites?bu=XYZ').expect(400);
    expect(bad.body.error.code).toBe('VALIDATION');
  });
});

describe('business-unit scope', () => {
  it('limits a Finance user to the BUs in their scope', async () => {
    const { app } = await seededApp();
    // 1005: ACCOUNTANT functions, scope IPP + APP + FPP; drop FPP and the report narrows.
    const admin = await signedIn(app, '1009');
    const scope = (await admin.get('/api/v1/setup/bu-scope').expect(200)).body.items as {
      scopeId: number;
      personNumber: string;
      businessUnit: string | null;
    }[];
    const fpp = scope.find((s) => s.personNumber === '1005' && s.businessUnit === 'FPP')!;
    await admin.delete(`/api/v1/setup/bu-scope/${fpp.scopeId}`).set(H).expect(200);

    const acct = await signedIn(app, '1005');
    const me = meResponseSchema.parse((await acct.get('/api/v1/auth/me').expect(200)).body);
    expect(me.businessUnits).toEqual(['IPP', 'APP']);
    const res = await acct.get('/api/v1/setup/prerequisites').expect(200);
    expect(res.body.items.every((i: { businessUnit: string }) => i.businessUnit !== 'FPP')).toBe(
      true,
    );
  });

  it('cannot be changed for yourself, and needs SETUP:MANAGE', async () => {
    const { app, data } = await seededApp();
    const ids = await data.read(async (r) => ({
      admin: (await r.employees.getByPersonNumber('1009'))!.personId,
      employee: (await r.employees.getByPersonNumber('1011'))!.personId,
    }));
    const admin = await signedIn(app, '1009');
    const self = await admin
      .post('/api/v1/setup/bu-scope')
      .set(H)
      .send({ personId: ids.admin, businessUnit: 'IPP' })
      .expect(403);
    expect(self.body.error.code).toBe('SOD_VIOLATION');
    await admin
      .post('/api/v1/setup/bu-scope')
      .set(H)
      .send({ personId: ids.employee, businessUnit: 'IPP' })
      .expect(201);
    const dup = await admin
      .post('/api/v1/setup/bu-scope')
      .set(H)
      .send({ personId: ids.employee, businessUnit: 'IPP' })
      .expect(400);
    expect(dup.body.error.code).toBe('VALIDATION');

    const acct = await signedIn(app, '1005');
    await acct
      .post('/api/v1/setup/bu-scope')
      .set(H)
      .send({ personId: ids.employee, businessUnit: 'APP' })
      .expect(403);
  });
});
