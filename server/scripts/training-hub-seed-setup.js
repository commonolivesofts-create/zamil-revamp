// First load of the Training Hub setup on TEST, after the tables exist
// (database-changes/20261225_traininghub_tables):
//
//   npm run db:training-hub-seed -- --target=TEST                      dry run: writes nothing
//   npm run db:training-hub-seed -- --target=TEST --apply
//   … --apply --approve-profiles   the positions start with an approved skill profile
//
// It loads data/seed/masterData.js: the IT skills library with its positions into an empty hub,
// and the eligibility rules and settings that are missing. Never people, sessions or requests:
// people come from the Fusion sync. Nothing that exists is changed, so it can be run again.
import { pathToFileURL } from 'node:url';
import { TargetRefused, assertTestDatabase, parseTestTarget } from './lib/testTarget.js';

export function planSeed(argv) {
  const flags = parseTestTarget(argv, ['--apply', '--approve-profiles']);
  return { apply: flags.has('--apply'), approveProfiles: flags.has('--approve-profiles') };
}

/** The state of the setup tables in words. */
export function seedLines({ present, library, master }) {
  return [
    ...Object.entries(present).map(([table, count]) => `${table}: ${count} rows`),
    library
      ? `the library is empty: ${master.categories} categories, ${master.skills} skills and ${master.positions} positions to add`
      : 'the library is in use: it stays as it is',
  ];
}

async function main() {
  const plan = planSeed(process.argv.slice(2));
  const { config } = await import('../src/config/index.js');
  const { closeDatabase, createPool, POOLS, withConnection, withTransaction } =
    await import('../src/database/oracle.js');
  const { createTrainingHubStore } =
    await import('../src/modules/training-hub/data/trainingHub.store.js');
  const { describeMaster, seedMaster } =
    await import('../src/modules/training-hub/data/seed/masterData.js');
  const print = (title, lines) => console.log([title, ...lines.map((l) => `  ${l}`)].join('\n'));
  try {
    await createPool(POOLS.LOW);
    const name = await withConnection(POOLS.LOW, (c) => assertTestDatabase(c, config.env));
    const store = createTrainingHubStore({
      withConnection,
      withTransaction,
      schema: config.trainingHub.dbSchema,
      poolName: POOLS.LOW,
    });
    print(`${plan.apply ? 'Apply' : 'Dry run'} on ${name}`, seedLines(await describeMaster(store)));
    if (!plan.apply) {
      console.log('Nothing was written. Add --apply to load the setup.');
      return;
    }
    const added = await seedMaster(store, { approveProfiles: plan.approveProfiles });
    print('Done', [
      added.library ? 'library and positions added' : 'library left as it was',
      `${added.rules} rules and ${added.settings} settings added`,
    ]);
  } finally {
    await closeDatabase();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { describeStartupError } = await import('./lib/safeErrors.js');
  try {
    await main();
  } catch (error) {
    console.error(
      error instanceof TargetRefused
        ? `Refusing to run: ${error.message}`
        : describeStartupError(error),
    );
    process.exitCode = 2;
  }
}
