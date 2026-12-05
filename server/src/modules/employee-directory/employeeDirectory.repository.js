import { executeRows as rows, searchPattern } from '../../database/queryHelpers.js';

const ACTIVE_ACCOUNT = `CASE WHEN EXISTS (
  SELECT 1 FROM XX_ZRV_USERS U
   WHERE U.EMPLOYEE_NUMBER = E.EMPLOYEE_NUMBER
     AND U.ACCOUNT_STATUS = 'ACTIVE'
) THEN 'Y' ELSE 'N' END`;

/** Search current employees for the workflow designer. */
export async function searchCurrentEmployees(connection, { search, limit }) {
  const result = await rows(
    connection,
    `SELECT E.EMPLOYEE_NUMBER, E.FULL_NAME, E.JOB_TITLE, E.DEPARTMENT, E.DIVISION,
            ${ACTIVE_ACCOUNT} AS HAS_ACCOUNT
       FROM XX_DIGI_EMP_MASTER E
      WHERE E.CURRENT_EMP_FLAG = 'Y'
        AND (E.EMPLOYEE_NUMBER = :search
             OR UPPER(E.FULL_NAME) LIKE :pattern ESCAPE '\\')
      ORDER BY E.FULL_NAME
      FETCH FIRST :limit ROWS ONLY`,
    { search, pattern: searchPattern(search), limit },
  );

  return result.map((row) => ({
    employeeNumber: row.EMPLOYEE_NUMBER,
    fullName: row.FULL_NAME ?? null,
    jobTitle: row.JOB_TITLE ?? null,
    department: row.DEPARTMENT ?? null,
    division: row.DIVISION ?? null,
    hasAccount: row.HAS_ACCOUNT === 'Y',
  }));
}

/** Search current employees with active assignments for Share an Idea. */
export async function searchCurrentAssignees(connection, { search, limit }) {
  const pattern = search ? `%${String(search).toUpperCase()}%` : null;
  const result = await rows(
    connection,
    `SELECT DISTINCT E.EMPLOYEE_NUMBER, E.FULL_NAME, E.ORGANIZATION_NAME
       FROM XX_DIGI_EMP_MASTER E
      WHERE E.ASSIGNMENT_STATUS_TYPE_ID = 1
        AND E.CURRENT_EMP_FLAG = 'Y'
        AND (:pattern IS NULL
             OR UPPER(E.EMPLOYEE_NUMBER) LIKE :pattern
             OR UPPER(E.FULL_NAME) LIKE :pattern)
      ORDER BY E.EMPLOYEE_NUMBER
      FETCH FIRST :limit ROWS ONLY`,
    { pattern, limit },
  );

  return result.map((row) => ({
    employeeNumber: row.EMPLOYEE_NUMBER,
    fullName: row.FULL_NAME ?? null,
    department: row.ORGANIZATION_NAME ?? null,
  }));
}
