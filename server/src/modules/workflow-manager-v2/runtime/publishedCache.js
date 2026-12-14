import { createTtlCache } from '../../../shared/cache/ttlCache.js';

/*
 * Published template versions and workflow designs, read once per process instead of inside every
 * approval step (the cloud database is far from the server). A version's text, recipients and
 * route levels never change after publication: only DRAFT versions are edited, so drafts and
 * versions still in review are never cached. Entries expire after ten minutes and at most 200 are
 * kept. Per process only; a second server instance keeps its own copy.
 */
export const PUBLISHED_CACHE_TTL_MS = 10 * 60 * 1000;
export const PUBLISHED_CACHE_MAX_ENTRIES = 200;

const FINAL_STATES = new Set(['PUBLISHED', 'RETIRED']);

export function createPublishedCache(options = {}) {
  return createTtlCache({
    ttlMs: PUBLISHED_CACHE_TTL_MS,
    maxEntries: PUBLISHED_CACHE_MAX_ENTRIES,
    ...options,
  });
}

/**
 * The version `load()` returns, from `cache` when it was published before. A version that is not
 * (yet) published is returned but never stored, so a draft is always read fresh. Callers must not
 * mutate the returned value: it is shared by every later step.
 */
export async function publishedVersion(cache, key, load) {
  if (!cache) return load();
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const version = await load();
  if (version && FINAL_STATES.has(version.lifecycleState)) cache.set(key, version);
  return version;
}
