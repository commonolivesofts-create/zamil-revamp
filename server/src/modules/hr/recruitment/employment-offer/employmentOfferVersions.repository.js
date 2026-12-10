import oracledb from 'oracledb';
import { executeRows as rows } from '../../../../database/queryHelpers.js';
import { AppError } from '../../../../shared/errors/AppError.js';
import { logger } from '../../../../shared/logger/index.js';

/*
 * Sent-offer versions (server/database-changes/20261208_employment_offer_sent_versions). Until
 * that migration is applied the two tables do not exist (ORA-00942): reads then return "no
 * versions" instead of a 500 on every offer screen, and recording a version fails with a clear
 * 503 that names the missing migration.
 */
const metadata = `t.OFFER_NUMBER, v.VERSION_NO, TO_CHAR(v.ACCEPT_BY_DATE, 'YYYY-MM-DD') AS ACCEPT_BY_DATE,
  TO_CHAR(SYS_EXTRACT_UTC(v.SENT_AT), 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS SENT_AT`;
const tables = `XXZP.XXZP_EMPLOYMENT_OFFER_TRACKING_T t
  JOIN XXZP.XXZP_EMPLOYMENT_OFFER_VERSION_T v ON v.HEADER_ID = t.HEADER_ID`;

export function isMissingTable(error) {
  for (let current = error, depth = 0; current && depth < 5; depth += 1) {
    if (current.code === 'ORA-00942' || current.errorNum === 942) return true;
    current = current.cause;
  }
  return false;
}

let warned = false;
function warnMissing(error) {
  if (warned) return;
  warned = true;
  logger.warn(
    { err: error },
    'Employment offer version tables are missing; apply 20261208_employment_offer_sent_versions',
  );
}

export const versionsNotInstalled = (cause) =>
  new AppError(
    503,
    'OFFER_VERSIONS_NOT_INSTALLED',
    'Sent-offer tracking is not set up on this server yet. Ask the administrator to apply the employment offer versions database change.',
    undefined,
    { cause },
  );

/** Reads degrade to `fallback` when the tables are missing; other errors propagate. */
async function readOr(fallback, work) {
  try {
    return await work();
  } catch (error) {
    if (!isMissingTable(error)) throw error;
    warnMissing(error);
    return fallback;
  }
}

const summary = (row) => ({
  offerNumber: row.OFFER_NUMBER,
  versionNo: row.VERSION_NO,
  acceptByDate: row.ACCEPT_BY_DATE,
  sentAt: row.SENT_AT,
});

export async function listVersions(connection, headerId) {
  return readOr([], async () => {
    const result = await rows(
      connection,
      `SELECT ${metadata} FROM ${tables} WHERE t.HEADER_ID = :headerId ORDER BY v.VERSION_NO DESC`,
      { headerId },
    );
    return result.map(summary);
  });
}

export async function findVersion(connection, headerId, versionNo) {
  return readOr(null, async () => {
    const [row] = await rows(
      connection,
      `SELECT ${metadata}, v.SNAPSHOT_JSON FROM ${tables}
        WHERE t.HEADER_ID = :headerId AND v.VERSION_NO = :versionNo`,
      { headerId, versionNo },
    );
    if (!row) return null;
    return { ...summary(row), snapshot: JSON.parse(await row.SNAPSHOT_JSON.getData()) };
  });
}

export async function addVersion(
  connection,
  {
    headerId,
    offerNumber,
    versionNo,
    acceptByDate,
    actorId,
    snapshot,
    sourceHash,
    tokenHash = null,
  },
) {
  try {
    if (versionNo === 1) {
      await connection.execute(
        `INSERT INTO XXZP.XXZP_EMPLOYMENT_OFFER_TRACKING_T (HEADER_ID, OFFER_NUMBER, CREATED_BY)
         VALUES (:headerId, :offerNumber, :actorId)`,
        { headerId, offerNumber, actorId },
      );
    }
    await connection.execute(
      `INSERT INTO XXZP.XXZP_EMPLOYMENT_OFFER_VERSION_T
         (HEADER_ID, VERSION_NO, ACCEPT_BY_DATE, SENT_BY, SNAPSHOT_JSON, SOURCE_HASH, ACCEPT_TOKEN_HASH)
       VALUES (:headerId, :versionNo, TO_DATE(:acceptByDate, 'YYYY-MM-DD'), :actorId, :snapshot, :sourceHash, :tokenHash)`,
      {
        headerId,
        versionNo,
        acceptByDate,
        actorId,
        snapshot: { val: JSON.stringify(snapshot), type: oracledb.CLOB },
        sourceHash,
        tokenHash,
      },
    );
  } catch (error) {
    if (isMissingTable(error)) throw versionsNotInstalled(error);
    throw error;
  }
}

/** The latest sent version, or null. Sending needs the tables, so a missing one is a 503 here. */
export async function latestVersion(connection, headerId) {
  try {
    const [row] = await rows(
      connection,
      `SELECT ${metadata}, v.SOURCE_HASH, v.ACCEPT_TOKEN_HASH FROM ${tables}
        WHERE t.HEADER_ID = :headerId ORDER BY v.VERSION_NO DESC FETCH FIRST 1 ROW ONLY`,
      { headerId },
    );
    return row
      ? { ...summary(row), sourceHash: row.SOURCE_HASH, tokenHash: row.ACCEPT_TOKEN_HASH ?? null }
      : null;
  } catch (error) {
    if (isMissingTable(error)) throw versionsNotInstalled(error);
    throw error;
  }
}

/**
 * The sent version an e-mailed accept link belongs to (looked up by the SHA-256 of the token;
 * the token itself is never stored). `isLatest` is false once a newer version was sent.
 */
export async function findByTokenHash(connection, tokenHash) {
  return readOr(null, async () => {
    const [row] = await rows(
      connection,
      `SELECT v.HEADER_ID, ${metadata},
              CASE WHEN v.VERSION_NO = (SELECT MAX(x.VERSION_NO) FROM XXZP.XXZP_EMPLOYMENT_OFFER_VERSION_T x
                                         WHERE x.HEADER_ID = v.HEADER_ID) THEN 1 ELSE 0 END AS IS_LATEST
         FROM ${tables}
        WHERE v.ACCEPT_TOKEN_HASH = :tokenHash`,
      { tokenHash },
      { HEADER_ID: oracledb.STRING },
    );
    return row ? { ...summary(row), headerId: row.HEADER_ID, isLatest: row.IS_LATEST === 1 } : null;
  });
}

/** Resend of an unchanged version: a fresh accept link replaces the earlier one. */
export async function replaceToken(connection, { headerId, versionNo, tokenHash }) {
  try {
    await connection.execute(
      `UPDATE XXZP.XXZP_EMPLOYMENT_OFFER_VERSION_T
          SET ACCEPT_TOKEN_HASH = :tokenHash
        WHERE HEADER_ID = :headerId AND VERSION_NO = :versionNo`,
      { headerId, versionNo, tokenHash },
    );
  } catch (error) {
    if (isMissingTable(error)) throw versionsNotInstalled(error);
    throw error;
  }
}

/** Undo of a send whose e-mail failed after commit: removes that version (and the tracking row
 *  when it was the first one, so the offer number is assigned again on the next send). */
export async function deleteVersion(connection, { headerId, versionNo }) {
  try {
    await connection.execute(
      `DELETE FROM XXZP.XXZP_EMPLOYMENT_OFFER_VERSION_T WHERE HEADER_ID = :headerId AND VERSION_NO = :versionNo`,
      { headerId, versionNo },
    );
    if (versionNo === 1) {
      await connection.execute(
        `DELETE FROM XXZP.XXZP_EMPLOYMENT_OFFER_TRACKING_T
          WHERE HEADER_ID = :headerId
            AND NOT EXISTS (SELECT 1 FROM XXZP.XXZP_EMPLOYMENT_OFFER_VERSION_T v WHERE v.HEADER_ID = :headerId)`,
        { headerId },
      );
    }
  } catch (error) {
    if (isMissingTable(error)) throw versionsNotInstalled(error);
    throw error;
  }
}
