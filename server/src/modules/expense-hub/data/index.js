// Picks the data layer. Nothing else imports a concrete store.
import path from 'node:path';
import { loadState } from './memory/persist.js';
import { MemoryDataLayer } from './memory/store.js';
import { createOracleDataLayer } from './oracle/store.js';
import { seedDatabase } from './seed/index.js';

/** @param {{ dataMode: string, dbSchema: string|null, dataFile: string }} config */
export function createDataLayer(config, db, logger) {
  return config.dataMode === 'memory'
    ? createMemoryDataLayer({ file: config.dataFile, logger })
    : createOracleDataLayer({ db, schema: config.dbSchema });
}

/**
 * Memory mode (never in production): demo people and mock Fusion data in a local file, so the
 * module can be tried before its Oracle tables exist. The seed runs before the first read.
 */
export function createMemoryDataLayer({ file, logger }) {
  const existing = file ? loadState(path.resolve(file)) : undefined;
  const store = new MemoryDataLayer({
    file: file ? path.resolve(file) : undefined,
    initialState: existing,
  });
  if (existing) return store;
  let seeding;
  const ready = () =>
    (seeding ??= seedDatabase(store).then((summary) =>
      logger?.info(summary, 'ExpenseHub demo data loaded'),
    ));
  return {
    mode: 'memory',
    read: async (fn) => (await ready(), store.read(fn)),
    withTransaction: async (fn) => (await ready(), store.withTransaction(fn)),
    on: async (connection, fn, options) => (await ready(), store.on(connection, fn, options)),
    ping: () => store.ping(),
    close: () => store.close(),
  };
}
