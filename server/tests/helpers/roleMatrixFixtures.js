import { createAuthStore, addActiveAccount } from './authFakes.js';
import { installRbac, signIn } from './rbacFakes.js';

const SEC = 'SECURITY_ADMINISTRATION';

/**
 * Creates a reusable 6-account role matrix for RBAC, IDOR, and security boundary tests:
 * - superAdmin: SUPER_ADMINISTRATOR (MFA enrolled/verified)
 * - admin: ADMINISTRATOR with delegated user/role administration (MFA enrolled/verified)
 * - hrManager: business HR_MANAGER role (HR.LETTERS VIEW/CREATE; no security administration)
 * - employee: STANDARD_EMPLOYEE role (HR.LETTERS VIEW only; no MFA)
 * - unprivileged: active account with zero roles or permissions
 * - disabled: disabled account (cannot sign in or pass authorization)
 *
 * Uses strictly fictional `@example.invalid` addresses per docs/SECURITY-ESSENTIALS.md.
 */
export async function createRoleMatrixFixture({ password = 'Correct-Horse1!' } = {}) {
  const store = createAuthStore();
  const rbac = installRbac(store, { syncPrivilegeFlags: true });
  const { roles } = rbac.seedSecurityCatalog();

  const hrModule = rbac.addModule('HR');
  const lettersResource = rbac.addResource(hrModule, 'LETTERS');
  const lettersView = rbac.addPermission(lettersResource, 'VIEW');
  const lettersCreate = rbac.addPermission(lettersResource, 'CREATE');

  const hrManagerRole = rbac.addRole('HR_MANAGER');
  rbac.grant(hrManagerRole, lettersView);
  rbac.grant(hrManagerRole, lettersCreate);

  const employeeRole = rbac.addRole('STANDARD_EMPLOYEE');
  rbac.grant(employeeRole, lettersView);

  for (const [resource, actions] of [
    ['ROLES', ['VIEW', 'CREATE', 'UPDATE']],
    ['USER_ROLES', ['VIEW', 'ASSIGN', 'REVOKE']],
    ['USER_PERMISSION_OVERRIDES', ['VIEW', 'GRANT', 'REVOKE']],
  ]) {
    for (const action of actions) {
      rbac.grant(roles.ADMINISTRATOR, rbac.permission(SEC, resource, action));
    }
  }

  const createAccount = async (employeeNumber, username, { mfa = false, active = true } = {}) => {
    const { user } = await addActiveAccount(store, {
      password,
      employee: {
        employeeNumber,
        username,
        email: `${username}@example.invalid`,
      },
      user: {
        mfaEnrolledAt: mfa ? store.now() : null,
        accountStatus: active ? 'ACTIVE' : 'DISABLED',
      },
    });
    return user;
  };

  const superAdmin = await createAccount('9001', 'test.superadmin', { mfa: true });
  const admin = await createAccount('9002', 'test.admin', { mfa: true });
  const hrManager = await createAccount('9003', 'test.hrmanager', { mfa: false });
  const employee = await createAccount('9004', 'test.employee', { mfa: false });
  const unprivileged = await createAccount('9005', 'test.unprivileged', { mfa: false });
  const disabled = await createAccount('9006', 'test.disabled', { mfa: false, active: false });

  rbac.assign(superAdmin, roles.SUPER_ADMINISTRATOR);
  rbac.assign(admin, roles.ADMINISTRATOR);
  rbac.assign(hrManager, hrManagerRole);
  rbac.assign(employee, employeeRole);

  return {
    store,
    rbac,
    roles: {
      ...roles,
      HR_MANAGER: hrManagerRole,
      STANDARD_EMPLOYEE: employeeRole,
    },
    permissions: {
      lettersView,
      lettersCreate,
    },
    accounts: {
      superAdmin,
      admin,
      hrManager,
      employee,
      unprivileged,
      disabled,
    },
    signInAs: (user, options) => signIn(store, user, options),
  };
}
