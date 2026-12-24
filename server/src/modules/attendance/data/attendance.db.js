// Attendance data access on the main server's Oracle pools (replaces the standalone app's own
// `adw` pool). Every value is a bind; statement text comes only from this module's repositories.
// LOW serves lists and lookups; HIGH (the analytical pool) serves exports and the dashboard,
// which scan whole tables. Writes (later slices) use `tx`, one connection per transaction.
import { AsyncLocalStorage } from 'node:async_hooks';
import oracledb from 'oracledb';

import { attendanceTables } from './tables.js';

/** Rows per round trip for report-pool reads (exports). */
const EXPORT_FETCH_ARRAY_SIZE = 1000;

/**
 * @param {object} deps
 * @param {Function} deps.withConnection main `withConnection(poolName, work)`
 * @param {Function} [deps.withTransaction] main `withTransaction(poolName, work)`
 * @param {string|null} [deps.schema] owner of the XX_DIGI_* tables (null = own schema)
 * @param {string} [deps.poolName] pool for lists and writes
 * @param {string|null} [deps.reportPoolName] pool for exports and the dashboard (null = poolName)
 */
export function createAttendanceDb({
  withConnection,
  withTransaction,
  schema = null,
  poolName = 'LOW',
  reportPoolName = null,
}) {
  const tables = attendanceTables(schema);
  const als = new AsyncLocalStorage();
  const pools = Object.freeze({ low: poolName, high: reportPoolName ?? poolName });

  /**
   * Runs one statement and returns its rows as objects.
   * @param {'low'|'high'} pool
   * @param {string} sql
   * @param {Record<string, string|number|null>} [binds]
   * @returns {Promise<Record<string, unknown>[]>}
   */
  async function query(pool, sql, binds = {}) {
    // Exports read thousands of rows on the report pool; the driver's default of 100 rows per
    // round trip costs ~200 ms each over the VPN, so fetch in larger batches there.
    const options = {
      outFormat: oracledb.OUT_FORMAT_OBJECT,
      ...(pool === 'high'
        ? { fetchArraySize: EXPORT_FETCH_ARRAY_SIZE, prefetchRows: EXPORT_FETCH_ARRAY_SIZE + 1 }
        : {}),
    };
    const txConnection = als.getStore();
    const result = txConnection
      ? await txConnection.execute(sql, binds, options)
      : await withConnection(pools[pool] ?? pools.low, (connection) =>
          connection.execute(sql, binds, options),
        );
    return result?.rows ?? [];
  }

  /** Runs `work` in one transaction on the write pool; nested `query` calls share it. */
  async function tx(work) {
    if (als.getStore()) return work();
    if (!withTransaction) throw new Error('Attendance db: no transaction helper');
    return withTransaction(poolName, (connection) => als.run(connection, work));
  }

  /**
   * One write statement on the current transaction's connection (rowsAffected, outBinds). Writes
   * outside `tx` are refused: the main pools do not autocommit, so they would be lost.
   * @param {string} sql
   * @param {Record<string, unknown>} [binds]
   */
  async function execute(sql, binds = {}) {
    const txConnection = als.getStore();
    if (!txConnection) throw new Error('Attendance db: writes must run inside tx()');
    return txConnection.execute(sql, binds, { outFormat: oracledb.OUT_FORMAT_OBJECT });
  }

  return Object.freeze({ tables, pools, query, execute, tx });
}

/* ---- row readers (the standalone app's db/oracle.ts) ---- */

/** A column as string | null. */
export const str = (value) => (value === null || value === undefined ? null : String(value));

/** A column as number | null (non-numeric = null). */
export const num = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** CI3 serializeRow "clean": trimmed text, empty -> null. */
export const clean = (value) => {
  const text = str(value);
  return text === null || text === '' ? null : text.trim();
};
