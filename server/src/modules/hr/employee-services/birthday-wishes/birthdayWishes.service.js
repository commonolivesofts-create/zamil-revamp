import { logger } from '../../../../shared/logger/index.js';
import { riyadhTodayIso } from '../../../../shared/utils/date.js';
import { POOLS } from '../../../../database/oracle.js';
import * as defaultRepository from './repository.js';
import { findEmployeesWithBirthday, findEmployeesByNumbers } from '../birthday/repository.js';
import * as genericWishRepo from '../shared/celebrationWish.repository.js';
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
        ? await withConnection(POOLS.LOW, async (connection) =>
            defaultRepository.findEmployee(connection, senderEmployeeNumber),
          )
        : defaultRepository.findEmployee(null, senderEmployeeNumber);
      birthdayEmp = (await withConnection)
        ? await withConnection(POOLS.LOW, async (connection) =>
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
        ? await withConnection(POOLS.LOW, async (connection) =>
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
        ? await withTransaction(POOLS.LOW, async (connection) =>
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
    const todayIso = riyadhTodayIso(now());

    if (!withConnection) return [];

    let employees = [];
    try {
      employees = await withConnection(POOLS.LOW, (connection) =>
        findEmployeesWithBirthday(connection, todayIso),
      );
    } catch (error) {
      logger.error({ err: error }, 'Failed to load today birthdays');
      employees = [];
    }

    // TEST-only: allow forcing specific employees (e.g. Zaid) to be treated as
    // today's birthday employees without changing production records.
    const forcedNumbers = String(process.env.BIRTHDAY_TEST_FORCE_EMPLOYEE_NUMBERS || '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    const testMode =
      process.env.NODE_ENV !== 'production' && forcedNumbers.length > 0;
    if (testMode) {
      try {
        const forced = await withConnection(POOLS.LOW, (connection) =>
          findEmployeesByNumbers(connection, forcedNumbers),
        );
        const seen = new Set(employees.map((e) => String(e.employeeNumber)));
        for (const employee of forced) {
          if (!seen.has(String(employee.employeeNumber))) {
            employees.push(employee);
            seen.add(String(employee.employeeNumber));
          }
        }
      } catch (error) {
        logger.error({ err: error }, 'Failed to load forced birthday employees');
      }
    }

    return employees.filter((e) => String(e.employeeNumber) !== String(excludeEmpNo));
  };

  const getReceivedWishes = async (empNo) => {
    if (!withConnection) return [];
    try {
      const wishes = await withConnection(POOLS.LOW, (connection) =>
        genericWishRepo.getReceivedWishes(connection, empNo),
      );
      return Array.isArray(wishes) ? wishes : [];
    } catch (error) {
      logger.error({ err: error }, 'Failed to load received wishes');
      return [];
    }
  };

  return {
    sendWish,
    getTodayBirthdays,
    getReceivedWishes,
  };
}
