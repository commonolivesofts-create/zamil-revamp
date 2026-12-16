import { describe, expect, it } from 'vitest';
// The catalogue registered in Security Administration (client registry, pure data).
// @ts-expect-error -- plain JavaScript registry file, no type declarations
import expenseHubModule from '../../../../client/src/config/registry/modules/expenseHub.module.js';
import {
  HUB_ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  hasAnyPermission,
  permissionsOfRoles,
  zamilRoleCode,
} from './permissions';

interface RegistryModule {
  code: string;
  resources: { code: string; actions: string[] }[];
}

describe('EXPENSE_HUB permissions', () => {
  it('match the catalogue registered from the client registry', () => {
    const module = expenseHubModule as unknown as RegistryModule;
    const registered = module.resources.flatMap((r) =>
      r.actions.map((a) => `${module.code}.${r.code}:${a}`),
    );
    expect([...registered].sort()).toEqual(Object.values(PERMISSIONS).sort());
  });

  it('give every role hub access and a Zamil role', () => {
    for (const role of HUB_ROLES) {
      expect(ROLE_PERMISSIONS[role]).toContain(PERMISSIONS.HUB_VIEW);
      expect(zamilRoleCode(role)).toBe(`EXPENSE_HUB_${role}`);
    }
    // Separation of duties: administrators do not see or pay claims; Finance does not set up.
    expect(ROLE_PERMISSIONS.ADMIN).not.toContain(PERMISSIONS.CLAIMS_VIEW);
    expect(ROLE_PERMISSIONS.ADMIN).not.toContain(PERMISSIONS.PAYABLES_MANAGE);
    expect(ROLE_PERMISSIONS.FINANCE_AP).not.toContain(PERMISSIONS.SETUP_MANAGE);
  });

  it('deny by default', () => {
    expect(hasAnyPermission([], [PERMISSIONS.SETUP_VIEW])).toBe(false);
    expect(hasAnyPermission([PERMISSIONS.HUB_VIEW], [PERMISSIONS.SETUP_VIEW])).toBe(false);
    expect(
      hasAnyPermission(
        [PERMISSIONS.SETUP_VIEW],
        [PERMISSIONS.SETUP_VIEW, PERMISSIONS.SETUP_MANAGE],
      ),
    ).toBe(true);
    expect(permissionsOfRoles([])).toEqual([PERMISSIONS.HUB_VIEW]);
  });
});
