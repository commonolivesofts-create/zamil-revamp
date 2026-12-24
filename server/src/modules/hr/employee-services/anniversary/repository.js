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
       E.JOINING_DATE,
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
    joiningDate: row.JOINING_DATE ?? null,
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
