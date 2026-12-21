import { executeRows as rows } from '../../../../database/queryHelpers.js';

export async function findEmployee(connection, employeeNumber) {
  const result = await rows(
    connection,
    `SELECT E.EMPLOYEE_NUMBER, E.FULL_NAME, E.EMAIL_ADDRESS
       FROM XX_DIGI_EMP_MASTER E
      WHERE E.EMPLOYEE_NUMBER = :empNo`,
    { empNo: employeeNumber },
  );

  if (!result.length) return null;

  return {
    employeeNumber: result[0].EMPLOYEE_NUMBER ?? null,
    fullName: result[0].FULL_NAME ?? null,
    emailAddress: result[0].EMAIL_ADDRESS ?? null,
  };
}

export async function isWishSent(connection, birthdayEmpNo, senderEmpNo) {
  const result = await connection.execute(
    `SELECT COUNT(*) AS CNT
       FROM XX_ZRV_EMP_BIRTHDAY_WISHES
      WHERE BIRTHDAY_EMP_NO = :bEmpNo
        AND SENDER_EMP_NO = :sEmpNo
        AND TRUNC(SENT_AT) = TRUNC(SYSDATE)`,
    { bEmpNo: birthdayEmpNo, sEmpNo: senderEmpNo },
  );

  return Number(result.rows[0].CNT) > 0;
}

export async function recordWish(connection, wish) {
  await connection.execute(
    `INSERT INTO XX_ZRV_EMP_BIRTHDAY_WISHES
       (BIRTHDAY_EMP_NO, SENDER_EMP_NO, WISH_MESSAGE, SENT_AT, STATUS, ERROR_MESSAGE)
     VALUES
       (:bEmpNo, :sEmpNo, :msg, SYSDATE, :status, :err)`,
    {
      bEmpNo: wish.birthdayEmpNo,
      sEmpNo: wish.senderEmpNo,
      msg: wish.message,
      status: wish.status,
      err: wish.errorMessage ?? null,
    },
  );
}
