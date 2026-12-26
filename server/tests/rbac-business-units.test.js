import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';
import request from 'supertest';
import * as authorizationRepository from '../src/modules/access-control/authorization.repository.js';
import {
  coversBusinessUnits,
  parseBusinessUnits,
} from '../src/modules/access-control/businessUnits.js';
import * as rbacRepository from '../src/modules/access-control/rbac.repository.js';
import { createAuthStore, createTestApp } from './helpers/authFakes.js';
import { installRbac, signIn } from './helpers/rbacFakes.js';

// Business-unit limits of role assignments: the rules through the API (in-memory RBAC doubles),
// and the SQL's behaviour on a database that does not have the column yet (stub connection).

const BASE = '/api/v1/access-control';
const SEC = 'SECURITY_ADMINISTRATION';

describe('business-unit lists', () => {
  it('reads a stored list; no list, or one unlimited assignment, means every unit', () => {
    assert.equal(parseBusinessUnits(null), null);
    assert.deepEqual(parseBusinessUnits('PKG, AAP,PKG'), ['AAP', 'PKG']);
    assert.equal(parseBusinessUnits('AAP,*'), null);
    // A list that names nothing covers nothing: it must never read as "every unit".
    assert.deepEqual(parseBusinessUnits(','), []);
  });

  it('covers a unit only when it is held', () => {
    assert.equal(coversBusinessUnits(null, null), true);
    assert.equal(coversBusinessUnits(null, ['AAP']), true);
    assert.equal(coversBusinessUnits(['AAP', 'PKG'], ['PKG']), true);
    assert.equal(coversBusinessUnits(['AAP'], ['AAP', 'PKG']), false);
    assert.equal(coversBusinessUnits(['AAP', 'APP', 'PKG'], null), false);
  });
});

describe('business units of a role assignment', () => {
  let f;
  beforeEach(async () => {
    const store = createAuthStore();
    const rbac = installRbac(store, { syncPrivilegeFlags: true });
    const { roles } = rbac.seedSecurityCatalog();
    const expense = rbac.addModule('EXPENSE_HUB');
    const claims = rbac.addPermission(rbac.addResource(expense, 'CLAIMS'), 'VIEW');
    const orders = rbac.addPermission(
      rbac.addResource(rbac.addModule('PRODUCTION'), 'WORK_ORDERS'),
      'VIEW',
    );
    const account = (employeeNumber) => {
      store.addEmployee({ employeeNumber, username: `U${employeeNumber}` });
      return store.addUser(employeeNumber, { mfaEnrolledAt: store.now() });
    };
    const zaid = account('2172');
    const admin = account('3001');
    const user = account('4001');
    rbac.assign(zaid, roles.SUPER_ADMINISTRATOR);
    for (const [resource, action] of [
      ['USER_ROLES', 'VIEW'],
      ['USER_ROLES', 'ASSIGN'],
      ['USER_PERMISSION_OVERRIDES', 'GRANT'],
      ['ROLE_PERMISSIONS', 'GRANT'],
    ])
      rbac.grant(roles.ADMINISTRATOR, rbac.permission(SEC, resource, action));
    rbac.assign(admin, roles.ADMINISTRATOR);
    const accountant = rbac.addRole('ACCOUNTANT');
    rbac.grant(accountant, claims);
    const viewer = rbac.addRole('VIEWER');
    rbac.grant(viewer, orders);
    f = { store, rbac, claims, orders, zaid, admin, user, accountant, viewer };
    f.app = createTestApp(store);
    f.zaidSession = await signIn(store, zaid);
    f.adminSession = await signIn(store, admin);
  });

  const put = (path, session, body) =>
    request(f.app)
      .put(`${BASE}${path}`)
      .set('Cookie', session.cookie)
      .set('X-CSRF-Token', session.csrf)
      .send(body);
  const get = async (path) =>
    (await request(f.app).get(`${BASE}${path}`).set('Cookie', f.zaidSession.cookie)).body.data;
  const assign = (session, body, role = f.accountant, user = f.user) =>
    put(`/users/${user.userId}/roles/${role.roleId}`, session, body);
  const assertEscalation = (res) => {
    assert.equal(res.status, 403, JSON.stringify(res.body));
    assert.equal(res.body.error.code, 'PRIVILEGE_ESCALATION_FORBIDDEN');
  };

  it('saves, shows, changes and removes the limit', async () => {
    const saved = await assign(f.zaidSession, { businessUnits: ['PKG', 'AAP'] });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.data.businessUnits, ['PKG', 'AAP']);
    const event = f.store.auditEvents('RBAC_ROLE_ASSIGNED').at(-1);
    assert.deepEqual(JSON.parse(event.eventDetails).businessUnits, ['PKG', 'AAP']);
    const [effective] = await get(`/users/${f.user.userId}/effective-permissions`);
    assert.deepEqual(effective.businessUnits, ['AAP', 'PKG']);

    await assign(f.zaidSession, { businessUnits: ['APP'] });
    assert.deepEqual((await get(`/users/${f.user.userId}/roles`))[0].businessUnits, ['APP']);

    await assign(f.zaidSession, {});
    assert.equal((await get(`/users/${f.user.userId}/roles`))[0].businessUnits, null);
  });

  it('joins the units of several roles; an unlimited role or an ALLOW covers every unit', async () => {
    const second = f.rbac.addRole('SECOND');
    f.rbac.grant(second, f.claims);
    f.rbac.assign(f.user, f.accountant, { businessUnits: ['PKG'] });
    f.rbac.assign(f.user, second, { businessUnits: ['AAP'] });
    const units = async () =>
      (await get(`/users/${f.user.userId}/effective-permissions`))[0].businessUnits;
    assert.deepEqual(await units(), ['AAP', 'PKG']);
    f.rbac.override(f.user, f.claims, 'ALLOW');
    assert.equal(await units(), null);
  });

  it('rejects unknown, repeated and empty lists', async () => {
    for (const businessUnits of [['XYZ'], ['AAP', 'AAP'], [], 'AAP']) {
      assert.equal((await assign(f.zaidSession, { businessUnits })).status, 400);
    }
  });

  it('refuses a limit on a role that has nothing to limit', async () => {
    const res = await assign(f.zaidSession, { businessUnits: ['AAP'] }, f.viewer);
    assert.equal(res.status, 409);
    assert.equal(f.rbac.tables().userRoles.filter((r) => r.userId === f.user.userId).length, 0);
  });

  it('lets an administrator pass on only the business units they hold', async () => {
    f.rbac.assign(f.admin, f.accountant, { businessUnits: ['AAP', 'APP'] });
    assert.equal((await assign(f.adminSession, { businessUnits: ['AAP'] })).status, 200);
    assertEscalation(await assign(f.adminSession, { businessUnits: ['AAP', 'PKG'] }));
    assertEscalation(await assign(f.adminSession, {})); // every unit
    // The refused changes left the assignment as it was.
    assert.deepEqual((await get(`/users/${f.user.userId}/roles`))[0].businessUnits, ['AAP']);
  });

  it('refuses an override or a role grant, which have no limit, by a limited holder', async () => {
    f.rbac.assign(f.admin, f.accountant, { businessUnits: ['AAP'] });
    assertEscalation(
      await put(`/users/${f.user.userId}/overrides/${f.claims.permissionId}`, f.adminSession, {
        effect: 'ALLOW',
        justification: 'Covers for a colleague',
      }),
    );
    assertEscalation(
      await put(
        `/roles/${f.viewer.roleId}/permissions/${f.claims.permissionId}`,
        f.adminSession,
        undefined,
      ),
    );
  });

  it('re-checks the units inside the transaction', async () => {
    f.rbac.assign(f.admin, f.accountant, { businessUnits: ['AAP'] });
    const { lockRole } = f.store.rbacRepository;
    f.store.rbacRepository.lockRole = async () => {
      f.rbac
        .tables()
        .userRoles.find(
          (r) => r.userId === f.admin.userId && r.roleId === f.accountant.roleId,
        ).businessUnits = ['PKG'];
    };
    try {
      assertEscalation(await assign(f.adminSession, { businessUnits: ['AAP'] }));
    } finally {
      f.store.rbacRepository.lockRole = lockRole;
    }
  });
});

describe('a database without XX_ZRV_USER_ROLES.BUSINESS_UNITS', () => {
  /** Answers like Oracle: ORA-00904 for any statement that names the column. */
  const connection = (rows, { migrated = false } = {}) => ({
    statements: [],
    async execute(sql, binds) {
      const usesColumn = /ur\.business_units|t\.business_units/i.test(sql);
      this.statements.push({ usesColumn, sql, binds });
      if (usesColumn && !migrated)
        throw Object.assign(new Error('ORA-00904: "UR"."BUSINESS_UNITS": invalid identifier'), {
          errorNum: 904,
        });
      return { rows, rowsAffected: 1 };
    },
  });
  const permissionRow = {
    PERMISSION_ID: '7',
    MODULE_CODE: 'EXPENSE_HUB',
    RESOURCE_CODE: 'CLAIMS',
    ACTION_CODE: 'VIEW',
    VIA_ROLE: 1,
    VIA_OVERRIDE: 0,
    BUSINESS_UNITS: null,
  };

  it('answers without the limit, does not repeat the failing statement, and notices the migration', async () => {
    mock.timers.enable({ apis: ['Date'], now: Date.now() + 3_600_000 });
    try {
      const old = connection([permissionRow]);
      const [first] = await authorizationRepository.listEffectivePermissions(old, '1');
      assert.equal(first.businessUnits, null);
      await authorizationRepository.listEffectivePermissions(old, '1');
      assert.deepEqual(
        old.statements.map((s) => s.usesColumn),
        [true, false, false],
      );
      mock.timers.tick(60_000);
      const migrated = connection([{ ...permissionRow, BUSINESS_UNITS: 'AAP' }], {
        migrated: true,
      });
      const [later] = await authorizationRepository.listEffectivePermissions(migrated, '1');
      assert.deepEqual(later.businessUnits, ['AAP']);
    } finally {
      mock.timers.reset();
    }
  });

  it('assigns a role without a limit, but never saves a limited one as unlimited', async () => {
    mock.timers.enable({ apis: ['Date'], now: Date.now() + 7_200_000 });
    try {
      const old = connection([]);
      const terms = { userId: '1', roleId: '2', expiresAt: null, actorUserId: '3' };
      assert.equal(await rbacRepository.assignUserRole(old, terms), true);
      const before = old.statements.length;
      await assert.rejects(
        rbacRepository.assignUserRole(old, { ...terms, businessUnits: ['AAP'] }),
        { code: 'BUSINESS_UNITS_NOT_AVAILABLE' },
      );
      assert.deepEqual(
        old.statements.slice(before).map((s) => s.usesColumn),
        [true],
      );
      // The limit is saved as soon as the column exists, also within the remembered minute.
      const migrated = connection([], { migrated: true });
      await rbacRepository.assignUserRole(migrated, { ...terms, businessUnits: ['AAP', 'PKG'] });
      assert.equal(migrated.statements[0].binds.businessUnits.val, 'AAP,PKG');
    } finally {
      mock.timers.reset();
    }
  });

  it('does not hide any other database error', async () => {
    const broken = {
      execute: async () => {
        throw Object.assign(new Error('ORA-00904: "R"."OTHER": invalid identifier'), {
          errorNum: 904,
        });
      },
    };
    await assert.rejects(rbacRepository.listUserRoles(broken, '1'), /OTHER/);
  });
});

describe('permission holders', () => {
  it('gives one row per permission and person, with the units of all their roles', async () => {
    const row = (USER_ID, BUSINESS_UNITS, MODULE_CODE = 'EXPENSE_HUB') => ({
      MODULE_CODE,
      PERMISSION_KEY: `${MODULE_CODE}.AUDIT:MANAGE`,
      USER_ID,
      EMPLOYEE_NUMBER: `9${USER_ID}`,
      BUSINESS_UNITS,
    });
    let binds;
    const stub = {
      execute: async (_sql, given) => {
        binds = given;
        return {
          rows: [
            row('1', 'PKG'),
            row('1', 'AAP'),
            row('2', 'APP'),
            row('2', '*'),
            row('3', 'AAP', 'HR'),
          ],
        };
      },
    };
    const key = 'EXPENSE_HUB.AUDIT:MANAGE';
    assert.deepEqual(await authorizationRepository.listPermissionHolders(stub, [key, key]), [
      { permission: key, employeeNumber: '91', userId: '1', businessUnits: ['AAP', 'PKG'] },
      { permission: key, employeeNumber: '92', userId: '2', businessUnits: null },
      // Other modules ignore the limit.
      { permission: 'HR.AUDIT:MANAGE', employeeNumber: '93', userId: '3', businessUnits: null },
    ]);
    assert.deepEqual(binds, { k0: key });
    assert.deepEqual(await authorizationRepository.listPermissionHolders(null, []), []);
  });
});
