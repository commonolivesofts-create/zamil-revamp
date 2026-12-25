import { describe, expect, it } from './support/spec.js';
import { checkPrerequisites } from '../../src/modules/expense-hub/domain/prerequisites.js';
import { PREREQUISITE_CODES } from '../../src/modules/expense-hub/shared/index.js';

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

  it('says which line manager cannot approve, once the approval workflow was asked', () => {
    // Not asked (a submission, where the workflow itself refuses): nothing is claimed.
    expect(checkPrerequisites({ ...ok, supervisorId: null }).ok).toBe(true);

    const line = { ok: true, levels: 3, problems: [], contact: 'HR' };
    const good = checkPrerequisites(ok, line);
    expect(good.checks.map((c) => c.code)).toEqual(PREREQUISITE_CODES);
    expect(good.ok).toBe(true);

    const problems = ['Line manager: Omar has no active application account and could not act.'];
    const bad = checkPrerequisites(ok, { ...line, ok: false, problems, contact: 'ADMIN' });
    expect(bad.ok).toBe(false);
    expect(bad.checks[1]).toMatchObject({
      code: 'LINE_MANAGER',
      ok: false,
      detail: problems[0],
      contact: 'ADMIN',
    });
  });
});
