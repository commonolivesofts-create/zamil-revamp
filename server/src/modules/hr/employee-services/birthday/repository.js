import { executeRows as rows } from '../../../../database/queryHelpers.js';

const ACTIVE_EMPLOYEE = `E.CURRENT_EMP_FLAG = 'Y'`;

export async function findEmployeesWithBirthday(connection, todayDate) {
  const result = await rows(
    connection,
    `SELECT
       E.EMPLOYEE_NUMBER,
       E.FULL_NAME,
       E.EMAIL_ADDRESS,
       E.DATE_OF_BIRTH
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
  }));
}

export async function isBirthdayNotified(connection, employeeNumber, birthdayYear) {
  const result = await connection.execute(
    `SELECT COUNT(*) AS CNT
       FROM XX_ZRV_EMP_BIRTHDAY_EMAILS
      WHERE EMPLOYEE_NUMBER = :empNo
        AND BIRTHDAY_YEAR = :year
        AND STATUS = 'SENT'`,
    { empNo: employeeNumber, year: birthdayYear },
  );

  return Number(result.rows[0].CNT) > 0;
}

export async function markBirthdayNotified(connection, employeeNumber, birthdayYear, emailAddress) {
  await connection.execute(
    `MERGE INTO XX_ZRV_EMP_BIRTHDAY_EMAILS target
     USING (
       SELECT :empNo AS EMPLOYEE_NUMBER,
              :year AS BIRTHDAY_YEAR
       FROM DUAL
     ) source
     ON (
       target.EMPLOYEE_NUMBER = source.EMPLOYEE_NUMBER
       AND target.BIRTHDAY_YEAR = source.BIRTHDAY_YEAR
     )
     WHEN MATCHED THEN UPDATE SET
       target.EMAIL_ADDRESS = :email,
       target.STATUS = 'SENT',
       target.ERROR_MESSAGE = NULL,
       target.SENT_AT = SYSDATE
     WHEN NOT MATCHED THEN INSERT (
       EMPLOYEE_NUMBER, BIRTHDAY_YEAR, EMAIL_ADDRESS,
       STATUS, SENT_AT, ERROR_MESSAGE
     ) VALUES (
       :empNo, :year, :email, 'SENT', SYSDATE, NULL
     )`,
    {
      empNo: employeeNumber,
      year: birthdayYear,
      email: emailAddress,
    },
  );
}

export async function markBirthdayFailed(
  connection,
  employeeNumber,
  birthdayYear,
  emailAddress,
  errorMessage,
) {
  await connection.execute(
    `MERGE INTO XX_ZRV_EMP_BIRTHDAY_EMAILS target
     USING (
       SELECT :empNo AS EMPLOYEE_NUMBER,
              :year AS BIRTHDAY_YEAR
       FROM DUAL
     ) source
     ON (
       target.EMPLOYEE_NUMBER = source.EMPLOYEE_NUMBER
       AND target.BIRTHDAY_YEAR = source.BIRTHDAY_YEAR
     )
     WHEN MATCHED THEN UPDATE SET
       target.EMAIL_ADDRESS = :email,
       target.STATUS = 'FAILED',
       target.ERROR_MESSAGE = :err,
       target.SENT_AT = SYSDATE
     WHEN NOT MATCHED THEN INSERT (
       EMPLOYEE_NUMBER, BIRTHDAY_YEAR, EMAIL_ADDRESS,
       STATUS, SENT_AT, ERROR_MESSAGE
     ) VALUES (
       :empNo, :year, :email, 'FAILED', SYSDATE, :err
     )`,
    {
      empNo: employeeNumber,
      year: birthdayYear,
      email: emailAddress,
      err: String(errorMessage ?? 'Unknown error').slice(0, 500),
    },
  );
}
