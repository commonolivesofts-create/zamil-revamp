// Finished sessions and account-action tokens — `npm run auth:purge -- --days=<N> [--apply]`.
// Without --apply it only counts what is eligible. The retention period is a policy decision, so
// there is no default: pass the approved number of days (at least 7; 90 is the recommendation,
// run weekly off-hours: `npm run auth:purge -- --days=90 --apply`). Safe to run repeatedly;
// schedule it off-hours with the operating system's scheduler once a period is approved.
// The security audit log is never touched. Prints counts only.
import { config } from '../src/config/index.js';
import { closeDatabase, createPool, POOLS, withConnection } from '../src/database/oracle.js';
import { validateWallet } from '../src/database/wallet.js';
import { purgeFinishedAuthRows } from '../src/modules/auth/retention.js';

const arg = (name) => process.argv.find((value) => value.startsWith(`--${name}`));
const days = Number(arg('days=')?.split('=')[1]);
const apply = Boolean(arg('apply'));

const { database } = config;
let exitCode = 0;
try {
  validateWallet(database.walletDir, [database.pools.LOW.alias], database.walletPassword);
  await createPool(POOLS.LOW);
  const result = await purgeFinishedAuthRows((work) => withConnection(POOLS.LOW, work), {
    retentionDays: days,
    apply,
  });
  const verb = apply ? 'deleted' : 'eligible (dry run, pass --apply to delete)';
  console.log(`Sessions ${verb}: ${result.sessions}; tokens ${verb}: ${result.tokens}.`);
} catch (error) {
  console.error(`Auth purge failed: ${error.message}`);
  exitCode = 1;
} finally {
  await closeDatabase();
}
process.exitCode = exitCode;
