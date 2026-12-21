import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createAuthorizationService } from '../src/modules/access-control/authorization.service.js';
import { createRoleMatrixFixture } from './helpers/roleMatrixFixtures.js';

describe('role matrix test fixtures', () => {
  it('provisions distinct accounts with expected permission boundaries across all 6 role tiers', async () => {
    const fixture = await createRoleMatrixFixture();
    const { accounts, store } = fixture;

    const authz = createAuthorizationService({
      repository: store.authorizationRepository,
      auditService: { recordIndependently: async () => {} },
      withConnection: (_pool, fn) => fn(store),
    });

    const check = async (user, moduleCode, resourceCode, actionCode, mfaVerified = false) =>
      authz.check({ userId: user.userId, mfaVerified }, { moduleCode, resourceCode, actionCode });

    // Super Admin (MFA verified): has security administration
    assert.equal(
      (await check(accounts.superAdmin, 'SECURITY_ADMINISTRATION', 'ROLES', 'VIEW', true)).allowed,
      true,
    );
    // Admin (MFA verified): has delegated ROLES:VIEW, but not AUDIT_LOGS:VIEW
    assert.equal(
      (await check(accounts.admin, 'SECURITY_ADMINISTRATION', 'ROLES', 'VIEW', true)).allowed,
      true,
    );
    assert.equal(
      (await check(accounts.admin, 'SECURITY_ADMINISTRATION', 'AUDIT_LOGS', 'VIEW', true)).allowed,
      false,
    );
    // Admin without MFA is denied security administration
    assert.equal(
      (await check(accounts.admin, 'SECURITY_ADMINISTRATION', 'ROLES', 'VIEW', false)).reason,
      'MFA_REQUIRED',
    );

    // HR Manager: business HR.LETTERS VIEW & CREATE allowed, security administration denied
    assert.equal((await check(accounts.hrManager, 'HR', 'LETTERS', 'VIEW')).allowed, true);
    assert.equal((await check(accounts.hrManager, 'HR', 'LETTERS', 'CREATE')).allowed, true);
    assert.equal(
      (await check(accounts.hrManager, 'SECURITY_ADMINISTRATION', 'ROLES', 'VIEW', true)).allowed,
      false,
    );

    // Standard Employee: HR.LETTERS VIEW allowed, CREATE denied
    assert.equal((await check(accounts.employee, 'HR', 'LETTERS', 'VIEW')).allowed, true);
    assert.equal((await check(accounts.employee, 'HR', 'LETTERS', 'CREATE')).allowed, false);

    // Unprivileged: denied business & security permissions
    assert.equal((await check(accounts.unprivileged, 'HR', 'LETTERS', 'VIEW')).allowed, false);
    assert.equal(
      (await check(accounts.unprivileged, 'SECURITY_ADMINISTRATION', 'ROLES', 'VIEW', true))
        .allowed,
      false,
    );

    // Disabled account: marked DISABLED and holds no permissions
    assert.equal(accounts.disabled.accountStatus, 'DISABLED');
    assert.equal((await check(accounts.disabled, 'HR', 'LETTERS', 'VIEW')).allowed, false);

    // All test emails use fictional .invalid domain
    for (const user of Object.values(accounts)) {
      const emp = store.state.employees.find((e) => e.employeeNumber === user.employeeNumber);
      assert.match(emp.email, /@example\.invalid$/);
    }
  });
});
