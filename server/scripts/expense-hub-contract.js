// The ExpenseHub repository contract on the real TEST database, for the person who has just run
// database-changes/20261224_expensehub_tables/01-migration.sql there:
//
//   node --env-file-if-exists=.env scripts/expense-hub-contract.js --target=TEST
//
// It runs the specs of tests/expense-hub/support (repositories, integrity triggers) on one
// connection and two lock specs on two connections. NOTHING IS COMMITTED: every spec ends in a
// rollback; only identity values are used up. It refuses to start unless the database is TEST
// (its own DB_NAME) and every EH_* table exists and is empty, so it can never touch real claims.
import { AsyncLocalStorage } from 'node:async_hooks';
import { config } from '../src/config/index.js';
import { closeDatabase, createPool, POOLS, withConnection } from '../src/database/oracle.js';
import { SCHEMA, ownerPrefix } from '../src/modules/expense-hub/data/oracle/schema.js';
import { createOracleDataLayer } from '../src/modules/expense-hub/data/oracle/store.js';
import { describeStartupError, oracleErrorCode } from './lib/safeErrors.js';
import { TargetRefused, assertTestDatabase, parseTestTarget } from './lib/testTarget.js';

/** `connection` as the `db` of the data layer: a savepoint where the server would commit. */
function uncommitted(connection) {
  let queue = Promise.resolve();
  const inside = new AsyncLocalStorage();
  const exclusive = (fn) => {
    if (inside.getStore())
      throw new Error('a second connection was asked for inside a transaction');
    const next = queue.then(() => inside.run(true, fn));
    queue = next.catch(() => undefined);
    return next;
  };
  return {
    withConnection: (_pool, fn) => exclusive(() => fn(connection)),
    withTransaction: (_pool, fn) =>
      exclusive(async () => {
        await connection.execute('SAVEPOINT eh_contract');
        try {
          return await fn(connection);
        } catch (error) {
          await connection.execute('ROLLBACK TO SAVEPOINT eh_contract');
          throw error;
        }
      }),
  };
}

async function assertEmptyTables(connection, prefix) {
  for (const { table } of Object.values(SCHEMA)) {
    let rows;
    try {
      ({ rows } = await connection.execute(`SELECT COUNT(*) FROM ${prefix}${table}`));
    } catch (error) {
      throw new TargetRefused(`${table} cannot be read (${oracleErrorCode(error) ?? 'error'})`);
    }
    if (rows[0][0] > 0) throw new TargetRefused(`${table} already holds ${rows[0][0]} rows`);
  }
}

const settledWithin = (promise, ms) =>
  Promise.race([
    promise.then(
      () => true,
      () => true,
    ),
    new Promise((resolve) => {
      setTimeout(resolve, ms, false);
    }),
  ]);

async function runSpecs(first, second, schema) {
  const { afterEach, describe, expect, it } = await import('../tests/expense-hub/support/spec.js');
  const { describeRepositoryContract } =
    await import('../tests/expense-hub/support/repository.contract.js');
  const { describeTriggerContract } =
    await import('../tests/expense-hub/support/triggers.contract.js');
  const prefix = ownerPrefix(schema);
  const layer = (connection) => createOracleDataLayer({ db: uncommitted(connection), schema });
  const makeDataLayer = async () => {
    await first.rollback();
    return layer(first);
  };

  await describe('ExpenseHub on Oracle TEST (nothing is committed)', () => {
    afterEach(async () => {
      await first.rollback();
      await second.rollback();
    });

    describeRepositoryContract('oracle', makeDataLayer);
    describeTriggerContract('oracle', makeDataLayer, (_data, sql) =>
      first.execute(sql.replace('{owner}', prefix)),
    );

    describe('two sessions', () => {
      it('the second waits for a document number until the first ends, then gets it', async () => {
        const [a, b] = [layer(first), layer(second)];
        expect(await a.withTransaction((r) => r.sequences.next('CONTRACT'))).toBe(1);
        const waiting = b.withTransaction((r) => r.sequences.next('CONTRACT'));
        expect(await settledWithin(waiting, 1000)).toBe(false);
        await first.rollback();
        expect(await waiting).toBe(1);
      });

      it('the second waits for a named lock until the first ends', async () => {
        const [a, b] = [layer(first), layer(second)];
        expect(await a.withTransaction((r) => r.locks.claim('CONTRACT', 60_000))).toEqual(
          expect.any(String),
        );
        const waiting = b.withTransaction((r) => r.locks.claim('CONTRACT', 60_000));
        expect(await settledWithin(waiting, 1000)).toBe(false);
        await first.rollback();
        expect(await waiting).toEqual(expect.any(String));
      });
    });
  });
}

try {
  parseTestTarget(process.argv.slice(2));
  const schema = config.expenseHub.dbSchema;
  await createPool(POOLS.LOW);
  await withConnection(POOLS.LOW, async (first) => {
    const name = await assertTestDatabase(first, config.env);
    await assertEmptyTables(first, ownerPrefix(schema));
    console.log(`Database ${name}: every EH_* table exists and is empty.`);
    await withConnection(POOLS.LOW, async (second) => {
      try {
        await runSpecs(first, second, schema);
      } finally {
        await second.rollback();
        await first.rollback();
      }
    });
    await assertEmptyTables(first, ownerPrefix(schema));
    console.log('Every EH_* table is still empty.');
  });
} catch (error) {
  console.error(
    error instanceof TargetRefused
      ? `Refusing to run: ${error.message}`
      : describeStartupError(error),
  );
  process.exitCode = 2;
} finally {
  await closeDatabase();
}
