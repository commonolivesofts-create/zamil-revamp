import oracledb from 'oracledb';

/*
 * Housekeeping for finished sessions and account-action tokens (`npm run auth:purge`).
 *
 * The retention period is an open policy decision (docs/server/rbac-schema 09 and 10), so nothing
 * is deleted unless an operator passes an explicit period and `--apply`; without them it only
 * counts. Only rows that can never be used again are eligible: a session or token whose expiry,
 * revocation (or, for tokens, consumption) lies further back than the retention period. Nothing
 * references these rows, and the security audit log (XX_ZRV_RBAC_AUDIT_LOGS) is never touched.
 * Deletes run in small committed batches so they never hold long locks.
 */
const CUTOFF = "(SYSTIMESTAMP AT TIME ZONE 'UTC') - NUMTODSINTERVAL(:days, 'DAY')";

export const MIN_RETENTION_DAYS = 7;

const TARGETS = Object.freeze({
  sessions: {
    table: 'xx_zrv_user_sessions',
    finished: `(expires_at < ${CUTOFF} OR revoked_at < ${CUTOFF})`,
  },
  tokens: {
    table: 'xx_zrv_account_action_tokens',
    finished: `(expires_at < ${CUTOFF} OR revoked_at < ${CUTOFF} OR consumed_at < ${CUTOFF})`,
  },
});

export const countSql = (name) =>
  `SELECT COUNT(*) AS n FROM ${TARGETS[name].table} WHERE ${TARGETS[name].finished}`;

export const purgeSql = (name) =>
  `DELETE FROM ${TARGETS[name].table} WHERE ${TARGETS[name].finished} AND ROWNUM <= :batchSize`;

export function validateRetentionDays(days) {
  if (!Number.isInteger(days) || days < MIN_RETENTION_DAYS) {
    throw new Error(
      `The retention period must be a whole number of days, at least ${MIN_RETENTION_DAYS}.`,
    );
  }
  return days;
}

/**
 * Counts (and with `apply`, deletes) the finished sessions and tokens older than `retentionDays`.
 * Returns `{ sessions, tokens }`: the eligible counts, or the deleted counts when applied.
 */
export async function purgeFinishedAuthRows(
  withConnection,
  { retentionDays, apply = false, batchSize = 1000, maxBatches = 1000 },
) {
  const days = validateRetentionDays(retentionDays);
  const result = {};
  for (const name of Object.keys(TARGETS)) {
    result[name] = await withConnection(async (connection) => {
      if (!apply) {
        const { rows } = await connection.execute(
          countSql(name),
          { days },
          {
            outFormat: oracledb.OUT_FORMAT_OBJECT,
          },
        );
        return Number(rows[0].N);
      }
      let deleted = 0;
      for (let batch = 0; batch < maxBatches; batch += 1) {
        const { rowsAffected } = await connection.execute(
          purgeSql(name),
          { days, batchSize },
          { autoCommit: true },
        );
        deleted += rowsAffected;
        if (rowsAffected < batchSize) break;
      }
      return deleted;
    });
  }
  return result;
}
