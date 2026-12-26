import { executeRows as rows } from '../../../../database/queryHelpers.js';
import { CELEBRATION_TYPE } from '../celebrationTypes.js';
import * as genericEmailRepo from '../shared/celebrationEmail.repository.js';

const ACTIVE_EMPLOYEE = `E.CURRENT_EMP_FLAG = 'Y'`;

export async function findEmployeesWithBirthday(connection, todayDate) {
  const result = await rows(
    connection,
    `SELECT
       E.EMPLOYEE_NUMBER,
       E.FULL_NAME,
       E.EMAIL_ADDRESS,
       E.DATE_OF_BIRTH,
       E.JOB_TITLE,
       E.DEPARTMENT,
       E.GENDER
      FROM XX_DIGI_EMP_MASTER E
     WHERE ${ACTIVE_EMPLOYEE}
       AND E.DATE_OF_BIRTH IS NOT NULL
       AND TO_CHAR(E.DATE_OF_BIRTH, 'MM-DD') =
           TO_CHAR(TO_DATE(:today, 'YYYY-MM-DD'), 'MM-DD')
     ORDER BY E.FULL_NAME`,
    { today: todayDate },
  );

  return result.map((row) => ({
    employeeNumber: row.EMPLOYEE_NUMBER ?? null,
    fullName: row.FULL_NAME ?? null,
    emailAddress: row.EMAIL_ADDRESS ?? null,
    birthDate: row.DATE_OF_BIRTH ?? null,
    jobTitle: row.JOB_TITLE ?? null,
    department: row.DEPARTMENT ?? null,
    gender: row.GENDER ?? null,
  }));
}

// Test-only helper: returns employee master rows for the given numbers regardless of birth date.
// Used only when BIRTHDAY_TEST_FORCE_EMPLOYEE_NUMBERS is set in a non-production environment.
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
       E.DATE_OF_BIRTH,
       E.JOB_TITLE,
       E.DEPARTMENT,
       E.GENDER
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
    birthDate: row.DATE_OF_BIRTH ?? null,
    jobTitle: row.JOB_TITLE ?? null,
    department: row.DEPARTMENT ?? null,
    gender: row.GENDER ?? null,
  }));
}

// Tracking delegated to the generic celebration-email repository (type-bound).
export function isBirthdayNotified(connection, employeeNumber, birthdayYear) {
  return genericEmailRepo.isNotified(
    connection,
    CELEBRATION_TYPE.BIRTHDAY,
    employeeNumber,
    birthdayYear,
  );
}

export function markBirthdayNotified(connection, employeeNumber, birthdayYear, emailAddress) {
  return genericEmailRepo.markNotified(
    connection,
    CELEBRATION_TYPE.BIRTHDAY,
    employeeNumber,
    birthdayYear,
    emailAddress,
  );
}

export function markBirthdayFailed(
  connection,
  employeeNumber,
  birthdayYear,
  emailAddress,
  errorMessage,
) {
  return genericEmailRepo.markFailed(
    connection,
    CELEBRATION_TYPE.BIRTHDAY,
    employeeNumber,
    birthdayYear,
    emailAddress,
    errorMessage,
  );
}
