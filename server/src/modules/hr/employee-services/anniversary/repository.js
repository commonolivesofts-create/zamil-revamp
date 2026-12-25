import { executeRows as rows } from '../../../../database/queryHelpers.js';
import { CELEBRATION_TYPE } from '../celebrationTypes.js';
import * as genericEmailRepo from '../shared/celebrationEmail.repository.js';

const ACTIVE_EMPLOYEE = `E.CURRENT_EMP_FLAG = 'Y'`;

export async function findEmployeesWithAnniversary(connection, todayDate) {
  const result = await rows(
    connection,
    `SELECT
       E.EMPLOYEE_NUMBER,
       E.FULL_NAME,
       E.EMAIL_ADDRESS,
       E.JOB_TITLE,
       E.DEPARTMENT,
       E.GENDER,
       TO_CHAR(E.JOINING_DATE, 'YYYY-MM-DD') AS JOINING_DATE_ISO,
       TO_CHAR(E.JOINING_DATE, 'YYYY') AS JOINING_YEAR
      FROM XX_DIGI_EMP_MASTER E
     WHERE ${ACTIVE_EMPLOYEE}
       AND E.JOINING_DATE IS NOT NULL
       AND TO_CHAR(E.JOINING_DATE, 'MM-DD') =
           TO_CHAR(TO_DATE(:today, 'YYYY-MM-DD'), 'MM-DD')
     ORDER BY E.FULL_NAME`,
    { today: todayDate },
  );

  return result.map((row) => ({
    employeeNumber: row.EMPLOYEE_NUMBER ?? null,
    fullName: row.FULL_NAME ?? null,
    emailAddress: row.EMAIL_ADDRESS ?? null,
    jobTitle: row.JOB_TITLE ?? null,
    department: row.DEPARTMENT ?? null,
    gender: row.GENDER ?? null,
    joiningDate: row.JOINING_DATE_ISO ?? null,
    joiningYear: row.JOINING_YEAR ?? null,
  }));
}

// Test-only helper: returns active employee rows for the given numbers regardless of
// joining date. Used only when ANNIVERSARY_TEST_FORCE_EMPLOYEE_NUMBERS is set outside production.
export async function findEmployeesByNumbers(connection, employeeNumbers) {
  const numbers = (employeeNumbers || []).map((n) => String(n).trim()).filter(Boolean);
  if (numbers.length === 0) return [];
  const binds = {};
  const placeholders = numbers
    .map((n, i) => {
      binds[`n${i}`] = n;
      return `:n${i}`;
    })
    .join(', ');
  const result = await rows(
    connection,
    `SELECT
       E.EMPLOYEE_NUMBER,
       E.FULL_NAME,
       E.EMAIL_ADDRESS,
       E.JOB_TITLE,
       E.DEPARTMENT,
       E.GENDER,
       TO_CHAR(E.JOINING_DATE, 'YYYY-MM-DD') AS JOINING_DATE_ISO,
       TO_CHAR(E.JOINING_DATE, 'YYYY') AS JOINING_YEAR
      FROM XX_DIGI_EMP_MASTER E
     WHERE ${ACTIVE_EMPLOYEE}
       AND E.EMPLOYEE_NUMBER IN (${placeholders})
     ORDER BY E.FULL_NAME`,
    binds,
  );

  return result.map((row) => ({
    employeeNumber: row.EMPLOYEE_NUMBER ?? null,
    fullName: row.FULL_NAME ?? null,
    emailAddress: row.EMAIL_ADDRESS ?? null,
    jobTitle: row.JOB_TITLE ?? null,
    department: row.DEPARTMENT ?? null,
    gender: row.GENDER ?? null,
    joiningDate: row.JOINING_DATE_ISO ?? null,
    joiningYear: row.JOINING_YEAR ?? null,
  }));
}

// Tracking delegated to the generic celebration-email repository (type-bound).
export function isAnniversaryNotified(connection, employeeNumber, anniversaryYear) {
  return genericEmailRepo.isNotified(
    connection,
    CELEBRATION_TYPE.WORK_ANNIVERSARY,
    employeeNumber,
    anniversaryYear,
  );
}

export function markAnniversaryNotified(connection, employeeNumber, anniversaryYear, emailAddress) {
  return genericEmailRepo.markNotified(
    connection,
    CELEBRATION_TYPE.WORK_ANNIVERSARY,
    employeeNumber,
    anniversaryYear,
    emailAddress,
  );
}

export function markAnniversaryFailed(
  connection,
  employeeNumber,
  anniversaryYear,
  emailAddress,
  errorMessage,
) {
  return genericEmailRepo.markFailed(
    connection,
    CELEBRATION_TYPE.WORK_ANNIVERSARY,
    employeeNumber,
    anniversaryYear,
    emailAddress,
    errorMessage,
  );
}
