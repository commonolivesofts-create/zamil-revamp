import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ICON_FALLBACK, ICONS } from './lucideIcons';

const appRoot = path.resolve(import.meta.dirname, '..', '..', '..', '..');

describe('Lucide icon subset', () => {
  it('is up to date with the icon names used in src (run scripts/build-icon-subset.mjs)', () => {
    expect(() =>
      execFileSync(process.execPath, ['scripts/build-icon-subset.mjs', '--check'], {
        cwd: appRoot,
        stdio: 'pipe',
      }),
    ).not.toThrow();
  });

  it('includes the fallback and the navigation icons', () => {
    expect(ICONS[ICON_FALLBACK]).toBeDefined();
    expect(ICONS.LayoutDashboard).toBeDefined();
    expect(ICONS.UsersRound).toBeDefined();
  });
});
