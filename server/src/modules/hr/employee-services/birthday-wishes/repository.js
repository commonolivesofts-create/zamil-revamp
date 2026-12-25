import oracledb from 'oracledb';
import { executeRows as rows } from '../../../../database/queryHelpers.js';
import { CELEBRATION_TYPE } from '../celebrationTypes.js';
import * as genericWishRepo from '../shared/celebrationWish.repository.js';

export async function findEmployee(connection, employeeNumber) {
  const result = await rows(
    connection,
    `SELECT E.EMPLOYEE_NUMBER, E.FULL_NAME, E.EMAIL_ADDRESS, E.USER_ID
       FROM XX_DIGI_EMP_MASTER E
      WHERE E.EMPLOYEE_NUMBER = :empNo`,
    { empNo: employeeNumber },
  );

  if (!result.length) return null;

  return {
    employeeNumber: result[0].EMPLOYEE_NUMBER ?? null,
    fullName: result[0].FULL_NAME ?? null,
    emailAddress: result[0].EMAIL_ADDRESS ?? null,
    userId:
      result[0].USER_ID !== null && result[0].USER_ID !== undefined
        ? String(result[0].USER_ID)
        : null,
  };
}

// Celebrant profile photograph (uploaded through /auth/me/profile-image).
export async function findEmployeeAvatar(connection, employeeNumber) {
  const result = await rows(
    connection,
    `SELECT I.IMAGE_BLOB, I.MIME_TYPE
       FROM XX_DIGI_EMP_MASTER E
       JOIN XX_ZRV_USER_PROFILE_IMAGES I ON I.USER_ID = E.USER_ID
      WHERE E.EMPLOYEE_NUMBER = :empNo
        AND E.CURRENT_EMP_FLAG = 'Y'
        AND ROWNUM = 1`,
    { empNo: employeeNumber },
    { IMAGE_BLOB: { type: oracledb.BUFFER } },
  );

  const row = result[0];
  if (!row) return null;
  return { data: row.IMAGE_BLOB ?? Buffer.alloc(0), mimeType: row.MIME_TYPE || 'image/png' };
}

// Tracking delegated to the generic celebration-wish repository (type-bound).
export function isWishSent(
  connection,
  recipientEmpNo,
  senderEmpNo,
  type = CELEBRATION_TYPE.BIRTHDAY,
) {
  return genericWishRepo.isWishSent(connection, type, recipientEmpNo, senderEmpNo);
}

export function recordWish(connection, wish) {
  return genericWishRepo.recordWish(connection, wish.wishType ?? CELEBRATION_TYPE.BIRTHDAY, {
    recipientEmpNo: wish.birthdayEmpNo ?? wish.recipientEmpNo,
    senderEmpNo: wish.senderEmpNo,
    message: wish.message,
    status: wish.status,
    errorMessage: wish.errorMessage,
  });
}

export function getReceivedWishes(connection, recipientEmpNo, type = null) {
  return genericWishRepo.getReceivedWishes(connection, recipientEmpNo, type);
}

export function markReceivedWishesRead(connection, recipientEmpNo, type = null) {
  return genericWishRepo.markWishesRead(connection, recipientEmpNo, type);
}
