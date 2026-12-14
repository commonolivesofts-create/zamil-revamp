/**
 * Reference data (departments, jobs, countries, …) and data-dictionary facts through the shared
 * lookup cache. Only use it for values that are the same for every user: never for anything
 * scoped by the signed-in user, by permission, or by record status.
 *
 * Concurrent misses for the same key share one load, a failed load is not cached, and without a
 * cache (tests, or `LOOKUP_CACHE_TTL_MS=0`) it simply loads.
 */

const inFlightByCache = new WeakMap();

export async function cachedLookup(cache, key, load) {
  if (!cache) return load();

  const cached = cache.get(key);
  if (cached !== undefined) return cached;

  let inFlight = inFlightByCache.get(cache);
  if (!inFlight) {
    inFlight = new Map();
    inFlightByCache.set(cache, inFlight);
  }
  const pending = inFlight.get(key);
  if (pending) return pending;

  const loading = Promise.resolve()
    .then(load)
    .then((value) => {
      if (value !== undefined) cache.set(key, value);
      return value;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, loading);
  return loading;
}
