import { executeRows, searchPattern } from '../../../database/queryHelpers.js';

// CI3 Emp_overtime report (pmform). Read-only over the XXRPT_OVERTIME_REGISTER reporting view:
// one row per employee and year with monthly overtime hours and pay values.
export const SOURCE_VIEW = 'XXRPT_OVERTIME_REGISTER';
export const MONTHS = Object.freeze([
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
]);

const monthColumns = MONTHS.flatMap((month) => [`${month}_HOURS`, `${month}_PAY_VALUE`]);
const SELECT_COLUMNS = [
  'ORGANIZATION_NAME',
  'TRIM(TO_CHAR(YER)) AS YER',
  'PAYROLL_NAME',
  'TO_CHAR(EMPLOYEE_NUMBER) AS EMPLOYEE_NUMBER',
  'FULL_NAME',
  'BASIC',
  ...monthColumns,
  'CC',
].join(', ');
const TOTAL_COLUMNS = [
  'COUNT(*) AS TOTAL',
  'SUM(BASIC) AS BASIC',
  ...MONTHS.map((month) => `SUM(${month}_PAY_VALUE) AS ${month}`),
].join(', ');

// YER is compared as text so the bind works whether the view stores it as NUMBER or VARCHAR2.
// Every filter is bound; a null payroll or employee number means "all", like CI3's 'ALL'.
const WHERE = `WHERE TRIM(TO_CHAR(YER)) = :year
  AND (:payroll IS NULL OR PAYROLL_NAME = :payroll)
  AND (:employeeNumber IS NULL OR TO_CHAR(EMPLOYEE_NUMBER) = :employeeNumber)`;

const amount = (value) => (value === null || value === undefined ? null : Number(value));
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

export function mapRow(row) {
  return {
    organizationName: row.ORGANIZATION_NAME ?? null,
    year: row.YER ?? null,
    payrollName: row.PAYROLL_NAME ?? null,
    employeeNumber: row.EMPLOYEE_NUMBER ?? null,
    fullName: row.FULL_NAME ?? null,
    basic: amount(row.BASIC),
    months: MONTHS.map((month) => ({
      month,
      hours: amount(row[`${month}_HOURS`]),
      payValue: amount(row[`${month}_PAY_VALUE`]),
    })),
    costCenter: row.CC ?? null,
  };
}

export async function filters(connection) {
  const payrolls = await executeRows(
    connection,
    `SELECT DISTINCT PAYROLL_NAME AS NAME FROM ${SOURCE_VIEW}
     WHERE PAYROLL_NAME IS NOT NULL ORDER BY 1`,
  );
  const years = await executeRows(
    connection,
    `SELECT DISTINCT TRIM(TO_CHAR(YER)) AS YER FROM ${SOURCE_VIEW}
     WHERE YER IS NOT NULL ORDER BY 1 DESC`,
  );
  return { payrolls: payrolls.map((row) => row.NAME), years: years.map((row) => row.YER) };
}

export async function report(connection, { payroll, employeeNumber, year, page, limit }) {
  const binds = {
    year: String(year),
    payroll: payroll || null,
    employeeNumber: employeeNumber || null,
  };
  // Footer totals are computed over the whole filtered set, not only the current page.
  const [summary] = await executeRows(
    connection,
    `SELECT ${TOTAL_COLUMNS} FROM ${SOURCE_VIEW} ${WHERE}`,
    binds,
  );
  const total = Number(summary?.TOTAL ?? 0);
  const rows = total
    ? await executeRows(
        connection,
        `SELECT ${SELECT_COLUMNS} FROM ${SOURCE_VIEW} ${WHERE}
         ORDER BY ORGANIZATION_NAME, PAYROLL_NAME, EMPLOYEE_NUMBER
         OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
        { ...binds, offset: (page - 1) * limit, limit },
      )
    : [];
  return {
    rows: rows.map(mapRow),
    totals: {
      basic: round2(summary?.BASIC),
      payValues: Object.fromEntries(MONTHS.map((month) => [month, round2(summary?.[month])])),
    },
    page,
    limit,
    total,
  };
}

// Active employees for the Emp# picker (CI3 listOfEmp: XX_DIGI_EMP_MASTER, CURRENT_EMP_FLAG = 'Y').
export async function employees(connection, { q }) {
  return executeRows(
    connection,
    `SELECT TO_CHAR(e.employee_number) AS "employeeNumber", MAX(e.full_name) AS "name"
     FROM XX_DIGI_EMP_MASTER e
     WHERE e.current_emp_flag = 'Y' AND e.employee_number IS NOT NULL
       AND (:pattern IS NULL
         OR UPPER(TO_CHAR(e.employee_number)) LIKE :pattern ESCAPE '\\'
         OR UPPER(e.full_name) LIKE :pattern ESCAPE '\\')
     GROUP BY e.employee_number
     ORDER BY "employeeNumber"
     FETCH FIRST 25 ROWS ONLY`,
    { pattern: searchPattern(q, { emptyValue: null }) },
  );
}
