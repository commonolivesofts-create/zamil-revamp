// Short-lived shared answers for Workflow Manager V2 reads that several screens repeat: the
// guided set-up of a form (on six pages), a form's published mapping (template editor and
// "Who would approve?") and a form's fields (designer Forms step). Callers asking for the same
// key share one request; the answer is reused for READ_CACHE_MAX_AGE_MS; a failed read is
// forgotten at once. Every successful Workflow Manager V2 change (useWf2Action) clears it, so
// nothing saved, published or deleted is shown stale.
// The shared request is not tied to one caller's signal: one page leaving cannot abort it for
// another.
// Relative imports keep this module loadable by the Node-native tests.
export const READ_CACHE_MAX_AGE_MS = 60_000

export function createReadCache({ maxAgeMs = READ_CACHE_MAX_AGE_MS, now = () => Date.now() } = {}) {
  const entries = new Map()
  return {
    read(key, load) {
      const hit = entries.get(key)
      if (hit && now() - hit.at < maxAgeMs) return hit.request
      const request = Promise.resolve().then(load)
      entries.set(key, { at: now(), request })
      request.catch(() => {
        if (entries.get(key)?.request === request) entries.delete(key)
      })
      return request
    },
    forget(prefix) {
      for (const key of entries.keys()) if (key.startsWith(prefix)) entries.delete(key)
    },
    clear() {
      entries.clear()
    },
  }
}

export const wf2ReadCache = createReadCache()
