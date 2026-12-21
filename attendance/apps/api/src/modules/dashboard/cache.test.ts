import type { Dashboard } from '@attendance/shared';
import { describe, expect, it } from 'vitest';
import { cachedDashboardRepository } from './repository';

function source() {
  let calls = 0;
  let fail = false;
  let release: (() => void) | undefined;
  let hold = false;
  return {
    get calls() {
      return calls;
    },
    failNext() {
      fail = true;
    },
    holdNext() {
      hold = true;
    },
    release() {
      release?.();
    },
    repo: {
      async load(): Promise<Dashboard> {
        calls += 1;
        const n = calls;
        if (hold) {
          hold = false;
          await new Promise<void>((r) => (release = r));
        }
        if (fail) {
          fail = false;
          throw new Error('ADW down');
        }
        return { totalEmployees: n } as Dashboard;
      },
    },
  };
}

describe('cachedDashboardRepository', () => {
  it('shares one result for the TTL, then reloads', async () => {
    let t = 0;
    const s = source();
    const cache = cachedDashboardRepository(s.repo, { ttlMs: 1000, now: () => t });
    expect((await cache.load()).totalEmployees).toBe(1);
    t = 999;
    expect((await cache.load()).totalEmployees).toBe(1);
    t = 1000;
    expect((await cache.load()).totalEmployees).toBe(2);
    expect(s.calls).toBe(2);
  });

  it('runs one load for concurrent requests', async () => {
    const s = source();
    const cache = cachedDashboardRepository(s.repo);
    const results = await Promise.all([cache.load(), cache.load(), cache.load()]);
    expect(results.map((r) => r.totalEmployees)).toEqual([1, 1, 1]);
    expect(s.calls).toBe(1);
  });

  it('does not keep a failed load', async () => {
    const s = source();
    const cache = cachedDashboardRepository(s.repo);
    s.failNext();
    await expect(cache.load()).rejects.toThrow('ADW down');
    expect((await cache.load()).totalEmployees).toBe(2);
  });

  it('invalidate() discards the result and any load that started before it', async () => {
    const s = source();
    const cache = cachedDashboardRepository(s.repo);
    s.holdNext();
    const before = cache.load();
    cache.invalidate(); // a processing run finished while the old load was in flight
    const after = cache.load();
    s.release();
    expect((await before).totalEmployees).toBe(1);
    expect((await after).totalEmployees).toBe(2);
    expect((await cache.load()).totalEmployees).toBe(2);
    expect(s.calls).toBe(2);
  });
});
