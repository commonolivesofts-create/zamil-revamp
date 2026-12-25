// First load of the ExpenseHub setup on TEST, after the tables exist (cutover step 4):
//
//   node --env-file-if-exists=.env scripts/expense-hub-seed-setup.js --target=TEST            (dry run)
//   node --env-file-if-exists=.env scripts/expense-hub-seed-setup.js --target=TEST --apply
//   … --target=TEST --apply --with-fusion   also imports people, accounts, trips, Quick Pays and
//                                           rates from Fusion, then creates the expense types
//
// It uses data/seed/live.js: system options, approval rules and audit rules; never demo people. A
// table that already holds rows is left alone, so it can be run again. Without --with-fusion the
// imports are run from the Integrations page, and the expense types are entered in Setup.
import { pathToFileURL } from 'node:url';
import { SETUP_ROWS } from '../src/modules/expense-hub/data/seed/live.js';
import { TargetRefused, assertTestDatabase, parseTestTarget } from './lib/testTarget.js';

const FLAGS = ['--apply', '--with-fusion'];

/** Refuses a run whose flags and configuration do not fit together. */
export function planSeed(argv, { dataMode, fusion }) {
  const flags = parseTestTarget(argv, FLAGS);
  const withFusion = flags.has('--with-fusion');
  if (dataMode !== 'oracle') throw new TargetRefused('EXPENSE_HUB_DATA_MODE is not oracle');
  // The mock client would load its demo employees into the database.
  if (withFusion && fusion.mode !== 'live') {
    throw new TargetRefused('--with-fusion needs EXPENSE_HUB_FUSION_MODE=live');
  }
  return { apply: flags.has('--apply'), withFusion };
}

/** What is in the setup tables now, and what a run would add. */
export async function describeSetup(data) {
  return data.read(async (r) => {
    const lines = [];
    const options = (await r.systemOptions.list()).length;
    for (const [repo, rows] of Object.entries(SETUP_ROWS)) {
      const present = (await r[repo].list()).length;
      // seedLiveSetup() decides on the system options alone.
      lines.push(`${repo}: ${present} rows${options ? '' : `, ${rows.length} to add`}`);
    }
    lines.push(`expenseTypes: ${(await r.expenseTypes.list()).length} rows`);
    lines.push(`employees: ${await r.employees.count()} rows`);
    return lines;
  });
}

async function main() {
  const { config } = await import('../src/config/index.js');
  const { closeDatabase, createPool, POOLS, withConnection } =
    await import('../src/database/oracle.js');
  const { createOracleDataLayer } = await import('../src/modules/expense-hub/data/oracle/store.js');
  const { bootstrapLive, seedLiveSetup } =
    await import('../src/modules/expense-hub/data/seed/live.js');

  const plan = planSeed(process.argv.slice(2), config.expenseHub);
  let failedJobs = 0;
  const print = (title, lines) => console.log([title, ...lines.map((l) => `  ${l}`)].join('\n'));
  try {
    await createPool(POOLS.LOW);
    const name = await withConnection(POOLS.LOW, (c) => assertTestDatabase(c, config.env));
    const data = createOracleDataLayer({ schema: config.expenseHub.dbSchema });
    print(`${plan.apply ? 'Apply' : 'Dry run'} on ${name}`, await describeSetup(data));
    if (!plan.apply) {
      console.log('Nothing was written. Add --apply to load the setup.');
      return;
    }
    await seedLiveSetup(data);
    if (plan.withFusion) {
      const { createExpenseHubServices } =
        await import('../src/modules/expense-hub/expenseHub.services.js');
      const { logger } = await import('../src/shared/logger/index.js');
      const services = createExpenseHubServices({ config: config.expenseHub, data, logger });
      try {
        await bootstrapLive({
          data,
          jobs: services.jobs,
          logger: {
            info({ job, status, rowsRead, error }, message) {
              if (status === 'ERROR') failedJobs += 1;
              console.log(
                job ? `  ${job}: ${status}, ${rowsRead ?? 0} rows ${error ?? ''}` : `  ${message}`,
              );
            },
          },
        });
      } finally {
        await services.receipts.close();
      }
    }
    print('Now', await describeSetup(data));
    if (failedJobs) process.exitCode = 1;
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
