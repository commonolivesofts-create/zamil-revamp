import { logger } from '../../../../shared/logger/index.js';
import * as defaultRepository from './repository.js';
import { findEmployeesWithBirthday } from '../birthday/repository.js';
import { DeliveryUnavailable } from '../../../notifications/delivery.js';
import { buildWishEmailSubject, buildWishEmailHtml, buildWishEmailText } from './wishEmail.js';

export function createBirthdayWishesService({
  withConnection = null,
  withTransaction = null,
  delivery = null,
  now = () => new Date(),
} = {}) {
  const sendWish = async ({ senderEmployeeNumber, birthdayEmployeeNumber, message }) => {
    // Validate message is not empty
    if (!message || !message.trim()) {
      return { success: false, error: 'Wish message cannot be empty' };
    }

    // Validate sender and birthday employee exist
    let sender, birthdayEmp;
    try {
      sender = (await withConnection)
        ? withConnection(/* pool */ null, async (connection) =>
            defaultRepository.findEmployee(connection, senderEmployeeNumber),
          )
        : defaultRepository.findEmployee(null, senderEmployeeNumber);
      birthdayEmp = (await withConnection)
        ? withConnection(/* pool */ null, async (connection) =>
            defaultRepository.findEmployee(connection, birthdayEmployeeNumber),
          )
        : defaultRepository.findEmployee(null, birthdayEmployeeNumber);
    } catch {
      return { success: false, error: 'Failed to look up employee(s)' };
    }

    if (!sender || !birthdayEmp) {
      return { success: false, error: 'Employee not found' };
    }

    // Check for duplicate wish today
    let isDuplicate;
    try {
      isDuplicate = (await withConnection)
        ? withConnection(/* pool */ null, async (connection) =>
            defaultRepository.isWishSent(connection, birthdayEmployeeNumber, senderEmployeeNumber),
          )
        : defaultRepository.isWishSent(null, birthdayEmployeeNumber, senderEmployeeNumber);
    } catch {
      return { success: false, error: 'Failed to check duplicate' };
    }

    if (isDuplicate) {
      return { success: false, error: 'Duplicate wish already sent today' };
    }

    // Send email
    let emailSent = false;
    if (delivery && delivery.configured) {
      try {
        const email = birthdayEmp.emailAddress?.trim();
        if (!email || !/^[^\s@]+@[^\s@]+$/.test(email)) {
          return { success: false, error: 'Birthday employee has no valid email address' };
        }

        const subject = buildWishEmailSubject(sender.fullName, birthdayEmp.fullName);
        const html = buildWishEmailHtml(sender.fullName, birthdayEmp.fullName, message);
        const text = buildWishEmailText(sender.fullName, birthdayEmp.fullName, message);

        await delivery.deliverWorkflowMessage({
          to: email,
          subject,
          text,
          html,
        });

        emailSent = true;
      } catch (error) {
        const errorMsg =
          error instanceof DeliveryUnavailable ? error.reason : (error?.message ?? 'Unknown error');
        logger.error({ err: errorMsg }, 'Failed to send birthday wish email');
        return { success: false, error: 'Email sending failed' };
      }
    } else {
      logger.warn('Birthday wish delivery not configured; skipping email send.');
    }

    // Record wish in tracking table
    try {
      (await withTransaction)
        ? withTransaction(/* pool */ null, async (connection) =>
            defaultRepository.recordWish(connection, {
              birthdayEmpNo: birthdayEmployeeNumber,
              senderEmpNo: senderEmployeeNumber,
              message,
              status: emailSent ? 'SENT' : 'SKIPPED',
              errorMessage: emailSent ? null : 'Email delivery not configured',
            }),
          )
        : defaultRepository.recordWish(null, {
            birthdayEmpNo: birthdayEmployeeNumber,
            senderEmpNo: senderEmployeeNumber,
            message,
            status: emailSent ? 'SENT' : 'SKIPPED',
            errorMessage: emailSent ? null : 'Email delivery not configured',
          });
    } catch (recordError) {
      logger.error({ err: recordError }, 'Failed to record birthday wish in tracking table');
    }

    return { success: true, emailSent };
  };

  const getTodayBirthdays = async (excludeEmpNo) => {
    const today = now();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    const todayIso = `${y}-${m}-${d}`;

    if (!withConnection) return [];

    try {
      const employees = await withConnection(null, (connection) =>
        findEmployeesWithBirthday(connection, todayIso),
      );
      return employees.filter((e) => e.employeeNumber !== excludeEmpNo);
    } catch {
      return [];
    }
  };

  return {
    sendWish,
    getTodayBirthdays,
  };
}
