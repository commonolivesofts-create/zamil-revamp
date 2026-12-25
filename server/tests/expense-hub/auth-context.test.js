import { describe, expect, it } from './support/spec.js';
import { grantRows } from './support/access.js';
import { employee } from './support/builders.js';
import { hubAccess, loadEmployee } from '../../src/modules/expense-hub/auth/context.js';
import { PERMISSIONS as P } from '../../src/modules/expense-hub/shared/index.js';

describe('loadEmployee', () => {
  const repos = (row) => ({
    employees: { getByPersonNumber: async (n) => (n === '1051' ? row : undefined) },
  });

  it('gives the active employee, an old business-unit code as the current one', async () => {
    const found = await loadEmployee(repos(employee(51, { businessUnit: 'IPP' })), '1051');
    expect(found).toMatchObject({ personId: 51, businessUnit: 'AAP' });
  });

  it('gives nobody for a leaver or an unknown number', async () => {
    expect(await loadEmployee(repos(employee(51, { active: 'N' })), '1051')).toBeNull();
    expect(await loadEmployee(repos(employee(51)), '1052')).toBeNull();
  });
});

describe('hubAccess: the ExpenseHub part of the effective permissions', () => {
  it('keeps the business units of each permission; no limit is every unit', () => {
    const [hub] = grantRows([P.HUB_VIEW]);
    delete hub.businessUnits; // as an authorization service without the business-unit limits
    const access = hubAccess([
      hub,
      ...grantRows([P.PAYABLES_MANAGE]),
      ...grantRows([P.AUDIT_MANAGE], ['PKG', 'AAP', 'OTHER']),
      ...grantRows([P.SETUP_VIEW], []),
      { moduleCode: 'HR_FORMS', resourceCode: 'AUDIT', actionCode: 'VIEW' },
    ]);
    expect(access).toEqual({
      permissions: [P.HUB_VIEW, P.PAYABLES_MANAGE, P.AUDIT_MANAGE, P.SETUP_VIEW],
      businessUnits: {
        [P.HUB_VIEW]: ['AAP', 'PKG', 'APP'],
        [P.PAYABLES_MANAGE]: ['AAP', 'PKG', 'APP'],
        [P.AUDIT_MANAGE]: ['AAP', 'PKG'],
        [P.SETUP_VIEW]: [],
      },
    });
    expect(() => access.businessUnits[P.AUDIT_MANAGE].push('APP')).toThrow();
  });

  it('is nothing for someone without a grant', () => {
    expect(hubAccess([])).toEqual({ permissions: [], businessUnits: {} });
  });
});
