import {
  PERMISSIONS,
  deriveCapabilities,
  type BusinessUnit,
  type RoleGrant,
} from '@expensehub/shared';
import { describe, expect, it } from 'vitest';
import { employee } from '../data/contract/builders';
import type { AuthContext } from './context';
import { can, canActOnStep, canViewReceipt, canViewReport, financeBusinessUnits } from './rbac';

function auth(
  personId: number,
  roles: RoleGrant[] = [],
  isLineManager = false,
  permissions: string[] = [],
  businessUnits: BusinessUnit[] = [],
): AuthContext {
  return {
    userId: personId,
    personId,
    employee: employee(personId),
    roles,
    isLineManager,
    capabilities: deriveCapabilities(roles, isLineManager),
    businessUnits,
    permissions,
  };
}

const noSteps: [] = [];
const step = (
  assignedTo: number,
  extra: Partial<{ actedBy: number; originalAssignee: number }> = {},
) => ({
  assignedTo,
  actedBy: extra.actedBy ?? null,
  originalAssignee: extra.originalAssignee ?? null,
});

describe('financeBusinessUnits', () => {
  it('is the BU scope for holders of CLAIMS:VIEW', () => {
    const accountant = auth(5, [], false, [PERMISSIONS.CLAIMS_VIEW], ['IPP', 'APP']);
    expect(financeBusinessUnits(accountant)).toEqual(['IPP', 'APP']);
  });

  it('is empty without CLAIMS:VIEW, whatever the scope', () => {
    expect(
      financeBusinessUnits(auth(9, [], false, [PERMISSIONS.SETUP_MANAGE], ['IPP', 'FPP', 'APP'])),
    ).toEqual([]);
  });
});

describe('can', () => {
  it('matches any one of the options', () => {
    const user = auth(5, [], false, [PERMISSIONS.SETUP_VIEW]);
    expect(can(user, PERMISSIONS.SETUP_MANAGE, PERMISSIONS.SETUP_VIEW)).toBe(true);
    expect(can(user, PERMISSIONS.SETUP_MANAGE)).toBe(false);
  });
});

describe('canViewReport (API §1: Own, step assignee past/current, Fin for the BU)', () => {
  const report = { personId: 11, businessUnit: 'IPP' as const };

  it('allows the claimant', () => {
    expect(canViewReport(auth(11), report, noSteps)).toBe(true);
  });

  it('allows current, past and original step assignees', () => {
    expect(canViewReport(auth(10), report, [step(10)])).toBe(true);
    expect(canViewReport(auth(3), report, [step(4, { actedBy: 3 })])).toBe(true);
    expect(canViewReport(auth(2), report, [step(4, { originalAssignee: 2 })])).toBe(true);
  });

  it('allows Finance only for their BUs', () => {
    const fppAcct = auth(6, [], false, [PERMISSIONS.CLAIMS_VIEW], ['FPP']);
    expect(canViewReport(fppAcct, report, noSteps)).toBe(false);
    expect(canViewReport(fppAcct, { ...report, businessUnit: 'FPP' }, noSteps)).toBe(true);
  });

  it('denies everyone else, including admins and other line managers', () => {
    expect(canViewReport(auth(12), report, [step(10)])).toBe(false);
    expect(
      canViewReport(
        auth(9, [], false, [PERMISSIONS.SETUP_MANAGE], ['IPP', 'FPP', 'APP']),
        report,
        noSteps,
      ),
    ).toBe(false);
    expect(canViewReport(auth(13, [], true), report, noSteps)).toBe(false);
  });
});

describe('canActOnStep / canViewReceipt', () => {
  it('lets only the assignee act, and only while PENDING', () => {
    expect(canActOnStep(auth(10), { status: 'PENDING', assignedTo: 10 })).toBe(true);
    expect(canActOnStep(auth(10), { status: 'WAITING', assignedTo: 10 })).toBe(false);
    expect(canActOnStep(auth(3), { status: 'PENDING', assignedTo: 10 })).toBe(false);
  });

  it('shows a receipt to its owner or to someone who may view its report', () => {
    const receipt = { personId: 11 };
    expect(canViewReceipt(auth(11), receipt)).toBe(true);
    expect(canViewReceipt(auth(10), receipt)).toBe(false);
    expect(
      canViewReceipt(auth(10), receipt, { personId: 11, businessUnit: 'IPP' }, [step(10)]),
    ).toBe(true);
  });
});
