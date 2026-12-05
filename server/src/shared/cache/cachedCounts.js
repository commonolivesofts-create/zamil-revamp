/**
 * Dashboard counts through the shared counts cache. Every key carries the module and the
 * signed-in user, because each module scopes its rows by user (HR sees all, others their own),
 * so one user's figures are never served to another. Concurrent uncached requests for the same
 * user/module/filter-set coalesce on one in-flight load to avoid duplicate DB work. `fresh`
 * (the dashboard's Refresh) skips cached values and in-flight entries and stores the new ones.
 */

const cacheInFlight = new WeakMap();

const inFlightFor = (cache) => {
  let map = cacheInFlight.get(cache);
  if (!map) {
    map = new Map();
    cacheInFlight.set(cache, map);
  }
  return map;
};

// The same filter set in any key order gives the same key.
const canonical = (query) =>
  JSON.stringify(
    Object.keys(query)
      .sort()
      .map((key) => [key, query[key]]),
  );

export async function cachedCounts(cache, { module, userId, queries, fresh = false }, load) {
  if (!cache) return load(queries);

  const keys = queries.map((query) => `counts:${module}:${userId}:${canonical(query)}`);
  if (fresh) {
    const loaded = await load(queries);
    keys.forEach((key, index) => cache.set(key, loaded[index]));
    return loaded;
  }

  const pendingMap = inFlightFor(cache);
  const values = keys.map((key) => cache.get(key));
  const waitPromises = new Map();
  const missing = [];
  const missingKeys = new Map();

  keys.forEach((key, index) => {
    if (values[index] !== undefined) return;
    const active = pendingMap.get(key);
    if (active) {
      waitPromises.set(index, active);
      return;
    }
    if (missingKeys.has(key)) return;
    missingKeys.set(key, missing.length);
    missing.push(queries[index]);
  });

  let batchPromise;
  if (missing.length) {
    batchPromise = Promise.resolve().then(() => load(missing));
    for (const [key, position] of missingKeys) {
      const entryPromise = batchPromise.then((loaded) => {
        const value = loaded[position];
        cache.set(key, value);
        return value;
      });
      entryPromise.catch(() => {});
      pendingMap.set(key, entryPromise);
    }
  }

  try {
    const loaded = batchPromise ? await batchPromise : [];
    const fallbackIndices = [];
    const fallbackQueries = [];

    for (let index = 0; index < keys.length; index++) {
      if (values[index] !== undefined) continue;
      if (waitPromises.has(index)) {
        try {
          values[index] = await waitPromises.get(index);
        } catch (error) {
          // If an originating caller aborted mid-flight (499), only reload for surviving callers.
          if (error?.code === 'CLIENT_CLOSED_REQUEST') {
            fallbackIndices.push(index);
            fallbackQueries.push(queries[index]);
          } else {
            throw error;
          }
        }
      } else {
        const position = missingKeys.get(keys[index]);
        values[index] = loaded[position];
      }
    }

    if (fallbackQueries.length) {
      const reloaded = await load(fallbackQueries);
      fallbackIndices.forEach((index, pos) => {
        cache.set(keys[index], reloaded[pos]);
        values[index] = reloaded[pos];
      });
    }

    return values;
  } finally {
    if (batchPromise) {
      for (const key of missingKeys.keys()) {
        pendingMap.delete(key);
      }
    }
  }
}
