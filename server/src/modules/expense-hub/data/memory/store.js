// Implements: D-33 DATA_MODE=memory.
// Transactions: serialised by a queue; each works on a copy of the state, which replaces the
// committed state only if the function succeeds AND the file write succeeds (all or nothing).
// A transaction started inside another (same async flow, via AsyncLocalStorage) joins it.
import { AsyncLocalStorage } from 'node:async_hooks';
import { saveState } from './persist.js';
import { createMemoryRepos } from './repos.js';
import { emptyState } from './state.js';

export class MemoryDataLayer {
  options;
  mode = 'memory';
  state;
  active = new AsyncLocalStorage();
  queue = Promise.resolve();

  constructor(options = {}) {
    this.options = options;
    this.state = options.initialState ?? emptyState(this.now());
  }

  now = () => (this.options.clock?.() ?? new Date()).toISOString();

  withTransaction(fn) {
    const outer = this.active.getStore();
    if (outer?.writable) return fn(createMemoryRepos(outer));

    const run = async () => {
      const ctx = { state: structuredClone(this.state), writable: true, now: this.now };
      const result = await this.active.run(ctx, () => fn(createMemoryRepos(ctx)));
      if (this.options.file) saveState(this.options.file, ctx.state);
      this.state = ctx.state;
      return result;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  read(fn) {
    // Inside a transaction: read its uncommitted writes. Otherwise: the committed snapshot,
    // which is never mutated in place (commits replace it), so the read is consistent.
    const ctx = this.active.getStore() ?? { state: this.state, writable: false, now: this.now };
    return this.active.run(ctx, () => fn(createMemoryRepos(ctx)));
  }

  /** Oracle: repositories on the caller's connection. Here they join its transaction. */
  on(_connection, fn, { write = false } = {}) {
    return write ? this.withTransaction(fn) : this.read(fn);
  }

  async ping() {
    return true;
  }

  async close() {
    // Wait for queued transactions; every commit is already on disk.
    await this.queue;
  }

  /** Test/diagnostic helper: a deep copy of the committed state. */
  snapshot() {
    return structuredClone(this.state);
  }
}
