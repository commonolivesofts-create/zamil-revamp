import oracledb from 'oracledb';
import { config } from '../config/index.js';
import { AppError } from '../shared/errors/AppError.js';
import { logger } from '../shared/logger/index.js';
import {
  createClientAbortedError,
  getRequestSignal,
  throwIfAborted,
} from '../shared/utils/requestContext.js';
import { validateWallet } from './wallet.js';

/**
 * Rows are sent with the answer to the query itself. By default the driver takes two rows and asks
 * again for the rest, so every longer list cost a second round trip to the cloud database (about
 * 0.2 s). Only rows that exist are sent; a statement may still set its own numbers.
 */
oracledb.prefetchRows = 1000;
oracledb.fetchArraySize = 1000;

/**
 * Named pools on the same ADW database. LOW serves ordinary APIs and all write
 * transactions; HIGH is reserved for approved analytical/reporting queries.
 */
export const POOLS = Object.freeze({ LOW: 'LOW', HIGH: 'HIGH' });

/**
 * Creates one named Thin-mode pool. The alias is resolved through tnsnames.ora
 * immediately; connections are opened in the background, so an unreachable database
 * surfaces on the first acquisition rather than here.
 */
export function createPool(name, db = config.database) {
  const pool = db.pools[name];

  return oracledb.createPool({
    poolAlias: name,
    user: db.user,
    password: db.password,
    connectString: pool.alias,
    configDir: db.walletDir,
    walletLocation: db.walletDir,
    walletPassword: db.walletPassword,
    connectTimeout: db.connectTimeout,
    stmtCacheSize: db.stmtCacheSize,
    enableStatistics: db.enableStatistics,
    poolMin: pool.poolMin,
    poolMax: pool.poolMax,
    poolIncrement: pool.poolIncrement ?? 1,
    poolTimeout: pool.poolTimeout ?? 60,
    queueMax: pool.queueMax,
    queueTimeout: pool.queueTimeout,
  });
}

/** Validates the wallet and creates both pools once for this process. */
export async function initializeDatabase(db = config.database) {
  validateWallet(
    db.walletDir,
    Object.values(db.pools).map((pool) => pool.alias),
    db.walletPassword,
  );

  try {
    for (const name of Object.values(POOLS)) {
      await createPool(name, db);
    }
  } catch (error) {
    await closeDatabase();
    throw error;
  }
}

function findPool(name) {
  try {
    return oracledb.getPool(name);
  } catch {
    return undefined;
  }
}

export async function closeDatabase(drainTimeSeconds = 0) {
  await Promise.all(Object.values(POOLS).map((name) => findPool(name)?.close(drainTimeSeconds)));
}

async function release(connection) {
  try {
    await connection.close();
  } catch (error) {
    logger.error({ err: error }, 'Failed to release Oracle connection');
  }
}

async function acquireConnectionWithAbort(pool, signal) {
  const get = async () => {
    try {
      return await pool.getConnection();
    } catch {
      throwIfAborted(signal);
      // Bounded retry for transient cold-start or queue contention: if the pool is
      // completing its initial TLS handshake or recovering, retry once to absorb the delay.
      await new Promise((resolve) => setTimeout(resolve, 200));
      throwIfAborted(signal);
      return pool.getConnection();
    }
  };

  if (!signal) {
    return get();
  }

  throwIfAborted(signal);
  const acquisition = get();

  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(createClientAbortedError(signal.reason));
    signal.addEventListener('abort', onAbort, { once: true });
  });

  try {
    return await Promise.race([acquisition, aborted]);
  } catch (error) {
    // Release a connection that resolves after queue-wait cancellation instead of leaking it.
    if (error?.code === 'CLIENT_CLOSED_REQUEST') {
      acquisition.then(release, () => {});
    }
    throw error;
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

/**
 * Runs `work` with a connection from the named pool and always releases it.
 * Acquisition failures (database unreachable, queue full or timed out) become a 503.
 * Read-only calls respect client-disconnect `AbortSignal`s before queue entry, during
 * pool-queue waits, and via `connection.breakExecution()` while never releasing mid-query.
 * Every database round trip is bounded by the pool's `callTimeoutMs` (ORACLE_*_CALL_TIMEOUT_MS;
 * 0 = none): the driver cancels a call that runs longer (NJS-123, answered as 503), so one slow
 * statement cannot hold one of the pool's few connections indefinitely. The connection's own
 * setting is restored before it returns to the pool (code that sets its own limit, such as the
 * data-dictionary reads, keeps working).
 */
export async function withConnection(
  poolName,
  work,
  { signal = getRequestSignal(), cancellable = true } = {},
) {
  throwIfAborted(signal);

  const pool = findPool(poolName);
  let connection;

  try {
    if (!pool) throw new Error(`Oracle pool ${poolName} is not initialized`);
    connection = await acquireConnectionWithAbort(pool, signal);
  } catch (error) {
    if (error?.code === 'CLIENT_CLOSED_REQUEST') {
      throw error;
    }
    throw new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'The service is temporarily unavailable',
      undefined,
      { cause: error },
    );
  }

  let onAbortExecution;
  if (cancellable && signal) {
    onAbortExecution = () => {
      if (typeof connection.breakExecution === 'function') {
        Promise.resolve(connection.breakExecution()).catch(() => {});
      }
    };
    if (signal.aborted) {
      await release(connection);
      throw createClientAbortedError(signal.reason);
    }
    signal.addEventListener('abort', onAbortExecution, { once: true });
  }

  const callTimeoutMs = config.database.pools[poolName]?.callTimeoutMs ?? 0;
  const previousCallTimeout = connection.callTimeout;
  if (callTimeoutMs > 0) connection.callTimeout = callTimeoutMs;

  try {
    return await work(connection);
  } catch (error) {
    if (cancellable && signal?.aborted) {
      throw createClientAbortedError(error);
    }
    throw error;
  } finally {
    if (onAbortExecution && signal) {
      signal.removeEventListener('abort', onAbortExecution);
    }
    if (callTimeoutMs > 0) {
      try {
        connection.callTimeout = previousCallTimeout;
      } catch {
        // A connection broken by the timeout is discarded by the pool on release anyway.
      }
    }
    await release(connection);
  }
}

/**
 * Service-owned transaction: every repository call inside `work` must use the given
 * connection. Commits once on success, rolls back on any failure. The pool is fixed
 * for the whole transaction; writes belong on LOW and are never interrupted mid-flight.
 */
export function withTransaction(poolName, work, { signal = getRequestSignal() } = {}) {
  return withConnection(
    poolName,
    async (connection) => {
      try {
        const result = await work(connection);
        await connection.commit();
        return result;
      } catch (error) {
        try {
          await connection.rollback();
        } catch (rollbackError) {
          logger.error({ err: rollbackError }, 'Oracle rollback failed');
        }
        throw error;
      }
    },
    { signal, cancellable: false },
  );
}

/**
 * Bounded, read-only connectivity check for one pool. The deadline covers both
 * acquisition and execution; a connection acquired after the deadline is released.
 */
export async function probePool(poolName, timeoutMs) {
  const pool = findPool(poolName);
  if (!pool) throw new Error(`Oracle pool ${poolName} is not initialized`);

  const startedAt = Date.now();
  const acquisition = pool.getConnection();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Timed out acquiring a ${poolName} connection`)),
      timeoutMs,
    );
  });

  let connection;
  try {
    connection = await Promise.race([acquisition, deadline]);
  } catch (error) {
    acquisition.then(release, () => {});
    throw error;
  } finally {
    clearTimeout(timer);
  }

  // callTimeout persists on pooled connections, so it is restored before release.
  const previousCallTimeout = connection.callTimeout;
  try {
    connection.callTimeout = Math.max(1, timeoutMs - (Date.now() - startedAt));
    await connection.execute('SELECT 1 FROM DUAL');
  } finally {
    connection.callTimeout = previousCallTimeout;
    await release(connection);
  }
}

/** Probes both pools in parallel; returns `{ LOW: boolean, HIGH: boolean }`. */
export async function checkDatabaseReadiness(
  timeoutMs = Math.max(config.health.readyTimeoutMs, (config.database.connectTimeout + 5) * 1000),
) {
  const names = Object.values(POOLS);
  const results = await Promise.all(
    names.map(async (name) => {
      try {
        await probePool(name, timeoutMs);
        return true;
      } catch (error) {
        logger.warn({ err: error, pool: name }, 'Oracle readiness check failed');
        return false;
      }
    }),
  );

  return Object.fromEntries(names.map((name, index) => [name, results[index]]));
}
