import oracledb from 'oracledb';

// Generic tracking repository for peer-to-peer celebration wishes.
// Parameterised by celebration type so every celebration kind shares one table.

export async function isWishSent(connection, type, recipientEmpNo, senderEmpNo) {
  const result = await connection.execute(
    `SELECT COUNT(*) AS CNT
       FROM XX_ZRV_EMP_CELEBRATION_WISHES
      WHERE WISH_TYPE = :type
        AND RECIPIENT_EMP_NO = :bEmpNo
        AND SENDER_EMP_NO = :sEmpNo
        AND TRUNC(SENT_AT) = TRUNC(SYSDATE)`,
    { type, bEmpNo: recipientEmpNo, sEmpNo: senderEmpNo },
    { outFormat: oracledb.OUT_FORMAT_OBJECT },
  );

  return Number(result.rows[0].CNT) > 0;
}

export async function getReceivedWishes(connection, recipientEmpNo, type = null) {
  const binds = { rEmpNo: recipientEmpNo };
  let typeFilter = '';
  if (type) {
    binds.type = type;
    typeFilter = 'AND W.WISH_TYPE = :type';
  }
  const result = await connection.execute(
    `SELECT
       W.WISH_ID,
       W.WISH_TYPE,
       W.WISH_MESSAGE,
       W.SENT_AT,
       W.READ_AT,
       W.SENDER_EMP_NO,
       E.FULL_NAME AS sender_full_name,
       E.EMAIL_ADDRESS AS sender_email
      FROM XX_ZRV_EMP_CELEBRATION_WISHES W
      JOIN XX_DIGI_EMP_MASTER E
        ON E.EMPLOYEE_NUMBER = W.SENDER_EMP_NO
     WHERE W.RECIPIENT_EMP_NO = :rEmpNo
       ${typeFilter}
     ORDER BY W.SENT_AT DESC`,
    binds,
    { outFormat: oracledb.OUT_FORMAT_OBJECT },
  );

  return result.rows.map((row) => ({
    wishId: row.WISH_ID !== null && row.WISH_ID !== undefined ? String(row.WISH_ID) : null,
    wishType: row.WISH_TYPE,
    message: row.WISH_MESSAGE,
    sentAt: row.SENT_AT ?? null,
    readAt: row.READ_AT ?? null,
    senderEmployeeNumber:
      row.SENDER_EMP_NO !== null && row.SENDER_EMP_NO !== undefined
        ? String(row.SENDER_EMP_NO)
        : null,
    senderFullName: row.SENDER_FULL_NAME ?? 'Unknown',
    senderEmail: row.SENDER_EMAIL ?? null,
  }));
}

export async function recordWish(connection, type, wish) {
  await connection.execute(
    `INSERT INTO XX_ZRV_EMP_CELEBRATION_WISHES
       (WISH_TYPE, RECIPIENT_EMP_NO, SENDER_EMP_NO, WISH_MESSAGE, SENT_AT, STATUS, ERROR_MESSAGE)
     VALUES (
       :type,
       :recipientEmpNo,
       :senderEmpNo,
       :message,
       SYSDATE,
       :status,
       :err
     )`,
    {
      type,
      recipientEmpNo: wish.recipientEmpNo,
      senderEmpNo: wish.senderEmpNo,
      message: wish.message,
      status: wish.status,
      err: wish.errorMessage ?? null,
    },
  );
}

export async function markWishesRead(connection, recipientEmpNo, type = null) {
  const binds = { rEmpNo: recipientEmpNo };
  let typeFilter = '';
  if (type) {
    binds.type = type;
    typeFilter = 'AND WISH_TYPE = :type';
  }
  const result = await connection.execute(
    `UPDATE XX_ZRV_EMP_CELEBRATION_WISHES
        SET READ_AT = SYSDATE
      WHERE RECIPIENT_EMP_NO = :rEmpNo
        ${typeFilter}
        AND READ_AT IS NULL`,
    binds,
    { autoCommit: false },
  );
  return Number(result.rowsAffected ?? 0);
}
