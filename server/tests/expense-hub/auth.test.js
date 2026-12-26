// The Zamil session is the only session: who may enter, what /me says, permission guards and
// business-unit scope.
import request from 'supertest';
import { CSRF_HEADER } from '../../src/middleware/csrf.js';
import { PERMISSIONS } from '../../src/modules/expense-hub/shared/index.js';
import { grantRows, grantsOf } from './support/access.js';
import { describe, expect, it } from './support/spec.js';
import { seededApp, signedIn } from './support/test-utils.js';

const me = async (app, personNumber) =>
  (await (await signedIn(app, personNumber)).get('/api/v1/me').expect(200)).body;

describe('who may enter', () => {
  it('answers /me with the profile and permissions, and 401 without a session', async () => {
    const { app } = await seededApp();
    const anon = await request(app).get('/api/v1/me').expect(401);
    expect(anon.body.error.code).toBe('UNAUTHENTICATED');
    const ahmed = await me(app, '1011');
    expect(ahmed.user).toMatchObject({
      personNumber: '1011',
      fullName: 'Ahmed Al-Subaie',
      businessUnit: 'AAP',
    });
    const units = ['AAP', 'PKG', 'APP'];
    expect(ahmed.permissions).toEqual([PERMISSIONS.HUB_VIEW]);
    expect(ahmed.businessUnits).toEqual({ [PERMISSIONS.HUB_VIEW]: units });
    expect(Object.keys(ahmed).sort()).toEqual([
      'businessUnits',
      'devTools',
      'permissions',
      'prerequisites',
      'user',
    ]);

    // Each permission with its own business units.
    const accountant = await me(app, '1005');
    expect(accountant.permissions).toContain(PERMISSIONS.AUDIT_MANAGE);
    expect(accountant.businessUnits).toMatchObject({
      [PERMISSIONS.HUB_VIEW]: units,
      [PERMISSIONS.AUDIT_MANAGE]: ['AAP', 'APP'],
      [PERMISSIONS.CLAIMS_VIEW]: ['AAP', 'APP'],
    });

    const admin = await me(app, '1009');
    expect(admin.permissions).toEqual(
      expect.arrayContaining([PERMISSIONS.SETUP_MANAGE, PERMISSIONS.INTEGRATIONS_RUN]),
    );
    expect(admin.permissions).not.toContain(PERMISSIONS.PAYABLES_MANAGE);
    expect(admin.businessUnits[PERMISSIONS.PREREQUISITES_VIEW]).toEqual(units);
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
    ['1016', true, []], // no line manager: the approval workflow reports that
  ])('person %s ok=%s failing=%j', async (personNumber, ok, failing) => {
    const { app } = await seededApp();
    const profile = await me(app, personNumber);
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
    const all = (await admin.get('/api/v1/setup/prerequisites').expect(200)).body;
    expect(all.items).toHaveLength(16);
    const failing = (await admin.get('/api/v1/setup/prerequisites?failingOnly=true').expect(200))
      .body;
    expect(failing.items.map((i) => i.personNumber)).toEqual(['1014']);
  });

  it('narrows the list with ?bu, and refuses an unknown one', async () => {
    const { app } = await seededApp();
    const finance = await signedIn(app, '1007');
    const res = await finance.get('/api/v1/setup/prerequisites?bu=PKG').expect(200);
    expect(new Set(res.body.items.map((i) => i.businessUnit))).toEqual(new Set(['PKG']));
    const bad = await finance.get('/api/v1/setup/prerequisites?bu=XYZ').expect(400);
    expect(bad.body.error.code).toBe('VALIDATION');
  });
});

describe('business units of a role assignment', () => {
  it('limit each function to the units of its own permission', async () => {
    const P = PERMISSIONS;
    const { app } = await seededApp({
      grants: (who) =>
        who === '1012'
          ? [
              ...grantRows([P.HUB_VIEW, P.PREREQUISITES_VIEW], ['PKG']),
              ...grantRows([P.FINANCE_DASHBOARD_VIEW], ['APP', 'AAP']),
            ]
          : grantsOf(who),
    });
    const lama = await signedIn(app, '1012');
    const people = (await lama.get('/api/v1/setup/prerequisites').expect(200)).body.items;
    expect(people.length).toBeGreaterThan(0);
    expect(people.every((i) => i.businessUnit === 'PKG')).toBe(true);
    const other = await lama.get('/api/v1/setup/prerequisites?bu=AAP').expect(200);
    expect(other.body.items).toEqual([]);
    const dashboard = await lama.get('/api/v1/dashboards/finance').expect(200);
    expect(dashboard.body.businessUnits).toEqual(['AAP', 'APP']);
  });
});
