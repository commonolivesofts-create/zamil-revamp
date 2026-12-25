// The Training Hub employee sync, run once by an operator on TEST. The server runs the same sync
// every night (TRAINING_HUB_JOBS_ENABLED) and from Setup, Fusion integration.
//
//   npm run fusion:training-hub-sync -- --target=TEST             reads both sides, writes nothing
//   npm run fusion:training-hub-sync -- --target=TEST --apply
//   … --apply --force   also when the extract would deactivate more people than
//                       TRAINING_HUB_FUSION_SYNC_MAX_DROP allows
import { pathToFileURL } from 'node:url';
import { TargetRefused, assertTestDatabase, parseTestTarget } from './lib/testTarget.js';

export function planSync(argv, { mode }) {
  const flags = parseTestTarget(argv, ['--apply', '--force']);
  if (mode === 'mock') {
    throw new TargetRefused('TRAINING_HUB_FUSION_MODE is mock: there is nobody to read');
  }
  return { apply: flags.has('--apply'), force: flags.has('--force') };
}

/** What a sync would do, without doing it. */
export async function previewSync(ctx, source) {
  const { today } = await import('../src/modules/training-hub/domain/context.js');
  const { rows, report, skipped } = await source.fetchEmployees(today(ctx));
  const present = await ctx.store.find('employees');
  const known = new Set(present.map((e) => e.personId));
  const read = new Set(rows.map((r) => r.personId));
  return [
    `${report}: ${rows.length} employees read, ${skipped} rows skipped`,
    `${rows.filter((r) => !known.has(r.personId)).length} new`,
    `${present.filter((e) => e.activeFlag && !read.has(e.personId)).length} to deactivate`,
  ];
}

async function main() {
  const { config } = await import('../src/config/index.js');
  const plan = planSync(process.argv.slice(2), config.trainingHub.fusion);
  const { default: oracledb } = await import('oracledb');
  const { closeDatabase, createPool, POOLS, withConnection, withTransaction } =
    await import('../src/database/oracle.js');
  const { createTrainingHubStore } =
    await import('../src/modules/training-hub/data/trainingHub.store.js');
  const { createEmployeeSource } =
    await import('../src/modules/training-hub/integrations/fusion/employees.js');
  const { systemClock } = await import('../src/modules/training-hub/domain/context.js');
  const { syncEmployees } = await import('../src/modules/training-hub/integrations/fusion/sync.js');
  try {
    await createPool(POOLS.LOW);
    const name = await withConnection(POOLS.LOW, (c) => assertTestDatabase(c, config.env));
    const store = createTrainingHubStore({
      withConnection,
      withTransaction,
      schema: config.trainingHub.dbSchema,
      poolName: POOLS.LOW,
    });
    const source = createEmployeeSource(config.trainingHub.fusion, {
      withConnection,
      poolName: POOLS.LOW,
      outFormat: oracledb.OUT_FORMAT_OBJECT,
    });
    const ctx = { store, clock: systemClock, actor: null, permissions: Object.freeze([]) };
    if (!plan.apply) {
      console.log(`Dry run on ${name}`);
      console.log((await previewSync(ctx, source)).map((line) => `  ${line}`).join('\n'));
      console.log('Nothing was written. Add --apply to run the sync.');
      return;
    }
    const result = await syncEmployees(ctx, source, {
      force: plan.force,
      maxDrop: config.trainingHub.fusion.maxDrop,
    });
    console.log(`${result.statusCode} on ${name}: ${result.message}`);
    if (result.statusCode !== 'SUCCESS') process.exitCode = 1;
    else {
      console.log(
        `  ${result.inserted} new, ${result.updated} changed, ${result.deactivated} deactivated`,
      );
    }
  } finally {
    await closeDatabase();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { describeStartupError } = await import('./lib/safeErrors.js');
  try {
    await main();
  } catch (error) {
    // FusionError and the sync's own refusals (AppError 4xx) are written for people to read.
    const readable =
      error?.name === 'FusionError' || (error?.statusCode >= 400 && error.statusCode < 500);
    console.error(
      error instanceof TargetRefused
        ? `Refusing to run: ${error.message}`
        : readable
          ? error.message
          : describeStartupError(error),
    );
    process.exitCode = 2;
  }
}
