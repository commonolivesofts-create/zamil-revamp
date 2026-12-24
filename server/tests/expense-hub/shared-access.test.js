import { describe, expect, it } from './support/spec.js';
import {
  deriveCapabilities,
  hasAnyCapability,
  isApprover,
} from '../../src/modules/expense-hub/shared/access.js';

describe('deriveCapabilities', () => {
  it('always includes EMPLOYEE and keeps a stable order', () => {
    expect(deriveCapabilities([], false)).toEqual(['EMPLOYEE']);
    expect(
      deriveCapabilities(
        [{ role: 'APPROVER_CEO' }, { role: 'ACCOUNTANT' }, { role: 'ACCOUNTANT' }],
        true,
      ),
    ).toEqual(['EMPLOYEE', 'LINE_MANAGER', 'APPROVER_CEO', 'ACCOUNTANT']);
  });

  it('treats line managers and approval-step roles as approvers', () => {
    expect(isApprover(['EMPLOYEE'])).toBe(false);
    expect(isApprover(['EMPLOYEE', 'LINE_MANAGER'])).toBe(true);
    expect(isApprover(['EMPLOYEE', 'APPROVER_HR'])).toBe(true);
    expect(hasAnyCapability(['EMPLOYEE', 'ACCOUNTANT'], ['ACCOUNTANT', 'APPROVER_CEO'])).toBe(true);
    expect(hasAnyCapability(['EMPLOYEE'], ['ACCOUNTANT'])).toBe(false);
  });
});
