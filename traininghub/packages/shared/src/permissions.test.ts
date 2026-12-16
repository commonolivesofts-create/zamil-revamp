import { describe, expect, it } from 'vitest';
// The catalogue registered in Security Administration (client registry, pure data).
// @ts-expect-error -- plain JavaScript registry file, no type declarations
import trainingHubModule from '../../../../client/src/config/registry/modules/trainingHub.module.js';
import { ROLES } from './enums';
import { hasAny, PERMISSIONS, ROLE_PERMISSIONS, ZAMIL_ROLE_CODE } from './permissions';

interface RegistryModule {
  code: string;
  resources: { code: string; actions: string[] }[];
}

describe('TRAINING_HUB permissions', () => {
  it('match the catalogue registered from the client registry', () => {
    const module = trainingHubModule as unknown as RegistryModule;
    const registered = module.resources.flatMap((r) => r.actions.map((a) => `${module.code}.${r.code}:${a}`));
    expect([...registered].sort()).toEqual(Object.values(PERMISSIONS).sort());
  });

  it('give every role hub access and a Zamil role', () => {
    for (const role of ROLES) {
      expect(ROLE_PERMISSIONS[role]).toContain(PERMISSIONS.HUB_VIEW);
      expect(ZAMIL_ROLE_CODE[role]).toBe(`TRAINING_HUB_${role}`);
    }
    // Separation of duties: system administrators do not approve skill profiles.
    expect(ROLE_PERMISSIONS.SYS_ADMIN).not.toContain(PERMISSIONS.POSITIONS_APPROVE);
  });

  it('deny by default', () => {
    expect(hasAny(undefined, [PERMISSIONS.SETUP_VIEW])).toBe(false);
    expect(hasAny([], [PERMISSIONS.SETUP_VIEW])).toBe(false);
    expect(hasAny([PERMISSIONS.HUB_VIEW], [PERMISSIONS.SETUP_VIEW])).toBe(false);
    expect(hasAny([PERMISSIONS.SETUP_VIEW], [PERMISSIONS.SETUP_VIEW, PERMISSIONS.SETUP_MANAGE])).toBe(true);
  });
});
