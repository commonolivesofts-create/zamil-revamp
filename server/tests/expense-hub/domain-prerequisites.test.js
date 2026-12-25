import { describe, expect, it } from './support/spec.js';
import { checkPrerequisites } from '../../src/modules/expense-hub/domain/prerequisites.js';

const ok = {
  active: 'Y',
  defaultExpenseAccount: 'IPP.001.110.55251.000.000000',
  payeeOk: 'Y',
};

describe('checkPrerequisites (FR-SET-02)', () => {
  it('passes a fully set-up employee', () => {
    const r = checkPrerequisites(ok);
    expect(r.ok).toBe(true);
    expect(r.checks.map((c) => c.code)).toEqual(['ACTIVE_ASSIGNMENT', 'DEFAULT_ACCOUNT', 'PAYEE']);
  });

  it('tells the employee who fixes each gap (FR-POL-06)', () => {
    const r = checkPrerequisites({ active: 'Y', defaultExpenseAccount: null, payeeOk: 'N' });
    expect(r.ok).toBe(false);
    expect(r.checks.filter((c) => !c.ok).map((c) => [c.code, c.contact])).toEqual([
      ['DEFAULT_ACCOUNT', 'HR'],
      ['PAYEE', 'FINANCE'],
    ]);
  });

  it('does not ask for a line manager: the approval workflow finds the approvers', () => {
    expect(checkPrerequisites({ ...ok, supervisorId: null }).ok).toBe(true);
  });
});
