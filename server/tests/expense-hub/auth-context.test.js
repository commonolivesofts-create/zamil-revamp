import { describe, expect, it } from './support/spec.js';
import { employee } from './support/builders.js';
import { loadAuthContext } from '../../src/modules/expense-hub/auth/context.js';

describe('loadAuthContext legacy BU compatibility', () => {
  it('normalizes old employee, role and scope rows for current authorization', async () => {
    const personId = 51;
    const legacyEmployee = {
      ...employee(personId),
      businessUnit: 'IPP',
    };
    const roles = [
      {
        assignmentId: 1,
        personId,
        roleCode: 'ACCOUNTANT',
        businessUnit: 'FPP',
        isBackup: 'N',
        startDate: '2026-01-01',
        endDate: null,
      },
    ];
    const scopes = [
      { scopeId: 1, personId, businessUnit: 'IPP' },
      { scopeId: 2, personId, businessUnit: 'FPP' },
    ];
    const repos = {
      access: {
        byPersonNumber: async (n) =>
          n === '1051'
            ? {
                employee: legacyEmployee,
                isLineManager: false,
                roleAssignments: roles,
                buScopes: scopes,
              }
            : undefined,
      },
    };

    const context = await loadAuthContext(repos, '1051', '2026-12-19');

    expect(context?.employee.businessUnit).toBe('AAP');
    expect(context?.roles).toEqual([{ role: 'ACCOUNTANT', businessUnit: 'PKG', isBackup: false }]);
    expect(context?.businessUnits).toEqual(['AAP', 'PKG']);
  });
});
