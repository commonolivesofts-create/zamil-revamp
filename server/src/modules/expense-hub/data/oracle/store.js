// ExpenseHub data access on the main server's LOW pool: the same interface as the memory store
// (data/memory/store.js). The EH_* tables are read schema-qualified when EXPENSE_HUB_DB_SCHEMA
// names their owner, never through a second pool.
//
// Concurrency: the memory store runs transactions one after the other; here they overlap (READ
// COMMITTED). A service therefore locks what it decides on, with getForUpdate() or locks, always in
// this order so that transactions wait for each other instead of deadlocking:
//   job or setup lock (EH_LOCKS) → report → expenses by id → receipts → audit → Quick Pay
//   → its invoice → send claim (EH_LOCKS) → document number (EH_DOC_SEQUENCES)
import { AsyncLocalStorage } from 'node:async_hooks';
import {
  POOLS,
  withConnection as mainWithConnection,
  withTransaction as mainWithTransaction,
} from '../../../../database/oracle.js';
import { batchWrites } from '../../../../database/writeBatch.js';
import { createOracleRepos } from './repos.js';
import { ownerPrefix } from './schema.js';
import { OracleContext } from './table.js';

/**
 * @param {object} [options]
 * @param {{ withConnection?: Function, withTransaction?: Function }} [options.db]
 * @param {string|null} [options.schema] owner of the EH_* tables (null = the server's own schema)
 * @param {() => Date} [options.clock]
 */
export function createOracleDataLayer({ db = {}, schema = null, clock = () => new Date() } = {}) {
  const withConnection = db.withConnection ?? mainWithConnection;
  const withTransaction = db.withTransaction ?? mainWithTransaction;
  const prefix = ownerPrefix(schema);
  const active = new AsyncLocalStorage();
  const now = () => clock().toISOString();

  /** The enclosing read or transaction of this async flow, if it is still open. */
  const current = () => {
    const ctx = active.getStore();
    return ctx && !ctx.closed ? ctx : undefined;
  };
  const run = async (opened, writable, fn) => {
    // Writes a service issues together go to the database in one round trip.
    const connection = writable ? batchWrites(opened) : opened;
    const ctx = new OracleContext({ connection, writable, prefix, now });
    try {
      return await active.run(ctx, () => fn(createOracleRepos(ctx)));
    } finally {
      ctx.closed = true;
    }
  };

  return {
    mode: 'oracle',

    withTransaction(fn) {
      const outer = current();
      if (outer?.writable) return fn(createOracleRepos(outer));
      // Not cancelled when the browser disconnects: the transaction that records an invoice just
      // created in Fusion must still run.
      return withTransaction(POOLS.LOW, (connection) => run(connection, true, fn), {
        signal: null,
      });
    },

    read(fn) {
      const outer = current();
      if (outer) return fn(createOracleRepos(outer));
      return withConnection(POOLS.LOW, (connection) => run(connection, false, fn));
    },

    /**
     * Repositories on a connection someone else opened and commits (Workflow Manager V2 calling
     * the claim's form handler). When that is the connection of the enclosing transaction, as
     * during a submit, its repositories are used.
     */
    on(connection, fn, { write = false } = {}) {
      const outer = current();
      if (outer?.connection === connection && (outer.writable || !write)) {
        return fn(createOracleRepos(outer));
      }
      return run(connection, write, fn);
    },

    async ping() {
      await withConnection(POOLS.LOW, (connection) => connection.execute('SELECT 1 FROM dual'));
      return true;
    },

    // The pool belongs to the main server.
    async close() {},
  };
}
