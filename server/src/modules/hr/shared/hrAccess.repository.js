import { executeRows } from '../../../database/queryHelpers.js';

/** Checks whether the mapped active employee for `userId` carries the `XXZP_HR` lookup tag. */
export async function hasHrLookupTag(connection, userId) {
  const result = await executeRows(
    connection,
    `SELECT LOOKUP_CODE
       FROM XX_DIGI_LOOKUP_VALUES
      WHERE LOOKUP_TYPE = 'XXZP_HR'
        AND TAG = (SELECT TO_CHAR(MAX(E.USER_ID)) FROM XX_DIGI_EMP_MASTER E
              JOIN XX_ZRV_USERS U ON U.EMPLOYEE_NUMBER = E.EMPLOYEE_NUMBER
             WHERE U.USER_ID = :userId AND E.CURRENT_EMP_FLAG = 'Y'
             HAVING COUNT(DISTINCT E.USER_ID) = 1 AND COUNT(*) = COUNT(E.USER_ID))
      FETCH FIRST 1 ROWS ONLY`,
    { userId },
  );
  return result.length > 0;
}
