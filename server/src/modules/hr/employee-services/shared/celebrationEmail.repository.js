// Generic tracking repository for system-sent celebration emails.
// Parameterised by celebration type so every celebration kind shares one table.

export async function isNotified(connection, type, employeeNumber, eventYear) {
  const result = await connection.execute(
    `SELECT COUNT(*) AS CNT
       FROM XX_ZRV_EMP_CELEBRATION_EMAILS
      WHERE NOTIFICATION_TYPE = :type
        AND EMPLOYEE_NUMBER = :empNo
        AND EVENT_YEAR = :year
        AND STATUS = 'SENT'`,
    { type, empNo: employeeNumber, year: eventYear },
  );

  return Number(result.rows[0].CNT) > 0;
}

export async function markNotified(connection, type, employeeNumber, eventYear, emailAddress) {
  await connection.execute(
    `MERGE INTO XX_ZRV_EMP_CELEBRATION_EMAILS target
     USING (
       SELECT :type AS NOTIFICATION_TYPE,
              :empNo AS EMPLOYEE_NUMBER,
              :year  AS EVENT_YEAR
         FROM DUAL
     ) source
     ON (
       target.NOTIFICATION_TYPE = source.NOTIFICATION_TYPE
       AND target.EMPLOYEE_NUMBER = source.EMPLOYEE_NUMBER
       AND target.EVENT_YEAR = source.EVENT_YEAR
     )
     WHEN MATCHED THEN UPDATE SET
       target.EMAIL_ADDRESS = :email,
       target.STATUS = 'SENT',
       target.ERROR_MESSAGE = NULL,
       target.SENT_AT = SYSDATE
     WHEN NOT MATCHED THEN INSERT (
       NOTIFICATION_TYPE, EMPLOYEE_NUMBER, EVENT_YEAR, EMAIL_ADDRESS,
       STATUS, SENT_AT, ERROR_MESSAGE
     )
     VALUES (
       :type, :empNo, :year, :email, 'SENT', SYSDATE, NULL
     )`,
    { type, empNo: employeeNumber, year: eventYear, email: emailAddress },
  );
}

export async function markFailed(
  connection,
  type,
  employeeNumber,
  eventYear,
  emailAddress,
  errorMessage,
) {
  await connection.execute(
    `MERGE INTO XX_ZRV_EMP_CELEBRATION_EMAILS target
     USING (
       SELECT :type AS NOTIFICATION_TYPE,
              :empNo AS EMPLOYEE_NUMBER,
              :year  AS EVENT_YEAR
         FROM DUAL
     ) source
     ON (
       target.NOTIFICATION_TYPE = source.NOTIFICATION_TYPE
       AND target.EMPLOYEE_NUMBER = source.EMPLOYEE_NUMBER
       AND target.EVENT_YEAR = source.EVENT_YEAR
     )
     WHEN MATCHED THEN UPDATE SET
       target.EMAIL_ADDRESS = :email,
       target.STATUS = 'FAILED',
       target.ERROR_MESSAGE = :err,
       target.SENT_AT = SYSDATE
     WHEN NOT MATCHED THEN INSERT (
       NOTIFICATION_TYPE, EMPLOYEE_NUMBER, EVENT_YEAR, EMAIL_ADDRESS,
       STATUS, SENT_AT, ERROR_MESSAGE
     )
     VALUES (
       :type, :empNo, :year, :email, 'FAILED', SYSDATE, :err
     )`,
    {
      type,
      empNo: employeeNumber,
      year: eventYear,
      email: emailAddress,
      err: String(errorMessage ?? 'Unknown error').slice(0, 500),
    },
  );
}
