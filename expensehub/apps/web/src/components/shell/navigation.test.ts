import { PERMISSIONS, permissionsOfRoles, type Capability, type HubRole } from '@expensehub/shared';
import { describe, expect, it } from 'vitest';
import { visibleNav } from './navigation';

const ids = (capabilities: Capability[], roles: HubRole[] = [], dev = false) =>
  visibleNav({ capabilities, permissions: permissionsOfRoles(roles) }, dev).map((i) => i.id);

describe('menu by approval role and EXPENSE_HUB permission (UI-UX §3)', () => {
  it('gives every employee their own claims only', () => {
    expect(ids(['EMPLOYEE'])).toEqual(['home', 'expenses', 'reports', 'status']);
  });

  it('adds the approval inbox for line managers', () => {
    expect(ids(['EMPLOYEE', 'LINE_MANAGER'])).toContain('approvals');
  });

  it('gives the accountant approvals, audit and the Finance admin views', () => {
    expect(ids(['EMPLOYEE', 'ACCOUNTANT'], ['ACCOUNTANT'])).toEqual([
      'home',
      'expenses',
      'reports',
      'status',
      'approvals',
      'audit',
      'prerequisites',
      'integrations',
    ]);
  });

  it('gives Finance AP payables and Quick Pays but no approval inbox', () => {
    const menu = ids(['EMPLOYEE'], ['FINANCE_AP']);
    expect(menu).toEqual(expect.arrayContaining(['payables', 'quickPays', 'prerequisites']));
    expect(menu).not.toContain('approvals');
    expect(menu).not.toContain('setup');
  });

  it('gives the hub administrator setup and system status', () => {
    const menu = ids(['EMPLOYEE'], ['ADMIN']);
    expect(menu).toEqual(
      expect.arrayContaining(['setup', 'prerequisites', 'integrations', 'systemStatus']),
    );
    expect(menu).not.toContain('payables');
  });

  it('shows setup read-only to SETUP:VIEW alone', () => {
    const menu = visibleNav(
      { capabilities: ['EMPLOYEE'], permissions: [PERMISSIONS.SETUP_VIEW] },
      false,
    ).map((i) => i.id);
    expect(menu).toContain('setup');
  });

  it('shows dev mail only when dev tools are on (D-33)', () => {
    expect(ids(['EMPLOYEE'])).not.toContain('mail');
    expect(ids(['EMPLOYEE'], [], true)).toContain('mail');
  });
});
