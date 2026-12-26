// Work Anniversary email notifications — `npm run hr:work-anniversary-emails`.
// Schedule it (for example daily at 9:00 AM) with the operating system's scheduler.
// Safe to run repeatedly: duplicate notifications are prevented by the tracking table.
// Prints counts only; no names or addresses.
import { config } from '../src/config/index.js';
import {
  closeDatabase,
  createPool,
  POOLS,
  withConnection,
  withTransaction,
} from '../src/database/oracle.js';
import { validateWallet } from '../src/database/wallet.js';
import { findDatabaseName } from '../src/modules/notifications/databaseIdentity.repository.js';
import { createUnconfiguredDelivery } from '../src/modules/notifications/delivery.js';
import { createSmtpDelivery } from '../src/modules/notifications/smtpDelivery.js';
import { createAnniversaryService } from '../src/modules/hr/employee-services/anniversary/anniversary.service.js';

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
    console.log('SMTP is not enabled: no anniversary emails will be sent.');
  }
  const service = createAnniversaryService({ delivery, withConnection, withTransaction });
  const summary = await service.sendAnniversaryEmails();
  console.log(
    `Work anniversary sweep: ${summary.total} employee(s) with anniversary today; ` +
      `sent ${summary.sent}, failed ${summary.failed}, skipped ${summary.skipped}.`,
  );
  if (summary.failed) exitCode = 2;
} catch (error) {
  console.error(`Work anniversary sweep failed: ${error.message}`);
  exitCode = 1;
} finally {
  await closeDatabase();
}
process.exitCode = exitCode;
