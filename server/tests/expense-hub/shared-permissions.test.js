import { readFileSync } from 'node:fs';
import { describe, expect, it } from './support/spec.js';
// The catalogue registered in Security Administration (client registry, pure data).
import expenseHubModule from '../../../client/src/config/registry/modules/expenseHub.module.js';
import { ROLES } from '../../scripts/expense-hub-preflight.js';
import { PERMISSIONS, hasAnyPermission } from '../../src/modules/expense-hub/shared/permissions.js';
import { ROLE_GRANTS } from './support/access.js';

const ROLES_SQL = readFileSync(
  new URL('../../database-changes/20261216_expensehub_roles/01-migration.sql', import.meta.url),
  'utf8',
);

describe('EXPENSE_HUB permissions', () => {
  it('match the catalogue registered from the client registry', () => {
    const module = expenseHubModule;
    const registered = module.resources.flatMap((r) =>
      r.actions.map((a) => `${module.code}.${r.code}:${a}`),
    );
    expect([...registered].sort()).toEqual(Object.values(PERMISSIONS).sort());
  });

  it('are granted to the roles of the migration, every role with hub access', () => {
    for (const [role, keys] of Object.entries(ROLE_GRANTS)) {
      expect(keys).toContain(PERMISSIONS.HUB_VIEW);
      const list = new RegExp(`role_code = '${role}'[^)]*? IN\\s+\\(([^)]*)\\)`).exec(
        ROLES_SQL,
      )?.[1];
      const granted = list ? [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]) : ['HUB:VIEW'];
      expect(granted.map((key) => `EXPENSE_HUB.${key}`).sort(), role).toEqual([...keys].sort());
    }
    // Separation of duties: administrators do not see, audit or pay claims; Finance does not set up.
    const { EXPENSE_HUB_ADMIN: admin, EXPENSE_HUB_FINANCE_AP: finance } = ROLE_GRANTS;
    for (const key of ['CLAIMS_VIEW', 'AUDIT_MANAGE', 'PAYABLES_MANAGE']) {
      expect(admin).not.toContain(PERMISSIONS[key]);
    }
    expect(finance).not.toContain(PERMISSIONS.SETUP_MANAGE);
    expect(finance).not.toContain(PERMISSIONS.AUDIT_MANAGE);
  });

  it('are what the preflight expects, with the worklist for who decides or withdraws', () => {
    const worklist = 'WORKFLOW_MANAGER_V2.WORKLIST:VIEW';
    const names = /r\.resource_code = 'WORKLIST'[\s\S]*?ro\.role_code IN \(([^)]*)\)/.exec(
      ROLES_SQL,
    )[1];
    const decide = [...names.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(decide.length).toBe(3);
    expect(ROLES).toEqual(
      Object.fromEntries(
        Object.entries(ROLE_GRANTS).map(([role, keys]) => [
          role,
          decide.includes(role) ? [...keys, worklist] : keys,
        ]),
      ),
    );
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
  });
});
