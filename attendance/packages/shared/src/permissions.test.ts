import { describe, expect, it } from 'vitest';
// The catalogue registered in Security Administration (client registry, pure data).
// @ts-expect-error -- plain JavaScript registry file, no type declarations
import attendanceModule from '../../../../client/src/config/registry/modules/attendance.module.js';
import { hasAll, hasAny, PERMISSIONS } from './permissions';

interface RegistryModule {
  code: string;
  resources: { code: string; actions: string[] }[];
}

describe('ATTENDANCE permissions', () => {
  it('match the catalogue registered from the client registry', () => {
    const module = attendanceModule as unknown as RegistryModule;
    const registered = module.resources.flatMap((r) =>
      r.actions.map((a) => `${module.code}.${r.code}:${a}`),
    );
    expect([...registered].sort()).toEqual(Object.values(PERMISSIONS).sort());
  });

  it('deny by default', () => {
    expect(hasAll(undefined, [PERMISSIONS.DASHBOARD_VIEW])).toBe(false);
    expect(hasAll([], [PERMISSIONS.DASHBOARD_VIEW])).toBe(false);
    expect(hasAny([PERMISSIONS.HUB_VIEW], [PERMISSIONS.DASHBOARD_VIEW])).toBe(false);
    expect(hasAll([PERMISSIONS.DASHBOARD_VIEW], [PERMISSIONS.DASHBOARD_VIEW])).toBe(true);
    expect(
      hasAll([PERMISSIONS.ALERTS_VIEW], [PERMISSIONS.ALERTS_VIEW, PERMISSIONS.ALERTS_EXPORT]),
    ).toBe(false);
  });
});
