// Alerts & Exceptions (CI3 Alerts_exceptions_model): six exception queries over the processed
// sheet, the punches and the timetables, unioned and filtered. SQL as CI3 except the high-overtime
// rule, which compared OVERTIME (hours) with a threshold in minutes and so never fired (fixed in
// the standalone app, kept here).
import { ALERTS_OVERTIME_THRESHOLD } from '../attendance.constants.js';
import { clean, num } from './attendance.db.js';

const NUMERIC_OVERTIME = `CASE WHEN REGEXP_LIKE(TRIM(NVL(s.OVERTIME, '0')), '^-{0,1}[0-9]+(\\.[0-9]+){0,1}$')
  THEN TO_NUMBER(TRIM(s.OVERTIME)) ELSE 0 END`;
// OVERTIME is stored in hours; the threshold and the message are in minutes.
const OVERTIME_MINUTES = `(${NUMERIC_OVERTIME}) * 60`;

// Fixed literals only (no input): the exception type, label, severity and sort of each branch.
const sheetColumns = (type, label, severity, sort, shift) => `
  SELECT '${type}' AS EXCEPTION_TYPE, '${label}' AS EXCEPTION_LABEL, '${severity}' AS SEVERITY,
         ${sort} AS SEVERITY_SORT, s.HEADER_ID AS SOURCE_ID, TO_CHAR(s.EMP_NO) AS EMP_NO,
         NVL(TRIM(s.EMP_NAME), TRIM(e.FULL_NAME)) AS EMP_NAME,
         NVL(TRIM(e.DEPARTMENT), 'Not Assigned') AS DEPARTMENT, ${shift} AS SHIFT,
         TRUNC(s.ATT_DATE) AS ATT_DATE_VALUE, TO_CHAR(TRUNC(s.ATT_DATE), 'DD Mon YYYY') AS ATT_DATE_DISPLAY,
         s.PUNCH_IN, s.PUNCH_OUT, s.LATE, s.OVERTIME, s.ABSENCE`;
const SHIFT_OR_DASH = "NVL(TRIM(s.SHIFT), '-')";

/** The union of the six exception queries (binds :fromDate, :toDate, :threshold). */
export function exceptionsSql(tables) {
  const sheetFrom = `
  FROM ${tables.attSheet} s
  LEFT JOIN ${tables.empMaster} e ON TO_CHAR(e.EMPLOYEE_NUMBER) = TO_CHAR(s.EMP_NO)
  WHERE TRUNC(s.ATT_DATE) BETWEEN TO_DATE(:fromDate, 'YYYY-MM-DD') AND TO_DATE(:toDate, 'YYYY-MM-DD')`;
  return `
  ${sheetColumns('missing_punch', 'Missing Punch', 'High', 1, SHIFT_OR_DASH)},
    'Only one attendance punch is available.' AS DETAILS
  ${sheetFrom}
    AND ((s.PUNCH_IN IS NULL AND s.PUNCH_OUT IS NOT NULL) OR (s.PUNCH_IN IS NOT NULL AND s.PUNCH_OUT IS NULL))
  UNION ALL
  ${sheetColumns('same_punch', 'Same Punch', 'Medium', 2, SHIFT_OR_DASH)},
    'Punch-in and punch-out contain the same time.'
  ${sheetFrom}
    AND s.PUNCH_IN IS NOT NULL AND s.PUNCH_OUT IS NOT NULL AND TRIM(s.PUNCH_IN) = TRIM(s.PUNCH_OUT)
  UNION ALL
  ${sheetColumns('missing_shift', 'Missing Shift', 'High', 1, "'-'")},
    'Attendance row does not contain a shift.'
  ${sheetFrom}
    AND (s.SHIFT IS NULL OR TRIM(s.SHIFT) IS NULL)
  UNION ALL
  ${sheetColumns('missing_occasion', 'Missing Occasion', 'High', 1, SHIFT_OR_DASH)},
    'Attendance is marked as holiday or occasion, ' || 'but no active occasion covers this date.'
  ${sheetFrom}
    AND (UPPER(TRIM(s.ABSENCE)) LIKE '%OCCASION%' OR UPPER(TRIM(s.ABSENCE)) LIKE '%HOLIDAY%')
    AND NOT EXISTS (SELECT 1 FROM ${tables.occasions} o
                     WHERE UPPER(TRIM(NVL(o.IS_ACTIVE, 'N'))) = 'Y'
                       AND TRUNC(s.ATT_DATE) BETWEEN TRUNC(o.FROM_DATE) AND TRUNC(o.TO_DATE))
  UNION ALL
  ${sheetColumns('high_overtime', 'High Overtime', 'Medium', 2, SHIFT_OR_DASH)},
    'Overtime is ' || TO_CHAR(${OVERTIME_MINUTES}) || ' minute(s).'
  ${sheetFrom}
    AND ${OVERTIME_MINUTES} >= :threshold
  UNION ALL
  SELECT 'missing_timetable', 'Missing Timetable', 'High', 1, a.HEADER_ID, TO_CHAR(a.EMP_NO),
         NVL(TRIM(a.EMP_NAME), TRIM(e.FULL_NAME)), NVL(TRIM(e.DEPARTMENT), 'Not Assigned'), '-',
         TRUNC(a.ATT_DATE), TO_CHAR(TRUNC(a.ATT_DATE), 'DD Mon YYYY'), a.PUNCH_IN, a.PUNCH_OUT,
         NULL, NULL, NULL,
         'No active timetable assignment exists ' || 'for this employee and attendance date.'
    FROM ${tables.attCard} a
    LEFT JOIN ${tables.empMaster} e ON TO_CHAR(e.EMPLOYEE_NUMBER) = TO_CHAR(a.EMP_NO)
   WHERE TRUNC(a.ATT_DATE) BETWEEN TO_DATE(:fromDate, 'YYYY-MM-DD') AND TO_DATE(:toDate, 'YYYY-MM-DD')
     AND NOT EXISTS (SELECT 1 FROM ${tables.timetable} t
                      WHERE TO_CHAR(t.EMP_NO) = TO_CHAR(a.EMP_NO)
                        AND UPPER(TRIM(NVL(t.STATUS, 'ACTIVE'))) = 'ACTIVE'
                        AND (t.START_DATE IS NULL OR TRUNC(t.START_DATE) <= TRUNC(a.ATT_DATE))
                        AND (t.END_DATE IS NULL OR TRUNC(t.END_DATE) >= TRUNC(a.ATT_DATE)))`;
}

/** The union with the type/severity filters (CI3 build_query with detailed filters). */
function filtered(base, filters, detailed) {
  const binds = {
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    threshold: ALERTS_OVERTIME_THRESHOLD,
  };
  const where = [];
  if (detailed && filters.type) {
    where.push('EXCEPTION_TYPE = :type');
    binds.type = filters.type;
  }
  if (detailed && filters.severity) {
    where.push('UPPER(SEVERITY) = :severity');
    binds.severity = filters.severity.toUpperCase();
  }
  const sql = where.length
    ? `SELECT * FROM (${base}) all_exceptions WHERE ${where.join(' AND ')}`
    : base;
  return { sql, binds };
}

export const mapAlertRow = (row) => ({
  exceptionType: String(row.EXCEPTION_TYPE),
  exceptionLabel: String(row.EXCEPTION_LABEL),
  severity: String(row.SEVERITY),
  empNo: clean(row.EMP_NO),
  empName: clean(row.EMP_NAME),
  department: clean(row.DEPARTMENT),
  shift: clean(row.SHIFT),
  attDate: clean(row.ATT_DATE),
  attDateDisplay: clean(row.ATT_DATE_DISPLAY),
  punchIn: clean(row.PUNCH_IN),
  punchOut: clean(row.PUNCH_OUT),
  overtime: clean(row.OVERTIME),
  absence: clean(row.ABSENCE),
  details: clean(row.DETAILS),
});

/**
 * @param {ReturnType<import('./attendance.db.js').createAttendanceDb>} db
 * Filters: { fromDate, toDate, type, severity } already resolved (see routes/alerts.js).
 */
export function alertsRepository(db) {
  const base = exceptionsSql(db.tables);
  return {
    async summary(filters) {
      // CI3 get_summary: dates only; the type and severity filters do not change the cards.
      const { sql, binds } = filtered(base, filters, false);
      const count = (condition) => `NVL(SUM(CASE WHEN ${condition} THEN 1 ELSE 0 END), 0)`;
      const [row = {}] = await db.query(
        'low',
        `SELECT COUNT(1) AS TOTAL,
                ${count("SEVERITY = 'High'")} AS HIGH_COUNT,
                ${count("SEVERITY = 'Medium'")} AS MEDIUM_COUNT,
                ${count("SEVERITY = 'Low'")} AS LOW_COUNT,
                ${count("EXCEPTION_TYPE = 'missing_punch'")} AS MISSING_PUNCH,
                ${count("EXCEPTION_TYPE = 'same_punch'")} AS SAME_PUNCH,
                ${count("EXCEPTION_TYPE = 'missing_shift'")} AS MISSING_SHIFT,
                ${count("EXCEPTION_TYPE = 'missing_occasion'")} AS MISSING_OCCASION,
                ${count("EXCEPTION_TYPE = 'high_overtime'")} AS HIGH_OVERTIME,
                ${count("EXCEPTION_TYPE = 'missing_timetable'")} AS MISSING_TIMETABLE
           FROM (${sql}) exception_data`,
        binds,
      );
      const n = (key) => num(row[key]) ?? 0;
      return {
        total: n('TOTAL'),
        high: n('HIGH_COUNT'),
        medium: n('MEDIUM_COUNT'),
        low: n('LOW_COUNT'),
        missingPunch: n('MISSING_PUNCH'),
        samePunch: n('SAME_PUNCH'),
        missingShift: n('MISSING_SHIFT'),
        missingOccasion: n('MISSING_OCCASION'),
        highOvertime: n('HIGH_OVERTIME'),
        missingTimetable: n('MISSING_TIMETABLE'),
      };
    },

    async count(filters) {
      const { sql, binds } = filtered(base, filters, true);
      const [row] = await db.query(
        'low',
        `SELECT COUNT(1) AS CNT FROM (${sql}) exception_count`,
        binds,
      );
      return num(row?.CNT) ?? 0;
    },

    /** limit 0 = every row (export, on the report pool). */
    async rows(filters, limit, offset) {
      const { sql, binds } = filtered(base, filters, true);
      const page = limit > 0 ? ' OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY' : '';
      const rows = await db.query(
        limit > 0 ? 'low' : 'high',
        `SELECT exception_data.*, TO_CHAR(ATT_DATE_VALUE, 'YYYY-MM-DD') AS ATT_DATE
           FROM (${sql}) exception_data
          ORDER BY SEVERITY_SORT, ATT_DATE_VALUE DESC, EMP_NAME, EMP_NO${page}`,
        limit > 0 ? { ...binds, offset, limit } : binds,
      );
      return rows.map(mapAlertRow);
    },
  };
}
