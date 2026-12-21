import { describe, expect, it } from 'vitest';
import type { BusinessUnit } from '@expensehub/shared';
import type { BuScopeRow, EmployeeRow, RoleAssignmentRow, UserRow } from '../data/entities';
import type { Repos } from '../data/ports';
import { employee } from '../data/contract/builders';
import { loadAuthContext } from './context';

describe('loadAuthContext legacy BU compatibility', () => {
  it('normalizes old employee, role and scope rows for current authorization', async () => {
    const personId = 51;
    const legacyEmployee = {
      ...employee(personId),
      businessUnit: 'IPP' as unknown as BusinessUnit,
    } satisfies EmployeeRow;
    const user = { userId: 9, personId, active: 'Y' } as UserRow;
    const roles = [
      {
        assignmentId: 1,
        personId,
        roleCode: 'ACCOUNTANT',
        businessUnit: 'FPP' as unknown as BusinessUnit,
        isBackup: 'N',
        startDate: '2026-01-01',
        endDate: null,
      } as RoleAssignmentRow,
    ];
    const scopes = [
      { scopeId: 1, personId, businessUnit: 'IPP' as unknown as BusinessUnit },
      { scopeId: 2, personId, businessUnit: 'FPP' as unknown as BusinessUnit },
    ] as BuScopeRow[];
    const repos = {
      users: { get: async () => user },
      employees: {
        get: async (id: number) => (id === personId ? legacyEmployee : undefined),
        listBySupervisor: async () => [],
      },
      roleAssignments: { listByPerson: async () => roles },
      buScopes: { listByPerson: async () => scopes },
    } as unknown as Repos;

    const context = await loadAuthContext(repos, user.userId, '2026-12-19');

    expect(context?.employee.businessUnit).toBe('AAP');
    expect(context?.roles).toEqual([
      { role: 'ACCOUNTANT', businessUnit: 'PKG', isBackup: false },
    ]);
    expect(context?.businessUnits).toEqual(['AAP', 'PKG']);
  });
});
