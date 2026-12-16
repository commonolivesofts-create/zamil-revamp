import { describe, expect, it } from 'vitest';
import { PERMISSIONS } from '@attendance/shared';
import { allowedNavigation, ALL_NAV_ITEMS } from './navigation';

const ids = (permissions: string[]) =>
  allowedNavigation(permissions).flatMap((section) => section.items.map((item) => item.id));

describe('menu filtered by Security Administration permissions', () => {
  it('shows a user with HUB:VIEW only the pages that need nothing more', () => {
    expect(ids([PERMISSIONS.HUB_VIEW])).toEqual(['manager', 'function-feature']);
  });

  it('drops sections left empty', () => {
    const sections = allowedNavigation([PERMISSIONS.HUB_VIEW]).map((s) => s.id);
    expect(sections).not.toContain('reports');
    expect(sections).not.toContain('contractors');
  });

  it('opens the Interface page with either upload or processing', () => {
    expect(ids([PERMISSIONS.PROCESSING_RUN])).toContain('interface');
    expect(ids([PERMISSIONS.ATTENDANCE_CARD_UPLOAD])).toContain('interface');
  });

  it('shows every page to a holder of every permission', () => {
    expect(ids(Object.values(PERMISSIONS))).toHaveLength(ALL_NAV_ITEMS.length);
  });
});
