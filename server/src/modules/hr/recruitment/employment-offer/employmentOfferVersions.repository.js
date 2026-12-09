import oracledb from 'oracledb';
import { executeRows as rows } from '../../../../database/queryHelpers.js';

const metadata = `t.OFFER_NUMBER, v.VERSION_NO, TO_CHAR(v.ACCEPT_BY_DATE, 'YYYY-MM-DD') AS ACCEPT_BY_DATE,
  TO_CHAR(SYS_EXTRACT_UTC(v.SENT_AT), 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS SENT_AT`;
const tables = `XXZP.XXZP_EMPLOYMENT_OFFER_TRACKING_T t
  JOIN XXZP.XXZP_EMPLOYMENT_OFFER_VERSION_T v ON v.HEADER_ID = t.HEADER_ID`;

const summary = (row) => ({
  offerNumber: row.OFFER_NUMBER,
  versionNo: row.VERSION_NO,
  acceptByDate: row.ACCEPT_BY_DATE,
  sentAt: row.SENT_AT,
});

export async function listVersions(connection, headerId) {
  const result = await rows(
    connection,
    `SELECT ${metadata} FROM ${tables} WHERE t.HEADER_ID = :headerId ORDER BY v.VERSION_NO DESC`,
    { headerId },
  );
  return result.map(summary);
}

export async function findVersion(connection, headerId, versionNo) {
  const [row] = await rows(
    connection,
    `SELECT ${metadata}, v.SNAPSHOT_JSON FROM ${tables}
      WHERE t.HEADER_ID = :headerId AND v.VERSION_NO = :versionNo`,
    { headerId, versionNo },
  );
  if (!row) return null;
  return { ...summary(row), snapshot: JSON.parse(await row.SNAPSHOT_JSON.getData()) };
}

export async function addVersion(
  connection,
  { headerId, offerNumber, versionNo, acceptByDate, actorId, snapshot, sourceHash },
) {
  if (versionNo === 1) {
    await connection.execute(
      `INSERT INTO XXZP.XXZP_EMPLOYMENT_OFFER_TRACKING_T (HEADER_ID, OFFER_NUMBER, CREATED_BY)
       VALUES (:headerId, :offerNumber, :actorId)`,
      { headerId, offerNumber, actorId },
    );
  }
  await connection.execute(
    `INSERT INTO XXZP.XXZP_EMPLOYMENT_OFFER_VERSION_T
       (HEADER_ID, VERSION_NO, ACCEPT_BY_DATE, SENT_BY, SNAPSHOT_JSON, SOURCE_HASH)
     VALUES (:headerId, :versionNo, TO_DATE(:acceptByDate, 'YYYY-MM-DD'), :actorId, :snapshot, :sourceHash)`,
    {
      headerId,
      versionNo,
      acceptByDate,
      actorId,
      snapshot: { val: JSON.stringify(snapshot), type: oracledb.CLOB },
      sourceHash,
    },
  );
}

export async function latestVersion(connection, headerId) {
  const [row] = await rows(
    connection,
    `SELECT ${metadata}, v.SOURCE_HASH FROM ${tables}
      WHERE t.HEADER_ID = :headerId ORDER BY v.VERSION_NO DESC FETCH FIRST 1 ROW ONLY`,
    { headerId },
  );
  return row ? { ...summary(row), sourceHash: row.SOURCE_HASH } : null;
}
