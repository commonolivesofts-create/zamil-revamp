// Workflow Manager V2 — reminders, escalations and waiting e-mails (`npm run wf2:sla-sweep`).
// Optional: schedule it (for example every hour) with the operating system's scheduler; the same
// action exists for administrators as "Run reminders and escalations now" (RECOVERY:MANAGE).
// Safe to run repeatedly or twice at once: each task is handled under its request lock, and each
// e-mail has a unique dedupe key. Escalation only informs; it never approves or moves a task.
// Prints counts only; no names or addresses.
import { config } from '../src/config/index.js';
import { closeDatabase, createPool, POOLS, withConnection } from '../src/database/oracle.js';
import { validateWallet } from '../src/database/wallet.js';
import { findDatabaseName } from '../src/modules/notifications/databaseIdentity.repository.js';
import { createUnconfiguredDelivery } from '../src/modules/notifications/delivery.js';
import { createSmtpDelivery } from '../src/modules/notifications/smtpDelivery.js';
import { createRecoveryService } from '../src/modules/workflow-manager-v2/runtime/recovery.service.js';

const { database } = config;
validateWallet(database.walletDir, [database.pools.LOW.alias], database.walletPassword);
await createPool(POOLS.LOW);
let exitCode = 0;
try {
  const delivery = config.smtp?.enabled
    ? createSmtpDelivery({
        smtp: config.smtp,
        links: config.links,
        readDatabaseName: () => withConnection(POOLS.LOW, findDatabaseName),
      })
    : createUnconfiguredDelivery();
  if (!config.smtp?.enabled) {
    console.log('SMTP is not enabled: e-mails stay queued (failed) until delivery is configured.');
  }
  const recovery = createRecoveryService({ delivery, linkBase: config.links?.baseUrl ?? null });
  const summary = await recovery.runSla();
  console.log(
    `Checked ${summary.checked} due task(s): ${summary.reminders} reminder(s), ${summary.escalations} escalation(s), ` +
      `${summary.waitingForInformation} waiting for information, ${summary.problems} problem(s); ` +
      `e-mails sent ${summary.emailsSent}, failed ${summary.emailsFailed}.`,
  );
  if (summary.problems || summary.emailsFailed) exitCode = 2;
} catch (error) {
  console.error(`Workflow V2 sweep failed: ${error.message}`);
  exitCode = 1;
} finally {
  await closeDatabase();
}
process.exitCode = exitCode;
