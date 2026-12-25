import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../../database/oracle.js';
import { logger } from '../../../../shared/logger/index.js';
import * as defaultRepository from './repository.js';
import {
  buildBirthdayEmailHtml,
  buildBirthdayEmailSubject,
  buildBirthdayEmailText,
} from './birthdayEmail.js';
import { DeliveryUnavailable } from '../../../notifications/delivery.js';

export function createBirthdayService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  delivery = null,
  now = () => new Date(),
} = {}) {
  const todayIso = (date) => {
    const d = date instanceof Date ? date : new Date(date);

    if (Number.isNaN(d.getTime())) {
      throw new Error('Invalid date supplied to birthday service');
    }

    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');

    return `${y}-${m}-${day}`;
  };

  const calculateAge = (birthDate, todayDate) => {
    const birth = new Date(birthDate);
    const today = new Date(todayDate);

    if (Number.isNaN(birth.getTime()) || Number.isNaN(today.getTime())) {
      throw new Error('Invalid birth date or current date');
    }

    let age = today.getFullYear() - birth.getFullYear();

    const birthMonth = birth.getMonth();
    const birthDay = birth.getDate();
    const todayMonth = today.getMonth();
    const todayDay = today.getDate();

    if (todayMonth < birthMonth || (todayMonth === birthMonth && todayDay < birthDay)) {
      age -= 1;
    }

    return age;
  };

  const sendBirthdayEmails = async () => {
    const today = now();
    const todayIsoStr = todayIso(today);

    const results = {
      sent: 0,
      failed: 0,
      skipped: 0,
      total: 0,
    };

    if (!delivery || !delivery.configured) {
      logger.warn('Birthday email delivery not configured; skipping.');
      return results;
    }

    let employees;

    try {
      employees = await withConnection(POOLS.LOW, (connection) =>
        repository.findEmployeesWithBirthday(connection, todayIsoStr),
      );
    } catch (error) {
      logger.error({ err: error }, 'Failed to query employees with birthdays');

      throw error;
    }

    if (!employees) {
      return results;
    }

    results.total = employees.length;

    for (const emp of employees) {
      if (!emp.employeeNumber || !emp.birthDate) {
        results.skipped += 1;

        logger.warn(
          { empNo: emp.employeeNumber ?? null },
          'Employee record is missing required birthday information',
        );

        continue;
      }

      const age = calculateAge(emp.birthDate, today);

      if (age < 1) {
        results.skipped += 1;
        continue;
      }

      const birthdayYear = today.getFullYear();

      let isNotified;

      try {
        isNotified = await withConnection(POOLS.LOW, (connection) =>
          repository.isBirthdayNotified(connection, emp.employeeNumber, birthdayYear),
        );
      } catch (error) {
        logger.error(
          { err: error, empNo: emp.employeeNumber },
          'Failed to check birthday notification status',
        );

        throw error;
      }

      if (isNotified) {
        results.skipped += 1;

        logger.info(
          { empNo: emp.employeeNumber, age },
          'Birthday notification already sent; skipping',
        );

        continue;
      }

      const email = emp.emailAddress?.trim();

      if (!email || !/^[^\s@]+@[^\s@]+$/.test(email)) {
        results.skipped += 1;

        logger.warn(
          { empNo: emp.employeeNumber },
          'Employee has no valid email address; skipping birthday email',
        );

        continue;
      }

      const employeeName = emp.fullName?.trim() || 'Employee';

      const subject = buildBirthdayEmailSubject(employeeName);
      const html = buildBirthdayEmailHtml(employeeName);
      const text = buildBirthdayEmailText(employeeName);

      try {
        await delivery.deliverWorkflowMessage({
          to: email,
          subject,
          text,
          html,
        });
      } catch (error) {
        const errorMsg =
          error instanceof DeliveryUnavailable ? error.reason : (error?.message ?? 'Unknown error');

        logger.error({ err: errorMsg, empNo: emp.employeeNumber }, 'Failed to send birthday email');

        try {
          await withTransaction(POOLS.LOW, async (connection) => {
            await repository.markBirthdayFailed(
              connection,
              emp.employeeNumber,
              birthdayYear,
              email,
              errorMsg,
            );
          });
        } catch (recordError) {
          logger.error(
            { err: recordError, empNo: emp.employeeNumber },
            'Failed to record birthday email failure; stopping the job',
          );

          throw new Error(
            `Email delivery and failure recording both failed for employee ${emp.employeeNumber}`,
            { cause: recordError },
          );
        }

        results.failed += 1;
        continue;
      }

      try {
        await withTransaction(POOLS.LOW, async (connection) => {
          await repository.markBirthdayNotified(
            connection,
            emp.employeeNumber,
            birthdayYear,
            email,
          );
        });
      } catch (error) {
        logger.error(
          { err: error, empNo: emp.employeeNumber },
          'Email was accepted by SMTP but its success record could not be saved',
        );

        throw new Error(
          `Email accepted but birthday tracking failed for employee ${emp.employeeNumber}`,
          { cause: error },
        );
      }

      results.sent += 1;

      logger.info(
        { empNo: emp.employeeNumber, age },
        'Birthday email sent and recorded successfully',
      );
    }

    return results;
  };

  return {
    sendBirthdayEmails,
    calculateAge,
  };
}
