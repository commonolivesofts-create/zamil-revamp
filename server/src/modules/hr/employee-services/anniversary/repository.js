import { executeRows as rows } from '../../../../database/queryHelpers.js';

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

export async function isAnniversaryNotified(connection, employeeNumber, anniversaryYear) {
  const result = await connection.execute(
    `SELECT COUNT(*) AS CNT
       FROM XX_ZRV_EMP_ANNIVERSARY_EMAILS
      WHERE EMPLOYEE_NUMBER = :empNo
        AND ANNIVERSARY_YEAR = :year
        AND STATUS = 'SENT'`,
    { empNo: employeeNumber, year: anniversaryYear },
  );

  return Number(result.rows[0].CNT) > 0;
}

export async function markAnniversaryNotified(
  connection,
  employeeNumber,
  anniversaryYear,
  emailAddress,
) {
  await connection.execute(
    `MERGE INTO XX_ZRV_EMP_ANNIVERSARY_EMAILS target
     USING (
       SELECT :empNo AS EMPLOYEE_NUMBER,
              :year AS ANNIVERSARY_YEAR
       FROM DUAL
     ) source
     ON (
       target.EMPLOYEE_NUMBER = source.EMPLOYEE_NUMBER
       AND target.ANNIVERSARY_YEAR = source.ANNIVERSARY_YEAR
     )
     WHEN MATCHED THEN UPDATE SET
       target.EMAIL_ADDRESS = :email,
       target.STATUS = 'SENT',
       target.ERROR_MESSAGE = NULL,
       target.SENT_AT = SYSDATE
     WHEN NOT MATCHED THEN INSERT (
       EMPLOYEE_NUMBER, ANNIVERSARY_YEAR, EMAIL_ADDRESS,
       STATUS, SENT_AT, ERROR_MESSAGE
     )
     VALUES (
       :empNo, :year, :email, 'SENT', SYSDATE, NULL
     )`,
    {
      empNo: employeeNumber,
      year: anniversaryYear,
      email: emailAddress,
    },
  );
}

export async function markAnniversaryFailed(
  connection,
  employeeNumber,
  anniversaryYear,
  emailAddress,
  errorMessage,
) {
  await connection.execute(
    `MERGE INTO XX_ZRV_EMP_ANNIVERSARY_EMAILS target
     USING (
       SELECT :empNo AS EMPLOYEE_NUMBER,
              :year AS ANNIVERSARY_YEAR
       FROM DUAL
     ) source
     ON (
       target.EMPLOYEE_NUMBER = source.EMPLOYEE_NUMBER
       AND target.ANNIVERSARY_YEAR = source.ANNIVERSARY_YEAR
     )
     WHEN MATCHED THEN UPDATE SET
       target.EMAIL_ADDRESS = :email,
       target.STATUS = 'FAILED',
       target.ERROR_MESSAGE = :err,
       target.SENT_AT = SYSDATE
     WHEN NOT MATCHED THEN INSERT (
       EMPLOYEE_NUMBER, ANNIVERSARY_YEAR, EMAIL_ADDRESS,
       STATUS, SENT_AT, ERROR_MESSAGE
     )
     VALUES (
       :empNo, :year, :email, 'FAILED', SYSDATE, :err
     )`,
    {
      empNo: employeeNumber,
      year: anniversaryYear,
      email: emailAddress,
      err: String(errorMessage ?? 'Unknown error').slice(0, 500),
    },
  );
}
