// Dashboard (CI3 Dashboard_model::get_dashboard_payload), limited to what the CI3 overview page
// shows. Counts are CI3's queries; row loops CI3 ran in PHP are aggregated in SQL, same results.
// Every query runs on the report (HIGH) pool; the result is cached (cachedDashboardRepository).
import { DASHBOARD_CACHE_TTL_MS } from '../attendance.constants.js';
import { dMY, nowDMYTime, phpRound, toIsoDate } from '../attendance.format.js';
import { num, str } from './attendance.db.js';

/**
 * CI3 build_current_payroll_period: ends on the latest processed date and starts on the 21st of
 * the month before it. PHP's modify('-1 month') overflows (31 Mar -> 3 Mar) like JS dates do.
 */
export function periodEndingOn(maxDate) {
  const generatedAt = nowDMYTime();
  if (!maxDate) return { fromDate: '', toDate: '', fromLabel: '-', toLabel: '-', generatedAt };
  const [y, m, d] = maxDate.split('-').map(Number);
  const monthBefore = new Date(y, m - 2, d);
  const start = new Date(monthBefore.getFullYear(), monthBefore.getMonth(), 21);
  return {
    fromDate: toIsoDate(start),
    toDate: maxDate,
    fromLabel: dMY(toIsoDate(start)),
    toLabel: dMY(maxDate),
    generatedAt,
  };
}

/** CI3 normalize_emp_no: digits lose leading zeros, anything else is upper-cased. */
export const normalizeEmpNo = (value) => {
  const text = value.trim();
  if (text === '') return '';
  return /^\d+$/.test(text) ? text.replace(/^0+(?=\d)/, '') : text.toUpperCase();
};

/** CI3 build_department_employee_list over the employee map (later rows win). */
export function departmentHeadcount(rows) {
  const departmentOf = new Map();
  for (const row of rows) {
    const empNo = normalizeEmpNo(row.empNo);
    if (empNo === '') continue;
    const department = (row.department ?? '').trim();
    departmentOf.set(empNo, department !== '' ? department : 'Unassigned');
  }
  const counts = new Map();
  for (const department of departmentOf.values())
    counts.set(department, (counts.get(department) ?? 0) + 1);
  // usort by count descending; PHP 8 sorting is stable, like Array.prototype.sort.
  return [...counts]
    .map(([department, employeeCount]) => ({ department, employeeCount }))
    .sort((a, b) => b.employeeCount - a.employeeCount);
}

/** A text column as a number; anything non-numeric counts as 0 (the sheet stores text). */
const safeNumber = (column) =>
  `CASE WHEN REGEXP_LIKE(TRIM(${column}), '^-?[0-9]+(\\.[0-9]+)?$') THEN TO_NUMBER(TRIM(${column})) ELSE 0 END`;
const AWOP = 'Absence without permission';
const NOT_LEAVE = `('Weekend', '${AWOP}')`;
const SAFE_NUMERIC_OT = safeNumber('OVERTIME');

/**
 * The dashboard is the same for every user and costs several scans of the attendance sheet, so
 * one result is shared for `ttlMs`. Concurrent requests share one load; a failed load is not
 * kept. `invalidate()` (after a processing run) also discards a load already in flight.
 * @param {{ load(): Promise<object> }} inner
 * @param {{ ttlMs?: number, now?: () => number }} [options]
 */
export function cachedDashboardRepository(inner, options = {}) {
  const ttlMs = options.ttlMs ?? DASHBOARD_CACHE_TTL_MS;
  const now = options.now ?? Date.now;
  let cached;
  let pending;
  /** Bumped by invalidate(), so a load that started before it is not stored. */
  let generation = 0;

  return {
    load() {
      if (cached && now() - cached.at < ttlMs) return Promise.resolve(cached.value);
      if (pending) return pending;
      const started = generation;
      const load = inner
        .load()
        .then((value) => {
          if (started === generation) cached = { at: now(), value };
          return value;
        })
        .finally(() => {
          if (pending === load) pending = undefined;
        });
      pending = load;
      return load;
    },
    invalidate() {
      generation += 1;
      cached = undefined;
      pending = undefined;
    },
  };
}

/** @param {ReturnType<import('./attendance.db.js').createAttendanceDb>} db */
export function dashboardRepository(db) {
  const { attSheet, empMaster, timetable } = db.tables;
  const query = (sql, binds) => db.query('high', sql, binds);
  const scalar = async (sql) => {
    const [row] = await query(sql);
    return row ? (num(Object.values(row)[0]) ?? 0) : 0;
  };

  return {
    async load() {
      const [maxRow] = await query(
        // TRUNC outside MAX: same value, and an ATT_DATE index can answer it without a scan.
        `SELECT TO_CHAR(TRUNC(MAX(ATT_DATE)), 'YYYY-MM-DD') AS MAX_DATE FROM ${attSheet}`,
      );
      const period = periodEndingOn(str(maxRow?.MAX_DATE));
      const range = { fromDate: period.fromDate, toDate: period.toDate };
      // Same rows as TRUNC(ATT_DATE) BETWEEN :fromDate AND :toDate, written as a range so an
      // index on ATT_DATE can be used.
      const inPeriod = `ATT_DATE >= TO_DATE(:fromDate, 'YYYY-MM-DD') AND ATT_DATE < TO_DATE(:toDate, 'YYYY-MM-DD') + 1`;

      const [
        totalEmployees,
        assignedEmployees,
        missingTimetableEmployees,
        blankPunchEmployees,
        sheetRows,
        masterRows,
        trendRows,
        absenceRows,
        overtimeRows,
        lateRows,
      ] = await Promise.all([
        scalar(`SELECT COUNT(1) AS TOTAL FROM ${empMaster} WHERE CURRENT_EMP_FLAG = 'Y'`),
        // CI3 "employees_with_timetable" counts current employees.
        scalar(
          `SELECT COUNT(DISTINCT TO_CHAR(EMPLOYEE_NUMBER)) AS TOTAL FROM ${empMaster} WHERE CURRENT_EMP_FLAG = 'Y'`,
        ),
        scalar(
          `SELECT COUNT(*) AS TOTAL FROM ${empMaster} e
              WHERE e.CURRENT_EMP_FLAG = 'Y'
                AND NOT EXISTS (SELECT 1 FROM ${timetable} t
                                 WHERE TO_CHAR(t.EMP_NO) = TO_CHAR(e.EMPLOYEE_NUMBER)
                                   AND UPPER(TRIM(NVL(t.STATUS, 'ACTIVE'))) = 'ACTIVE')`,
        ),
        // CI3 "blank_punch_employees" counts distinct supervisors (kept; see the parity report).
        scalar(
          `SELECT COUNT(DISTINCT SUPERVISOR_NAME) AS TOTAL FROM ${empMaster}
              WHERE CURRENT_EMP_FLAG = 'Y' AND SUPERVISOR_NAME IS NOT NULL`,
        ),
        query(
          `SELECT COUNT(DISTINCT TRIM(TO_CHAR(EMP_NO))) AS PROCESSED,
                    SUM(${SAFE_NUMERIC_OT}) AS OVERTIME_HOURS,
                    COUNT(DISTINCT CASE WHEN ${SAFE_NUMERIC_OT} > 0 THEN TRIM(TO_CHAR(EMP_NO)) END) AS WITH_OVERTIME,
                    SUM(${safeNumber('LATE')}) AS LATE_MIN,
                    COUNT(DISTINCT CASE WHEN ${safeNumber('LATE')} > 0 THEN EMP_NO END) AS LATE_EMP,
                    SUM(${safeNumber('EARLY')}) AS EARLY_MIN,
                    COUNT(DISTINCT CASE WHEN ${safeNumber('EARLY')} > 0 THEN EMP_NO END) AS EARLY_EMP,
                    COUNT(CASE WHEN TRIM(ABSENCE) = '${AWOP}' THEN 1 END) AS ABSENT_DAYS,
                    COUNT(DISTINCT CASE WHEN TRIM(ABSENCE) = '${AWOP}' THEN EMP_NO END) AS ABSENT_EMP,
                    COUNT(CASE WHEN TRIM(ABSENCE) IS NOT NULL AND TRIM(ABSENCE) NOT IN ${NOT_LEAVE} THEN 1 END) AS LEAVE_DAYS
               FROM ${attSheet} WHERE ${inPeriod}`,
          range,
        ),
        query(
          `SELECT TO_CHAR(EMPLOYEE_NUMBER) AS EMP_NO, FULL_NAME, DEPARTMENT
               FROM ${empMaster} WHERE CURRENT_EMP_FLAG = 'Y'`,
        ),
        query(
          `SELECT TO_CHAR(TRUNC(ATT_DATE), 'YYYY-MM-DD') AS D,
                    COUNT(DISTINCT CASE WHEN TRIM(PUNCH_IN) IS NOT NULL OR TRIM(PUNCH_OUT) IS NOT NULL THEN EMP_NO END) AS PRESENT,
                    COUNT(DISTINCT CASE WHEN TRIM(ABSENCE) IS NOT NULL AND TRIM(ABSENCE) NOT IN ${NOT_LEAVE} THEN EMP_NO END) AS ON_LEAVE,
                    COUNT(DISTINCT CASE WHEN TRIM(ABSENCE) = '${AWOP}' THEN EMP_NO END) AS ABSENT,
                    COUNT(DISTINCT CASE WHEN ${safeNumber('LATE')} > 0 THEN EMP_NO END) AS LATE
               FROM ${attSheet} WHERE ${inPeriod}
              GROUP BY TRUNC(ATT_DATE) ORDER BY TRUNC(ATT_DATE)`,
          range,
        ),
        query(
          `SELECT TRIM(ABSENCE) AS TYPE, COUNT(*) AS DAYS FROM ${attSheet}
              WHERE ${inPeriod} AND TRIM(ABSENCE) IS NOT NULL AND TRIM(ABSENCE) <> 'Weekend'
              GROUP BY TRIM(ABSENCE) ORDER BY DAYS DESC, TYPE`,
          range,
        ),
        query(
          `SELECT TRIM(TO_CHAR(EMP_NO)) AS EMP_NO, MAX(EMP_NAME) AS EMP_NAME, SUM(${SAFE_NUMERIC_OT}) AS V
               FROM ${attSheet} WHERE ${inPeriod}
              GROUP BY TRIM(TO_CHAR(EMP_NO)) HAVING SUM(${SAFE_NUMERIC_OT}) > 0
              ORDER BY V DESC, EMP_NO FETCH FIRST 5 ROWS ONLY`,
          range,
        ),
        query(
          `SELECT TRIM(TO_CHAR(EMP_NO)) AS EMP_NO, MAX(EMP_NAME) AS EMP_NAME, SUM(${safeNumber('LATE')}) AS V
               FROM ${attSheet} WHERE ${inPeriod}
              GROUP BY TRIM(TO_CHAR(EMP_NO)) HAVING SUM(${safeNumber('LATE')}) > 0
              ORDER BY V DESC, EMP_NO FETCH FIRST 5 ROWS ONLY`,
          range,
        ),
      ]);
      const sheet = sheetRows[0] ?? {};
      const leaders = (rows) =>
        rows.map((row) => ({
          empNo: str(row.EMP_NO) ?? '',
          empName: str(row.EMP_NAME) ?? '',
          value: phpRound(num(row.V) ?? 0, 2),
        }));

      const processedEmployees = num(sheet.PROCESSED) ?? 0;
      const coverage = Math.min(
        100,
        Math.round((processedEmployees / Math.max(1, assignedEmployees)) * 100),
      );
      const overtime = num(sheet.OVERTIME_HOURS) ?? 0;

      return {
        period,
        process: {
          coverage,
          processedEmployees,
          assignedEmployees,
          statusText: coverage >= 95 ? 'Ready for payroll review' : 'Processing attention required',
        },
        totalEmployees,
        missingTimetableEmployees,
        blankPunchEmployees,
        overtimeHours: phpRound(overtime, 2),
        employeesWithOvertime: num(sheet.WITH_OVERTIME) ?? 0,
        departments: departmentHeadcount(
          masterRows.map((r) => ({ empNo: str(r.EMP_NO) ?? '', department: str(r.DEPARTMENT) })),
        ),
        trend: trendRows.map((row) => {
          const date = str(row.D) ?? '';
          return {
            date,
            label: dMY(date) ?? date,
            present: num(row.PRESENT) ?? 0,
            onLeave: num(row.ON_LEAVE) ?? 0,
            absent: num(row.ABSENT) ?? 0,
            late: num(row.LATE) ?? 0,
          };
        }),
        exceptions: {
          lateMinutes: num(sheet.LATE_MIN) ?? 0,
          lateEmployees: num(sheet.LATE_EMP) ?? 0,
          earlyMinutes: num(sheet.EARLY_MIN) ?? 0,
          earlyEmployees: num(sheet.EARLY_EMP) ?? 0,
          absentDays: num(sheet.ABSENT_DAYS) ?? 0,
          absentEmployees: num(sheet.ABSENT_EMP) ?? 0,
          leaveDays: num(sheet.LEAVE_DAYS) ?? 0,
        },
        absenceTypes: absenceRows.map((row) => ({
          type: str(row.TYPE) ?? '',
          days: num(row.DAYS) ?? 0,
        })),
        topOvertime: leaders(overtimeRows),
        topLate: leaders(lateRows),
      };
    },
  };
}
