// Contractor Summary (CI3 Contractor_model::get_summary / get_summary_stats / get_summary_detail;
// standalone modules/contractors oracleContractorSummaryRepository): hours and cost per contractor
// employee for a date range, the daily punches behind them and the rollup per contractor. Read
// only. Tables are named only through ebsSource: the contractor tables are ADW-owned, the punches
// and the department / job names come from the ADW mirror (decision D4-B). Every value is a bind.
//
// Same rows as the standalone SQL, with these equivalent rewrites:
// - the date range is applied to PUNCH_TIME inside the per-day grouping (index friendly) and the
//   day is TRUNC(PUNCH_TIME), not a text round trip that relied on the session's NLS settings;
// - CE.JOB is text: it is compared as a number only when it is one (CI3 raised ORA-01722 on any
//   other value), and the job name is the US row (several translations raised ORA-01427);
// - rows are ordered on the numeric employee number, as CI3 did, then by day in the daily list.
// - a division stored or chosen as its Oracle Fusion id counts as the CI3 code it stands for.
// The CI3 fixes of the standalone app are kept: the division filter compares the stored code, and
// the department filter runs outside the query that names it.
import { isMissingMirror } from './ebsSource.js';
import { clean } from './attendance.db.js';
import { contractorDivision } from './contractorDivisions.js';

/**
 * @typedef {{ from: string, to: string, dept: string, cont: string, div: string }} SummaryQuery
 *   from / to as YYYY-MM-DD (already resolved by the route); '' = no filter; div 'ALL' = no filter
 */

// The rows copied to ADW hold the Oracle Fusion division ids where EBS and the contractor form have
// the codes IBM / Z3P; both forms are the same two divisions (as in the idea and visa modules).
const DIVISION_CODE = `DECODE(CE.DIVISION, '300000003618177', 'IBM', '300000003618190', 'Z3P', CE.DIVISION)`;
const DIVISION_LABEL = `DECODE(${DIVISION_CODE}, 'IBM', 'AAP BU', 'Z3P', 'PKG BU')`;
const ACTIVE = `UPPER(TRIM(CO.STATUS)) = 'ACTIVE' AND UPPER(TRIM(CE.STATUS)) = 'ACTIVE'`;
const GROUP_BY = `CE.DIVISION, CO.CON_NUMBER, CO.CON_NAME, CE.EMPLOYEE_NUMBER, CE.EMPLOYEE_NAME,
                 CE.RATE, CE.PROD_DEP, CE.JOB, CE.IQAMAH`;

/** Hours and minutes of an 'HH24:MI:SS' text as decimal hours (CI3 leaves the seconds out). */
const clock = (time) => `TO_NUMBER(SUBSTR(${time}, 1, 2)) + TO_NUMBER(SUBSTR(${time}, 4, 2)) / 60`;
const FIRST_PUNCH = `MIN(TO_CHAR(T.PUNCH_TIME, 'HH24:MI:SS'))`;
const LAST_PUNCH = `MAX(TO_CHAR(T.PUNCH_TIME, 'HH24:MI:SS'))`;
const EMP_CODE = `TO_NUMBER(TRIM(REGEXP_SUBSTR(T.EMP_CODE, '^[0-9]+')))`;

/** One row per employee and day with a punch in the range. */
const dailyPunches = (t) => `(
          SELECT ${EMP_CODE} AS EMP_CODE, TRUNC(T.PUNCH_TIME) AS T_DATE,
                 ${FIRST_PUNCH} AS INN_P_IN, ${LAST_PUNCH} AS OUTT_P_OUT,
                 ROUND((${clock(LAST_PUNCH)}) - (${clock(FIRST_PUNCH)}), 2) AS HRS
            FROM ${t.iclockTransaction} T
           WHERE T.PUNCH_TIME >= TO_DATE(:fromDate, 'YYYY-MM-DD')
             AND T.PUNCH_TIME < TO_DATE(:toDate, 'YYYY-MM-DD') + 1
             AND REGEXP_LIKE(TRIM(T.EMP_CODE), '^[0-9]+$')
           GROUP BY ${EMP_CODE}, TRUNC(T.PUNCH_TIME))`;

const numberOrNull = (column) =>
  `CASE WHEN REGEXP_LIKE(${column}, '^[0-9]+$') THEN TO_NUMBER(${column}) ELSE NULL END`;
const departmentName = (t) =>
  `(SELECT DISTINCT NAME FROM ${t.hrOrganizationUnits} WHERE ORGANIZATION_ID = ${numberOrNull('CE.PROD_DEP')})`;
const jobName = (t) =>
  `(SELECT DISTINCT NAME FROM ${t.perJobsTl} WHERE LANGUAGE = 'US' AND JOB_ID = ${numberOrNull('CE.JOB')})`;

/** Binds and conditions of the filters, on the given column expressions. */
function filtersOf(query, columns) {
  const binds = { fromDate: query.from, toDate: query.to };
  const where = [];
  for (const [key, column] of Object.entries(columns)) {
    const value = query[key];
    if (!value || (key === 'div' && value.toUpperCase() === 'ALL')) continue;
    where.push(`${column} = :${key}`);
    // The page sends the Fusion id; DIV_CODE is the CI3 code.
    binds[key] = key === 'div' ? (contractorDivision(value)?.code ?? value) : value;
  }
  return { binds, where: where.length ? ` WHERE ${where.join(' AND ')}` : '' };
}

/** One row per active employee of an active contractor (0 hours without a punch). */
const employeeTotals = (t) => `
        SELECT ${DIVISION_CODE} AS DIV_CODE, ${DIVISION_LABEL} AS DIVISION, CO.CON_NUMBER AS CON_NO,
               CO.CON_NAME AS CON_NAME, ${departmentName(t)} AS DEP, CE.JOB AS JOB,
               CE.EMPLOYEE_NUMBER AS EMP_NO, CE.EMPLOYEE_NAME AS EMPLOYEE_NAME, CE.IQAMAH AS IQAMAH,
               CE.RATE AS RATE, NVL(SUM(X.HRS), 0) AS TOT_HRS,
               CE.RATE * NVL(SUM(X.HRS), 0) AS TOT_COST
          FROM ${t.conEmployeeInfo} CE
          JOIN ${t.contractorInfo} CO ON CE.CON_NUMBER = CO.CON_NUMBER
          LEFT JOIN ${dailyPunches(t)} X ON CE.EMPLOYEE_NUMBER = X.EMP_CODE
         WHERE ${ACTIVE}
         GROUP BY ${GROUP_BY}`;

/** Summary tab and CSV: one row per employee. */
export function contractorSummarySql(ebs, query) {
  const t = ebs.tables;
  const { binds, where } = filtersOf(query, { div: 'DIV_CODE', dept: 'DEP', cont: 'CON_NAME' });
  const sql = `
    SELECT CE.DIVISION, TO_CHAR(CE.CON_NO) AS CON_NO, CE.CON_NAME, CE.DEP, ${jobName(t)} AS JOB_NM,
           TO_CHAR(CE.EMP_NO) AS EMPLOYEE_NUMBER, CE.EMPLOYEE_NAME, TO_CHAR(CE.IQAMAH) AS IQAMAH,
           TO_CHAR(CE.RATE) AS RATE, TO_CHAR(CE.TOT_HRS) AS TOT_HRS, TO_CHAR(CE.TOT_COST) AS TOT_COST
      FROM (SELECT * FROM (${employeeTotals(t)})${where}) CE
     ORDER BY CE.CON_NO, CE.EMP_NO`;
  return { sql, binds };
}

/** Summary Group Wise tab: employees and cost per contractor. */
export function contractorStatsSql(ebs, query) {
  const { binds, where } = filtersOf(query, { div: 'DIV_CODE', dept: 'DEP', cont: 'CON_NAME' });
  const sql = `
    SELECT TO_CHAR(CON_NO) AS CON_NO, CON_NAME, TO_CHAR(COUNT(DISTINCT EMP_NO)) AS TOTAL_EMP,
           TO_CHAR(SUM(TOT_COST)) AS TOTAL_COST
      FROM (${employeeTotals(ebs.tables)})${where}
     GROUP BY CON_NO, CON_NAME
     ORDER BY CON_NO, CON_NAME`;
  return { sql, binds };
}

/** Report tab: one row per employee and day with a punch, hours limited to 0 - 11.5. */
export function contractorDetailSql(ebs, query) {
  const t = ebs.tables;
  const { binds, where } = filtersOf(query, { div: 'DIV_CODE', dept: 'DEP', cont: 'CON_NAME' });
  const sql = `
    SELECT TO_CHAR(T_DATE, 'DD-MON-RR', 'NLS_DATE_LANGUAGE=ENGLISH') AS T_DATE, DIVISION,
           TO_CHAR(CON_NO) AS CON_NO, CON_NAME, DEP_ID, DEP, TO_CHAR(EMP_NO) AS EMP_NO,
           EMPLOYEE_NAME, INN_P_IN, OUTT_P_OUT, TO_CHAR(ACT_HRS) AS ACT_HRS
      FROM (
        SELECT X.T_DATE, ${DIVISION_CODE} AS DIV_CODE, ${DIVISION_LABEL} AS DIVISION,
               CO.CON_NUMBER AS CON_NO, CO.CON_NAME AS CON_NAME, TO_CHAR(CE.PROD_DEP) AS DEP_ID,
               ${departmentName(t)} AS DEP, CE.EMPLOYEE_NUMBER AS EMP_NO, CE.EMPLOYEE_NAME,
               X.INN_P_IN, X.OUTT_P_OUT,
               CASE WHEN X.HRS < 0 THEN 0 WHEN X.HRS > 11.5 THEN 11.5 ELSE X.HRS END AS ACT_HRS
          FROM ${dailyPunches(t)} X
          JOIN ${t.conEmployeeInfo} CE ON CE.EMPLOYEE_NUMBER = X.EMP_CODE
          JOIN ${t.contractorInfo} CO ON CE.CON_NUMBER = CO.CON_NUMBER
         WHERE ${ACTIVE}) D${where}
     ORDER BY D.CON_NO, D.EMP_NO, D.T_DATE`;
  return { sql, binds };
}

const mapSummaryRow = (r) => ({
  division: clean(r.DIVISION),
  conNo: clean(r.CON_NO),
  conName: clean(r.CON_NAME),
  dep: clean(r.DEP),
  jobNm: clean(r.JOB_NM),
  employeeNumber: clean(r.EMPLOYEE_NUMBER),
  employeeName: clean(r.EMPLOYEE_NAME),
  iqamah: clean(r.IQAMAH),
  rate: clean(r.RATE),
  totHrs: clean(r.TOT_HRS),
  totCost: clean(r.TOT_COST),
});

const mapStatsRow = (r) => ({
  conNo: clean(r.CON_NO),
  conName: clean(r.CON_NAME),
  totalEmp: clean(r.TOTAL_EMP),
  totalCost: clean(r.TOTAL_COST),
});

const mapDetailRow = (r) => ({
  tDate: clean(r.T_DATE),
  division: clean(r.DIVISION),
  conNo: clean(r.CON_NO),
  conName: clean(r.CON_NAME),
  depId: clean(r.DEP_ID),
  dep: clean(r.DEP),
  empNo: clean(r.EMP_NO),
  employeeName: clean(r.EMPLOYEE_NAME),
  innPIn: clean(r.INN_P_IN),
  outtPOut: clean(r.OUTT_P_OUT),
  actHrs: clean(r.ACT_HRS),
});

/** The fallback only for a table that does not exist; every other error is thrown. */
const unlessMissing = (promise, fallback) =>
  promise.catch((error) => {
    if (isMissingMirror(error)) return fallback;
    throw error;
  });

/**
 * The reports scan the punches of the whole range and return thousands of rows, so they run on the
 * report pool; the filter lists run on the list pool.
 * @param {ReturnType<typeof import('./attendance.db.js').createAttendanceDb>} db
 * @param {ReturnType<typeof import('./ebsSource.js').ebsSource>} ebs
 */
export function contractorSummaryRepository(db, ebs) {
  const t = ebs.tables;
  const run = async ({ sql, binds }, map) => (await db.query('high', sql, binds)).map(map);
  const names = async (column, table) => {
    const rows = await db.query(
      'low',
      `SELECT DISTINCT ${column} AS NAME FROM ${table} ORDER BY 1`,
    );
    return rows.map((r) => clean(r.NAME)).filter(Boolean);
  };

  return Object.freeze({
    /**
     * The CI3 filter lists, both from the ADW-owned contractor tables, and whether every mirror
     * table the report reads exists.
     */
    async options() {
      const [departments, contractors, ebsAvailable] = await Promise.all([
        unlessMissing(names('DEPARTMENT', t.conEmployeeInfo), []),
        unlessMissing(names('CON_NAME', t.contractorInfo), []),
        unlessMissing(
          db
            .query(
              'low',
              `SELECT 1 AS OK FROM ${t.iclockTransaction}, ${t.hrOrganizationUnits}, ${t.perJobsTl} WHERE 1 = 0`,
            )
            .then(() => true),
          false,
        ),
      ]);
      return { departments, contractors, ebsAvailable };
    },

    /** @param {SummaryQuery} query */
    summary: (query) => run(contractorSummarySql(ebs, query), mapSummaryRow),
    /** @param {SummaryQuery} query */
    stats: (query) => run(contractorStatsSql(ebs, query), mapStatsRow),
    /** @param {SummaryQuery} query */
    detail: (query) => run(contractorDetailSql(ebs, query), mapDetailRow),
  });
}
