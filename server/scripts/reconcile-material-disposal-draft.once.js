import {
  closeDatabase,
  initializeDatabase,
  POOLS,
  withConnection,
} from '../src/database/oracle.js';
import { executeRows } from '../src/database/queryHelpers.js';
import { APPROVED_TARGETS, assertDatabaseIdentity } from './lib/rbacRegistration.js';

async function main() {
  await initializeDatabase();
  try {
    const rows = await withConnection(POOLS.LOW, async (connection) => {
      await assertDatabaseIdentity(connection, APPROVED_TARGETS.TEST);
      return executeRows(
        connection,
        `SELECT COUNT(DISTINCT h.header_id) AS "headers",
           NVL(SUM(CASE WHEN l.remarks = :created THEN 1 ELSE 0 END), 0) AS "createdLines",
           NVL(SUM(CASE WHEN l.remarks = :updated THEN 1 ELSE 0 END), 0) AS "updatedLines"
         FROM XXZP.XXZP_MDF_HEADER h
         JOIN XXZP.XXZP_MDF_LINES l ON l.header_id = h.header_id
         WHERE h.form_type = 'dispose'
           AND h.requested_by IN (
             SELECT e.user_id
             FROM xx_digi_emp_master e
             JOIN xx_zrv_users u ON u.employee_number = e.employee_number
             WHERE u.user_id = :userId AND e.current_emp_flag = 'Y'
             HAVING COUNT(DISTINCT e.user_id) = 1
                AND COUNT(DISTINCT e.employee_number) = 1)
           AND l.remarks IN (:created, :updated)`,
        {
          userId: '1',
          created: 'Synthetic Phase 2 TEST draft verification.',
          updated: 'Synthetic Phase 2 TEST draft update verification.',
        },
      );
    });
    const row = rows[0] ?? {};
    console.log(
      `TEST reconciliation: headers=${row.headers ?? 0}, created-lines=${row.createdLines ?? 0}, updated-lines=${row.updatedLines ?? 0}`,
    );
  } finally {
    await closeDatabase();
  }
}

main().catch((error) => {
  console.error(`TEST MDF reconciliation failed (${error?.code ?? error?.name ?? 'unknown'}).`);
  process.exitCode = 1;
});
