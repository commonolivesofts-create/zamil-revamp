// List + export repository over one ListSpec (the standalone oracleReportRepository).
import { buildExportSql, buildListSql, pageMeta } from './sql.js';

/**
 * A list repository over one ListSpec: COUNT + page on the list pool, exports on the report pool.
 * @param {ReturnType<import('./attendance.db.js').createAttendanceDb>} db
 * @param {import('./sql.js').ListSpec} spec
 * @param {(row: Record<string, unknown>) => object} mapRow
 */
export function oracleReportRepository(db, spec, mapRow) {
  return {
    async list(query) {
      const { countSql, countBinds, listSql, listBinds } = buildListSql(spec, query);
      const [countRows, rows] = await Promise.all([
        db.query('low', countSql, countBinds),
        db.query('low', listSql, listBinds),
      ]);
      const total = Number(countRows[0]?.TOTAL ?? 0);
      return { items: rows.map(mapRow), pagination: pageMeta(query.page, query.limit, total) };
    },
    /** Every matching row (CI3 exports had no limit). */
    async exportRows(query) {
      const { sql, binds } = buildExportSql(spec, query);
      return (await db.query('high', sql, binds)).map(mapRow);
    },
  };
}
