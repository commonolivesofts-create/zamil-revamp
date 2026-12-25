import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../../database/oracle.js';
import { logger } from '../../../../shared/logger/index.js';
import * as defaultRepository from './repository.js';
import {
  buildAnniversaryEmailHtml,
  buildAnniversaryEmailSubject,
  buildAnniversaryEmailText,
} from './anniversaryEmail.js';
import { DeliveryUnavailable } from '../../../notifications/delivery.js';

export function createAnniversaryService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  delivery = null,
  now = () => new Date(),
} = {}) {
  const todayIso = (date) => {
    const d = date instanceof Date ? date : new Date(date);

    if (Number.isNaN(d.getTime())) {
      throw new Error('Invalid date supplied to anniversary service');
    }

    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');

    return `${y}-${m}-${day}`;
  };

  const calculateYears = (joiningDate, todayDate) => {
    const join = new Date(joiningDate);
    const today = new Date(todayDate);

    if (Number.isNaN(join.getTime()) || Number.isNaN(today.getTime())) {
      throw new Error('Invalid joining date or current date');
    }

    let years = today.getFullYear() - join.getFullYear();

    const joinMonth = join.getMonth();
    const joinDay = join.getDate();
    const todayMonth = today.getMonth();
    const todayDay = today.getDate();

    if (todayMonth < joinMonth || (todayMonth === joinMonth && todayDay < joinDay)) {
      years -= 1;
    }

    return years;
  };

  const sendAnniversaryEmails = async () => {
    const today = now();
    const todayIsoStr = todayIso(today);

    const results = {
      sent: 0,
      failed: 0,
      skipped: 0,
      total: 0,
    };

    if (!delivery || !delivery.configured) {
      logger.warn('Anniversary email delivery not configured; skipping.');
      return results;
    }

    // Step 1: Find employees whose joining anniversary is today.
    let employees;

    try {
      employees = await withConnection(POOLS.LOW, (connection) =>
        repository.findEmployeesWithAnniversary(connection, todayIsoStr),
      );
    } catch (error) {
      logger.error({ err: error }, 'Failed to query employees with anniversaries');

      throw error;
    }

    if (!employees) {
      return results;
    }

    results.total = employees.length;

    // Step 2: Process each employee.
    for (const emp of employees) {
      if (!emp.employeeNumber || !emp.joiningDate) {
        results.skipped += 1;

        logger.warn(
          { empNo: emp.employeeNumber ?? null },
          'Employee record is missing required anniversary information',
        );

        continue;
      }

      const years = calculateYears(emp.joiningDate, today);

      if (years < 1) {
        results.skipped += 1;
        continue;
      }

      // Step 3: Check whether this anniversary was already sent.
      let isNotified;

      try {
        isNotified = await withConnection(POOLS.LOW, (connection) =>
          repository.isAnniversaryNotified(connection, emp.employeeNumber, years),
        );
      } catch (error) {
        logger.error(
          { err: error, empNo: emp.employeeNumber },
          'Failed to check anniversary notification status',
        );

        throw error;
      }

      if (isNotified) {
        results.skipped += 1;

        logger.info(
          { empNo: emp.employeeNumber, years },
          'Anniversary notification already sent; skipping',
        );

        continue;
      }

      // Step 4: Validate the employee email address.
      const email = emp.emailAddress?.trim();

      if (!email || !/^[^\s@]+@[^\s@]+$/.test(email)) {
        results.skipped += 1;

        logger.warn(
          { empNo: emp.employeeNumber },
          'Employee has no valid email address; skipping anniversary email',
        );

        continue;
      }

      // Step 5: Generate email content.
      const employeeName = emp.fullName?.trim() || 'Employee';

      const subject = buildAnniversaryEmailSubject(employeeName, years);
      const html = buildAnniversaryEmailHtml(employeeName, years);
      const text = buildAnniversaryEmailText(employeeName, years);

      // Step 6: Send the email.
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

        logger.error(
          { err: errorMsg, empNo: emp.employeeNumber },
          'Failed to send anniversary email',
        );

        // Record the failure so the next run can retry it.
        try {
          await withTransaction(POOLS.LOW, async (connection) => {
            await repository.markAnniversaryFailed(
              connection,
              emp.employeeNumber,
              years,
              email,
              errorMsg,
            );
          });
        } catch (recordError) {
          logger.error(
            { err: recordError, empNo: emp.employeeNumber },
            'Failed to record anniversary email failure; stopping the job',
          );

          throw new Error(
            `Email delivery and failure recording both failed for employee ${emp.employeeNumber}`,
            { cause: recordError },
          );
        }

        results.failed += 1;
        continue;
      }

      // Step 7: Record successful delivery.
      try {
        await withTransaction(POOLS.LOW, async (connection) => {
          await repository.markAnniversaryNotified(connection, emp.employeeNumber, years, email);
        });
      } catch (error) {
        logger.error(
          { err: error, empNo: emp.employeeNumber },
          'Email was accepted by SMTP but its success record could not be saved',
        );

        // Stop when tracking is unreliable to reduce duplicate-send risk.
        throw new Error(
          `Email accepted but anniversary tracking failed for employee ${emp.employeeNumber}`,
          { cause: error },
        );
      }

      results.sent += 1;

      logger.info(
        { empNo: emp.employeeNumber, years },
        'Anniversary email sent and recorded successfully',
      );
    }

    return results;
  };

  return {
    sendAnniversaryEmails,
    calculateYears,
  };
}
