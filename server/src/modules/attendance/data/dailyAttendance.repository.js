// Daily Attendance (CI3 Daily_attendance_model::get_daily_attendance / get_summary; standalone
// modules/dailyAttendance): first and last biometric punch per employee per day. The biometric
// tables are read only through their ADW mirror names (ebsSource, decision D4-B: the main server
// never connects to EBS). Every value is a bind.
//
// Same rows as the standalone SQL, with three equivalent rewrites:
// - the date range is applied to PUNCH_TIME inside the inner query (index friendly; the standalone
//   filtered TRUNC(PUNCH_TIME) outside it, same rows);
// - the payload day is matched as ATT_DATE = TRUNC(PUNCH_TIME) instead of
//   TO_CHAR(PUNCH_TIME, 'DD-MON-YY') = ATT_DATE, which relied on the session's NLS date format;
// - the LEFT JOIN to XX_TIMETABLE is left out: nothing was selected from it and the DISTINCT
//   removed the rows it multiplied. The timetable still gives the "scheduled" count.
import { escapeLike } from './sql.js';
import { clean, num } from './attendance.db.js';

/**
 * @typedef {{ fromDate: string, toDate: string, search: string }} DailyAttendanceQuery
 *   fromDate / toDate as YYYY-MM-DD (already resolved and ordered by the route)
 */

/**
 * The grouped statement every read uses (list page, summary, export), in CI3 order (date, then
 * employee; WORK_TIME breaks ties so pages never overlap).
 * @param {ReturnType<typeof import('./ebsSource.js').ebsSource>} ebs
 * @param {DailyAttendanceQuery} query
 */
export function dailyAttendanceSql(ebs, query) {
  const t = ebs.tables;
  const binds = { fromDate: query.fromDate, toDate: query.toDate };
  let search = '';
  if (query.search) {
    // LIKE wildcards in the search match literally (CI3 let % and _ act as wildcards).
    search = ` WHERE (UPPER(NAME) LIKE UPPER(:searchLike) ESCAPE '\\' OR TO_CHAR(EMP_CODE) = :searchExact)`;
    binds.searchLike = `%${escapeLike(query.search)}%`;
    binds.searchExact = query.search;
  }
  const sql = `
    SELECT TO_CHAR(EMP_CODE) AS EMP_NO, NAME AS EMP_NAME,
           TO_CHAR(TDATE, 'DD-MON-YYYY', 'NLS_DATE_LANGUAGE=ENGLISH') AS ATT_DATE_DISPLAY,
           MIN(TIME) AS PUNCH_IN, MAX(TIME) AS PUNCH_OUT, TO_CHAR(WORK_TIME) AS WORK_TIME
      FROM (
        SELECT DISTINCT ICT.EMP_CODE,
               PE.FIRST_NAME || ' ' || PE.LAST_NAME AS NAME,
               TRUNC(ICT.PUNCH_TIME) AS TDATE,
               TO_CHAR(ICT.PUNCH_TIME, 'HH24:MI:SS') AS TIME,
               ATP.DUTY_DURATION / 3600 AS WORK_TIME
          FROM ${t.iclockTransaction} ICT
          JOIN ${t.personnelEmployee} PE ON PE.EMP_CODE = ICT.EMP_CODE
          LEFT JOIN ${t.attPayloadbase} ATP ON ATP.EMP_ID = PE.ID
               AND ATP.ATT_DATE = TRUNC(ICT.PUNCH_TIME)
         WHERE ICT.PUNCH_TIME >= TO_DATE(:fromDate, 'YYYY-MM-DD')
           AND ICT.PUNCH_TIME < TO_DATE(:toDate, 'YYYY-MM-DD') + 1
      )${search}
     GROUP BY EMP_CODE, NAME, TDATE, WORK_TIME
     ORDER BY TDATE ASC, EMP_CODE ASC, WORK_TIME ASC`;
  return { sql, binds };
}

export const mapDailyAttendanceRow = (row) => ({
  empNo: clean(row.EMP_NO),
  empName: clean(row.EMP_NAME),
  /** "21-NOV-2026" (Oracle DD-MON-YYYY, as CI3 showed it) */
  attDateDisplay: clean(row.ATT_DATE_DISPLAY),
  punchIn: clean(row.PUNCH_IN),
  punchOut: clean(row.PUNCH_OUT),
  /** Device duty hours (DUTY_DURATION / 3600), Oracle text. */
  workTime: clean(row.WORK_TIME),
});

/**
 * @param {ReturnType<typeof import('./attendance.db.js').createAttendanceDb>} db
 * @param {ReturnType<typeof import('./ebsSource.js').ebsSource>} ebs
 */
export function dailyAttendanceRepository(db, ebs) {
  return Object.freeze({
    /**
     * CI3 get_summary: grouped rows ("checked in", also the list total) and rows whose first and
     * last punch are the same ("missing punch"), plus the employees in the timetable.
     * @param {DailyAttendanceQuery} query
     */
    async summary(query) {
      const { sql, binds } = dailyAttendanceSql(ebs, query);
      const [counts, scheduled] = await Promise.all([
        db.query(
          'low',
          `SELECT COUNT(*) AS CHECKED_IN,
                  NVL(SUM(CASE WHEN PUNCH_IN IS NOT NULL AND PUNCH_IN = PUNCH_OUT THEN 1 ELSE 0 END), 0) AS MISSING_PUNCH
             FROM (${sql})`,
          binds,
        ),
        db.query('low', `SELECT COUNT(DISTINCT EMP_CODE) AS CNT FROM ${ebs.tables.xxTimetable}`),
      ]);
      return {
        checkedIn: num(counts[0]?.CHECKED_IN) ?? 0,
        missingPunch: num(counts[0]?.MISSING_PUNCH) ?? 0,
        scheduled: num(scheduled[0]?.CNT) ?? 0,
      };
    },

    /** One page in CI3 order. */
    async page(query, page, limit) {
      const { sql, binds } = dailyAttendanceSql(ebs, query);
      const rows = await db.query('low', `${sql} OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`, {
        ...binds,
        offset: (page - 1) * limit,
        limit,
      });
      return rows.map(mapDailyAttendanceRow);
    },

    /** Every matching row (CI3 exports had no limit), on the report pool. */
    async all(query) {
      const { sql, binds } = dailyAttendanceSql(ebs, query);
      return (await db.query('high', sql, binds)).map(mapDailyAttendanceRow);
    },
  });
}
