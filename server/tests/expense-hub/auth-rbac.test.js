import { PERMISSIONS as P } from '../../src/modules/expense-hub/shared/index.js';

import { describe, expect, it } from './support/spec.js';
import { grantRows } from './support/access.js';
import { hubAccess } from '../../src/modules/expense-hub/auth/context.js';
import {
  businessUnitsFor,
  can,
  canViewReceipt,
  canViewReport,
  coversBusinessUnit,
} from '../../src/modules/expense-hub/auth/rbac.js';

/** @param {Record<string, string[]|null>} grants permission → business units, null for all */
const auth = (personId, grants = {}) => ({
  personId,
  ...hubAccess(Object.entries(grants).flatMap(([key, units]) => grantRows([key], units))),
});
const nobody = async () => false;
const participant = async () => true;

describe('businessUnitsFor', () => {
  const user = auth(5, { [P.CLAIMS_VIEW]: ['AAP', 'APP'], [P.AUDIT_MANAGE]: ['PKG'] });

  it('gives the units of that permission only, and none when it is not held', () => {
    expect(businessUnitsFor(user, P.CLAIMS_VIEW)).toEqual(['AAP', 'APP']);
    expect(businessUnitsFor(user, P.AUDIT_MANAGE)).toEqual(['PKG']);
    expect(businessUnitsFor(user, P.PAYABLES_MANAGE)).toEqual([]);
    expect(coversBusinessUnit(user, P.AUDIT_MANAGE, 'AAP')).toBe(false);
  });
});

describe('can', () => {
  it('matches any one of the options', () => {
    const user = auth(5, { [P.SETUP_VIEW]: null });
    expect(can(user, P.SETUP_MANAGE, P.SETUP_VIEW)).toBe(true);
    expect(can(user, P.SETUP_MANAGE)).toBe(false);
  });
});

describe('canViewReport: own, Finance and audit of the business unit, approvers', () => {
  const report = { personId: 11, businessUnit: 'AAP' };

  it('allows the claimant and anyone who takes part in the approval', async () => {
    const asked = [];
    const isParticipant = async () => asked.push('workflow') > 0;
    expect(await canViewReport(auth(11), report, isParticipant)).toBe(true);
    expect(asked).toEqual([]); // the workflow is only read when nothing else decides
    expect(await canViewReport(auth(10), report, isParticipant)).toBe(true);
  });

  it.each([P.CLAIMS_VIEW, P.AUDIT_MANAGE])('%s: only for its business units', async (key) => {
    const user = auth(6, { [key]: ['PKG'] });
    expect(await canViewReport(user, report, nobody)).toBe(false);
    expect(await canViewReport(user, { ...report, businessUnit: 'PKG' }, nobody)).toBe(true);
    // A claim made before the business units were renamed.
    expect(await canViewReport(user, { ...report, businessUnit: 'FPP' }, nobody)).toBe(true);
  });

  it('denies everyone else, whatever other permissions they hold', async () => {
    expect(await canViewReport(auth(12), report, nobody)).toBe(false);
    const admin = auth(9, { [P.SETUP_MANAGE]: null, [P.PAYABLES_MANAGE]: null });
    expect(await canViewReport(admin, report, nobody)).toBe(false);
  });
});

describe('canViewReceipt', () => {
  it('shows a receipt to its owner or to someone who may view its report', async () => {
    const receipt = { personId: 11 };
    const report = { personId: 11, businessUnit: 'AAP' };
    expect(await canViewReceipt(auth(11), receipt, undefined, nobody)).toBe(true);
    expect(await canViewReceipt(auth(10), receipt, undefined, participant)).toBe(false);
    expect(await canViewReceipt(auth(10), receipt, report, participant)).toBe(true);
    expect(await canViewReceipt(auth(10), receipt, report, nobody)).toBe(false);
  });
});
