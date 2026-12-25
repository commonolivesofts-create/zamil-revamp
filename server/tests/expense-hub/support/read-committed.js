// A data layer whose transactions really overlap, as on Oracle: READ COMMITTED reads, row locks held
// until commit, an UPDATE that waits for the row and then runs again on its new content. The rows
// and rules are the memory repositories'. Between two repository calls other work gets a turn, in
// an order that depends on `seed`, so a race the services do not guard against shows up in a test.
//
// It is a model of Oracle, not Oracle: unique keys are checked at commit instead of making the
// second insert wait, and the locks are those the repositories ask for by design.
// `unsafe: true` drops the locks and the version check, to prove that the tests can fail.
import { AsyncLocalStorage } from 'node:async_hooks';
import { createMemoryRepos } from '../../../src/modules/expense-hub/data/memory/repos.js';
import { EhError } from '../../../src/modules/expense-hub/expenseHub.errors.js';

/** Far longer than any test transaction: reaching it means a deadlock. */
const LOCK_WAIT_MS = 3000;
const LOCKING = new Set(['getForUpdate', 'listForUpdate', 'acquire', 'claim']);

function random(seed) {
  let state = seed * 7919 + 1;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

const isEntity = (row) => row !== null && typeof row === 'object' && 'version' in row;

export class ReadCommittedDataLayer {
  mode = 'read-committed';
  active = new AsyncLocalStorage();
  /** Lock name → holding transaction. */
  held = new Map();
  waits = 0;
  timeouts = 0;

  /** @param {{ state: object, clock?: () => Date, seed?: number, unsafe?: boolean }} options */
  constructor({ state, clock = () => new Date(), seed = 1, unsafe = false }) {
    this.state = structuredClone(state);
    this.now = () => clock().toISOString();
    this.next = random(seed);
    this.unsafe = unsafe;
  }

  /** Whether the calling code is inside a transaction or read, i.e. holds a connection. */
  busy() {
    return Boolean(this.active.getStore());
  }

  async pause() {
    for (let i = Math.floor(this.next() * 4); i >= 0; i -= 1) {
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
    }
  }

  read(fn) {
    const outer = this.active.getStore();
    if (outer) return fn(this.repos(outer));
    const tx = { writable: false, rows: new Map(), docs: new Map(), locks: new Set() };
    return this.active.run(tx, () => fn(this.repos(tx)));
  }

  async withTransaction(fn) {
    const outer = this.active.getStore();
    if (outer?.writable) return fn(this.repos(outer));
    const tx = {
      writable: true,
      rows: new Map(),
      docs: new Map(),
      locks: new Set(),
      seen: new Map(),
    };
    return this.active.run(tx, async () => {
      try {
        const result = await fn(this.repos(tx));
        await this.pause();
        this.commit(tx);
        return result;
      } finally {
        for (const name of tx.locks) this.held.delete(name);
      }
    });
  }

  /** Workflow Manager V2 calls the claim's handler on its own transaction. */
  on(_connection, fn, { write = false } = {}) {
    return write ? this.withTransaction(fn) : this.read(fn);
  }

  repos(tx) {
    const template = createMemoryRepos({ state: this.state, writable: false, now: this.now });
    return Object.fromEntries(
      Object.keys(template).map((repo) => [
        repo,
        new Proxy(template[repo], {
          get: (target, method) =>
            typeof target[method] === 'function'
              ? (...args) => this.call(tx, repo, method, args)
              : target[method],
        }),
      ]),
    );
  }

  /** Committed rows as of now, with this transaction's own writes on top. */
  view(tx) {
    const tables = Object.fromEntries(
      Object.entries(this.state.tables).map(([name, rows]) => [name, { ...rows }]),
    );
    for (const { table, key, row } of tx.rows.values()) {
      if (row === undefined) delete tables[table][key];
      else tables[table][key] = row;
    }
    const sequences = { ...this.state.sequences };
    for (const [name, value] of tx.docs) sequences[name] = value;
    return { tables, sequences };
  }

  async call(tx, repo, method, args) {
    await this.pause();
    if (repo === 'sequences') await this.lock(tx, `doc|${args[0]}`);
    if (repo === 'locks' && LOCKING.has(method)) await this.lock(tx, `locks|${args[0]}`);
    for (;;) {
      const state = this.view(tx);
      const before = Object.fromEntries(
        Object.entries(state.tables).map(([name, rows]) => [name, { ...rows }]),
      );
      const beforeSequences = { ...state.sequences };
      const repos = createMemoryRepos({ state, writable: tx.writable, now: this.now });
      const result = await repos[repo][method](
        ...(method === 'update' ? this.guarded(tx, repo, args) : args),
      );

      // Identities are handed out at once and never twice, whatever happens to the transaction.
      for (const [name, value] of Object.entries(state.sequences)) {
        if (name.startsWith('identity:')) this.state.sequences[name] = value;
      }
      const keyOf = (row) => repos[repo].table.def.key(row);
      const writes = [];
      for (const [table, rows] of Object.entries(state.tables)) {
        const old = before[table];
        for (const key of Object.keys(rows)) {
          if (rows[key] !== old[key])
            writes.push({ table, key, row: rows[key], fresh: !(key in old) });
        }
        for (const key of Object.keys(old)) {
          if (!(key in rows)) writes.push({ table, key, row: undefined });
        }
      }
      const wanted = writes.filter((w) => !w.fresh).map((w) => `${w.table}|${w.key}`);
      if (LOCKING.has(method) && repo !== 'locks') {
        for (const row of [result].flat().filter(Boolean)) wanted.push(`${repo}|${keyOf(row)}`);
      }
      let waited = false;
      for (const name of wanted.sort()) waited = (await this.lock(tx, name)) || waited;
      if (waited) continue; // Oracle restarts the statement on the row's new content.

      for (const w of writes) tx.rows.set(`${w.table}|${w.key}`, w);
      for (const [name, value] of Object.entries(state.sequences)) {
        if (value === beforeSequences[name]) continue;
        if (!name.startsWith('identity:')) tx.docs.set(name, value);
      }
      if (tx.seen) this.see(tx, repo, method, result, keyOf);
      return result;
    }
  }

  /** The Oracle repositories' update(): the row must be as this transaction first read it. */
  guarded(tx, repo, [key, patch, opts]) {
    if (this.unsafe || !opts || opts.expectedVersion !== undefined) return [key, patch, opts];
    const id = typeof key === 'object' ? Object.values(key).join('|') : key;
    const expectedVersion = tx.seen.get(`${repo}|${id}`);
    return [key, patch, expectedVersion === undefined ? opts : { ...opts, expectedVersion }];
  }

  see(tx, repo, method, result, keyOf) {
    const replace = LOCKING.has(method) || method === 'update';
    for (const row of [result].flat().filter(isEntity)) {
      const id = `${repo}|${keyOf(row)}`;
      if (replace || !tx.seen.has(id)) tx.seen.set(id, row.version);
    }
  }

  /** Resolves to whether it had to wait for another transaction. */
  async lock(tx, name) {
    if (!tx.writable || tx.locks.has(name) || (this.unsafe && !name.startsWith('doc|')))
      return false;
    const giveUpAt = Date.now() + LOCK_WAIT_MS;
    let waited = false;
    while (this.held.has(name)) {
      if (!waited) this.waits += 1;
      waited = true;
      if (Date.now() > giveUpAt) {
        this.timeouts += 1;
        throw new EhError('VERSION_CONFLICT', `lock wait timeout on ${name}`);
      }
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
    }
    this.held.set(name, tx);
    tx.locks.add(name);
    return waited;
  }

  commit(tx) {
    const next = this.view(tx);
    // Unique keys against what others committed meanwhile.
    const repos = createMemoryRepos({ state: next, writable: true, now: this.now });
    for (const { table, key, row } of tx.rows.values()) {
      if (row !== undefined) repos[table]?.table?.checkConstraints(row, key);
    }
    this.state.tables = next.tables;
    for (const [name, value] of tx.docs) this.state.sequences[name] = value;
  }

  async close() {}
}
