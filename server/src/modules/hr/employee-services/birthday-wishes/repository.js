import { executeRows as rows } from '../../../../database/queryHelpers.js';
import { CELEBRATION_TYPE } from '../celebrationTypes.js';
import * as genericWishRepo from '../shared/celebrationWish.repository.js';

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

// Tracking delegated to the generic celebration-wish repository (type-bound).
export function isWishSent(connection, birthdayEmpNo, senderEmpNo) {
  return genericWishRepo.isWishSent(
    connection,
    CELEBRATION_TYPE.BIRTHDAY,
    birthdayEmpNo,
    senderEmpNo,
  );
}

export function recordWish(connection, wish) {
  return genericWishRepo.recordWish(connection, CELEBRATION_TYPE.BIRTHDAY, {
    recipientEmpNo: wish.birthdayEmpNo ?? wish.recipientEmpNo,
    senderEmpNo: wish.senderEmpNo,
    message: wish.message,
    status: wish.status,
    errorMessage: wish.errorMessage,
  });
}
