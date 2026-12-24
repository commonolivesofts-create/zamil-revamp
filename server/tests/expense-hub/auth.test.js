// The Zamil session is the only session: who may enter, what /me says, permission guards and
// business-unit scope.
import request from 'supertest';
import { CSRF_HEADER } from '../../src/middleware/csrf.js';
import { PERMISSIONS } from '../../src/modules/expense-hub/shared/index.js';
import { meResponseSchema, prerequisitesResponseSchema } from './support/responses.js';
import { describe, expect, it } from './support/spec.js';
import { H, seededApp, signedIn } from './support/test-utils.js';

const me = async (app, personNumber) =>
  meResponseSchema.parse(
    (await (await signedIn(app, personNumber)).get('/api/v1/me').expect(200)).body,
  );

describe('who may enter', () => {
  it('answers /me with the profile, functions and permissions, and 401 without a session', async () => {
    const { app } = await seededApp();
    const anon = await request(app).get('/api/v1/me').expect(401);
    expect(anon.body.error.code).toBe('UNAUTHENTICATED');
    const ahmed = await me(app, '1011');
    expect(ahmed.user).toMatchObject({
      personNumber: '1011',
      fullName: 'Ahmed Al-Subaie',
      businessUnit: 'AAP',
    });
    expect(ahmed.capabilities).toEqual(['EMPLOYEE']);
    expect(ahmed.permissions).toEqual([PERMISSIONS.HUB_VIEW]);
    expect(ahmed.businessUnits).toEqual([]);

    const accountant = await me(app, '1005');
    expect(accountant.capabilities).toEqual(['EMPLOYEE', 'ACCOUNTANT']);
    expect(accountant.roles).toEqual(
      expect.arrayContaining([
        { role: 'ACCOUNTANT', businessUnit: 'AAP', isBackup: false },
        { role: 'ACCOUNTANT', businessUnit: 'PKG', isBackup: true },
      ]),
    );

    const admin = await me(app, '1009');
    expect(admin.permissions).toEqual(
      expect.arrayContaining([PERMISSIONS.SETUP_MANAGE, PERMISSIONS.INTEGRATIONS_RUN]),
    );
    expect(admin.permissions).not.toContain(PERMISSIONS.PAYABLES_MANAGE);
    expect(admin.businessUnits).toEqual(['AAP', 'PKG', 'APP']);
  });

  it('has no sign-in routes of its own', async () => {
    const { app } = await seededApp();
    const agent = await signedIn(app, '1009');
    for (const path of ['/auth/login', '/auth/dev-login', '/auth/sso', '/auth/logout']) {
      const res = await agent.post(`/api/v1${path}`).send({}).expect(404);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
  });

  it('refuses inactive and unknown employees with a reason', async () => {
    const { app, data } = await seededApp();
    for (const number of ['1017', '999999']) {
      const res = await (await signedIn(app, number)).get('/api/v1/me').expect(403);
      expect(res.body.error).toMatchObject({ details: { reason: 'NO_PROFILE' } });
    }
    const agent = await signedIn(app, '1011');
    await agent.get('/api/v1/me').expect(200);
    await data.withTransaction(async (r) => {
      const e = await r.employees.getByPersonNumber('1011');
      await r.employees.upsert({ ...e, active: 'N' });
    });
    await agent.get('/api/v1/me').expect(403);
  });

  it('requires the CSRF token on every write', async () => {
    const { app } = await seededApp();
    const agent = await signedIn(app, '1011');
    await agent.post('/api/v1/reports').set(CSRF_HEADER, 'wrong').send({}).expect(403);
  });
});

describe('dev tools', () => {
  it('are absent when switched off and need a permission when on', async () => {
    const off = await seededApp({ config: { devTools: false } });
    await (await signedIn(off.app, '1009')).get('/api/v1/dev/mail').expect(404);
    const { app } = await seededApp();
    await (await signedIn(app, '1009')).get('/api/v1/dev/mail').expect(200);
    const employee = await signedIn(app, '1011');
    await employee.get('/api/v1/dev/mail').expect(403);
    await employee.get('/api/v1/dev/fusion').expect(403);
  });
});

describe('prerequisites on /me (FR-SET-02, FR-POL-06)', () => {
  it.each([
    ['1011', true, []],
    ['1014', false, ['PAYEE']],
    ['1016', false, ['LINE_MANAGER']],
    ['1001', true, []], // CEO: no supervisor needed (D-37)
  ])('person %s ok=%s failing=%j', async (personNumber, ok, failing) => {
    const { app } = await seededApp();
    const res = await (await signedIn(app, personNumber)).get('/api/v1/me').expect(200);
    const profile = meResponseSchema.parse(res.body);
    expect(profile.prerequisites.ok).toBe(ok);
    expect(profile.prerequisites.checks.filter((c) => !c.ok).map((c) => c.code)).toEqual(failing);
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
    const res = await acct.get('/api/v1/setup/prerequisites?bu=PKG').expect(200);
    expect(res.body.items.every((i) => i.businessUnit === 'PKG')).toBe(true);
    const bad = await acct.get('/api/v1/setup/prerequisites?bu=XYZ').expect(400);
    expect(bad.body.error.code).toBe('VALIDATION');
  });
});

describe('business-unit scope', () => {
  it('limits a Finance user to the BUs in their scope', async () => {
    const { app } = await seededApp();
    // 1005: ACCOUNTANT functions, scope AAP + APP + PKG; drop PKG and the report narrows.
    const admin = await signedIn(app, '1009');
    const scope = (await admin.get('/api/v1/setup/bu-scope').expect(200)).body.items;
    const pkg = scope.find((s) => s.personNumber === '1005' && s.businessUnit === 'PKG');
    await admin.delete(`/api/v1/setup/bu-scope/${pkg.scopeId}`).set(H).expect(200);

    const acct = await signedIn(app, '1005');
    const profile = meResponseSchema.parse((await acct.get('/api/v1/me').expect(200)).body);
    expect(profile.businessUnits).toEqual(['AAP', 'APP']);
    const res = await acct.get('/api/v1/setup/prerequisites').expect(200);
    expect(res.body.items.every((i) => i.businessUnit !== 'PKG')).toBe(true);
  });

  it('cannot be changed for yourself, and needs SETUP:MANAGE', async () => {
    const { app, data } = await seededApp();
    const ids = await data.read(async (r) => ({
      admin: (await r.employees.getByPersonNumber('1009')).personId,
      employee: (await r.employees.getByPersonNumber('1011')).personId,
    }));
    const admin = await signedIn(app, '1009');
    const self = await admin
      .post('/api/v1/setup/bu-scope')
      .set(H)
      .send({ personId: ids.admin, businessUnit: 'AAP' })
      .expect(403);
    expect(self.body.error.code).toBe('SOD_VIOLATION');
    await admin
      .post('/api/v1/setup/bu-scope')
      .set(H)
      .send({ personId: ids.employee, businessUnit: 'AAP' })
      .expect(201);
    const dup = await admin
      .post('/api/v1/setup/bu-scope')
      .set(H)
      .send({ personId: ids.employee, businessUnit: 'AAP' })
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
