import oracledb from 'oracledb';

/** Oracle fetchInfo type descriptor for NUMBER IDs returned as decimal strings. */
export const ORACLE_ID_COLUMN = Object.freeze({ type: oracledb.STRING });

/** Executes a SQL statement with `OUT_FORMAT_OBJECT` and optional `fetchInfo`, returning `result.rows`. */
export async function executeRows(connection, sql, binds = {}, fetchInfo) {
  const options = fetchInfo
    ? { outFormat: oracledb.OUT_FORMAT_OBJECT, fetchInfo }
    : { outFormat: oracledb.OUT_FORMAT_OBJECT };
  return (await connection.execute(sql, binds, options)).rows;
}

/** Escapes SQL `LIKE` wildcard characters (`\`, `%`, `_`) using `\` as the escape character. */
export function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, '\\$&');
}

/** Builds a case-insensitive `%term%` LIKE bind value, returning `emptyValue` when `search` is falsy. */
export function searchPattern(search, { upperCase = true, emptyValue = undefined } = {}) {
  if (!search) {
    return emptyValue;
  }

  const normalized = upperCase ? String(search).toUpperCase() : String(search);
  return `%${escapeLike(normalized)}%`;
}
