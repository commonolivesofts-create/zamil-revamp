import { logger } from '../../../../shared/logger/index.js';
import { riyadhTodayIso } from '../../../../shared/utils/date.js';
import { POOLS } from '../../../../database/oracle.js';
import * as defaultRepository from './repository.js';
import { findEmployeesWithBirthday, findEmployeesByNumbers } from '../birthday/repository.js';
import {
  findEmployeesWithAnniversary,
  findEmployeesByNumbers as findAnniversaryEmployeesByNumbers,
} from '../anniversary/repository.js';
import { CELEBRATION_TYPE } from '../celebrationTypes.js';
import { DeliveryUnavailable } from '../../../notifications/delivery.js';
import { buildWishEmailSubject, buildWishEmailHtml, buildWishEmailText } from './wishEmail.js';

const ALLOWED_TYPES = new Set([CELEBRATION_TYPE.BIRTHDAY, CELEBRATION_TYPE.WORK_ANNIVERSARY]);
const AVATAR_BASE = '/api/v1/hr/birthday-wishes/avatar';

export function normalizeCelebrationType(value, { fallback = CELEBRATION_TYPE.BIRTHDAY } = {}) {
  const raw = String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  if (!raw) return fallback;
  if (raw === 'ANNIVERSARY' || raw === 'WORK_ANNIVERSARY') return CELEBRATION_TYPE.WORK_ANNIVERSARY;
  if (raw === 'BIRTHDAY') return CELEBRATION_TYPE.BIRTHDAY;
  return null;
}

function pronounsFor(gender) {
  const value = String(gender ?? '')
    .trim()
    .toLowerCase();
  if (value === 'male' || value === 'm') return { pronoun: 'his', objectPronoun: 'him' };
  if (value === 'female' || value === 'f') return { pronoun: 'her', objectPronoun: 'her' };
  return { pronoun: 'their', objectPronoun: 'them' };
}

// Completed years between an ISO joining date and the business date (Riyadh). The
// anniversary query already guarantees the month-day matches; the adjustment keeps the
// helper correct for forced test employees as well.
export function completedYears(joiningIso, todayIso) {
  const join = String(joiningIso ?? '')
    .slice(0, 10)
    .split('-')
    .map(Number);
  const today = String(todayIso ?? '')
    .slice(0, 10)
    .split('-')
    .map(Number);
  if (
    join.length !== 3 ||
    today.length !== 3 ||
    join.some(Number.isNaN) ||
    today.some(Number.isNaN)
  ) {
    return 0;
  }
  let years = today[0] - join[0];
  if (today[1] < join[1] || (today[1] === join[1] && today[2] < join[2])) years -= 1;
  return years;
}

function forcedNumbersFromEnv(name) {
  if (process.env.NODE_ENV === 'production') return [];
  return String(process.env[name] || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

function avatarUrlFor(employeeNumber) {
  const value = String(employeeNumber ?? '').trim();
  return value ? `${AVATAR_BASE}/${encodeURIComponent(value)}` : '';
}

function decorate(employee, celebrationType) {
  const employeeNumber =
    employee.employeeNumber !== null && employee.employeeNumber !== undefined
      ? String(employee.employeeNumber)
      : '';
  return {
    employeeNumber,
    fullName: employee.fullName ?? null,
    emailAddress: employee.emailAddress ?? null,
    jobTitle: employee.jobTitle ?? null,
    department: employee.department ?? null,
    gender: employee.gender ?? null,
    ...pronounsFor(employee.gender),
    celebrationType,
    ...(employee.birthDate !== undefined ? { birthDate: employee.birthDate ?? null } : {}),
    ...(employee.joiningDate !== undefined ? { joiningDate: employee.joiningDate ?? null } : {}),
    ...(employee.anniversaryYears !== undefined
      ? { anniversaryYears: employee.anniversaryYears }
      : {}),
    avatarUrl: avatarUrlFor(employeeNumber),
  };
}

export function createBirthdayWishesService({
  withConnection = null,
  withTransaction = null,
  delivery = null,
  now = () => new Date(),
} = {}) {
  const read = async (work) =>
    withConnection ? withConnection(POOLS.LOW, (connection) => work(connection)) : work(null);
  const write = async (work) =>
    withTransaction ? withTransaction(POOLS.LOW, (connection) => work(connection)) : work(null);

  const sendWish = async ({
    senderEmployeeNumber,
    birthdayEmployeeNumber,
    recipientEmployeeNumber,
    message,
    celebrationType,
  }) => {
    const recipientEmpNo = recipientEmployeeNumber ?? birthdayEmployeeNumber;
    const wishType = normalizeCelebrationType(celebrationType);
    if (!wishType) {
      return { success: false, error: 'Unsupported celebration type' };
    }

    if (!message || !String(message).trim()) {
      return { success: false, error: 'Wish message cannot be empty' };
    }

    if (!senderEmployeeNumber || !recipientEmpNo) {
      return { success: false, error: 'Sender and recipient are required' };
    }

    if (String(senderEmployeeNumber).trim() === String(recipientEmpNo).trim()) {
      return { success: false, error: 'You cannot send a wish to yourself' };
    }

    // Validate sender and recipient exist
    let sender, recipientEmp;
    try {
      sender = await read((connection) =>
        defaultRepository.findEmployee(connection, senderEmployeeNumber),
      );
      recipientEmp = await read((connection) =>
        defaultRepository.findEmployee(connection, recipientEmpNo),
      );
    } catch (error) {
      logger.error({ err: error }, 'Failed to look up wish employee(s)');
      return { success: false, error: 'Failed to look up employee(s)' };
    }

    if (!sender || !recipientEmp) {
      return { success: false, error: 'Employee not found' };
    }

    // Duplicate prevention is scoped to the celebration type and the current day.
    let isDuplicate;
    try {
      isDuplicate = await read((connection) =>
        defaultRepository.isWishSent(connection, recipientEmpNo, senderEmployeeNumber, wishType),
      );
    } catch (error) {
      logger.error({ err: error }, 'Failed to check duplicate wish');
      return { success: false, error: 'Failed to check duplicate' };
    }

    if (isDuplicate) {
      return {
        success: false,
        error:
          wishType === CELEBRATION_TYPE.WORK_ANNIVERSARY
            ? 'Duplicate anniversary wish already sent today'
            : 'Duplicate wish already sent today',
      };
    }

    // Send email
    let emailSent = false;
    if (delivery && delivery.configured) {
      try {
        const email = recipientEmp.emailAddress?.trim();
        if (!email || !/^[^\s@]+@[^\s@]+$/.test(email)) {
          return {
            success: false,
            error:
              wishType === CELEBRATION_TYPE.WORK_ANNIVERSARY
                ? 'Anniversary employee has no valid email address'
                : 'Birthday employee has no valid email address',
          };
        }

        const subject = buildWishEmailSubject(sender.fullName, recipientEmp.fullName, wishType);
        const html = buildWishEmailHtml(sender.fullName, recipientEmp.fullName, message, wishType);
        const text = buildWishEmailText(sender.fullName, recipientEmp.fullName, message, wishType);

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
        logger.error({ err: errorMsg }, 'Failed to send celebration wish email');
        return { success: false, error: 'Email sending failed' };
      }
    } else {
      logger.warn('Celebration wish delivery not configured; skipping email send.');
    }

    // Record wish in tracking table
    try {
      await write((connection) =>
        defaultRepository.recordWish(connection, {
          wishType,
          birthdayEmpNo: recipientEmpNo,
          senderEmpNo: senderEmployeeNumber,
          message,
          status: emailSent ? 'SENT' : 'SKIPPED',
          errorMessage: emailSent ? null : 'Email delivery not configured',
        }),
      );
    } catch (recordError) {
      logger.error({ err: recordError }, 'Failed to record celebration wish in tracking table');
      return { success: false, error: 'Failed to save wish' };
    }

    return { success: true, emailSent };
  };

  const loadTodayBirthdays = async (todayIso) => {
    const employees = await read((connection) => findEmployeesWithBirthday(connection, todayIso));
    const forced = forcedNumbersFromEnv('BIRTHDAY_TEST_FORCE_EMPLOYEE_NUMBERS');
    if (forced.length > 0) {
      const forcedEmployees = await read((connection) =>
        findEmployeesByNumbers(connection, forced),
      );
      const seen = new Set(employees.map((e) => String(e.employeeNumber)));
      for (const employee of forcedEmployees) {
        if (!seen.has(String(employee.employeeNumber))) {
          employees.push(employee);
          seen.add(String(employee.employeeNumber));
        }
      }
    }
    return employees.map((employee) => decorate(employee, CELEBRATION_TYPE.BIRTHDAY));
  };

  const loadTodayAnniversaries = async (todayIso) => {
    const employees = await read((connection) =>
      findEmployeesWithAnniversary(connection, todayIso),
    );
    const forced = forcedNumbersFromEnv('ANNIVERSARY_TEST_FORCE_EMPLOYEE_NUMBERS');
    if (forced.length > 0) {
      const forcedEmployees = await read((connection) =>
        findAnniversaryEmployeesByNumbers(connection, forced),
      );
      const seen = new Set(employees.map((e) => String(e.employeeNumber)));
      for (const employee of forcedEmployees) {
        if (!seen.has(String(employee.employeeNumber))) {
          employees.push(employee);
          seen.add(String(employee.employeeNumber));
        }
      }
    }
    return employees
      .map((employee) => {
        const years = completedYears(employee.joiningDate, todayIso);
        return { ...employee, anniversaryYears: years };
      })
      .filter((employee) => employee.anniversaryYears >= 1)
      .map((employee) => decorate(employee, CELEBRATION_TYPE.WORK_ANNIVERSARY));
  };

  const getTodayBirthdays = async (excludeEmpNo) => {
    const todayIso = riyadhTodayIso(now());
    let employees;
    try {
      employees = await loadTodayBirthdays(todayIso);
    } catch (error) {
      logger.error({ err: error }, 'Failed to load today birthdays');
      throw error;
    }
    return employees.filter((e) => String(e.employeeNumber) !== String(excludeEmpNo));
  };

  const getTodayAnniversaries = async (excludeEmpNo) => {
    const todayIso = riyadhTodayIso(now());
    let employees;
    try {
      employees = await loadTodayAnniversaries(todayIso);
    } catch (error) {
      logger.error({ err: error }, 'Failed to load today work anniversaries');
      throw error;
    }
    return employees.filter((e) => String(e.employeeNumber) !== String(excludeEmpNo));
  };

  const getTodayCelebrations = async (excludeEmpNo) => {
    const [birthdays, anniversaries] = await Promise.all([
      getTodayBirthdays(excludeEmpNo),
      getTodayAnniversaries(excludeEmpNo),
    ]);
    return [...birthdays, ...anniversaries];
  };

  const getReceivedWishes = async (empNo, type) => {
    let filter = null;
    if (type !== undefined && type !== null && String(type).trim() !== '') {
      filter = normalizeCelebrationType(type, { fallback: null });
      if (!filter) {
        return { success: false, error: 'Unsupported celebration type' };
      }
    }
    try {
      const wishes = await read((connection) =>
        defaultRepository.getReceivedWishes(connection, empNo, filter),
      );
      return { success: true, wishes: Array.isArray(wishes) ? wishes : [] };
    } catch (error) {
      logger.error({ err: error }, 'Failed to load received wishes');
      throw error;
    }
  };

  const getEmployeeAvatar = async (employeeNumber) => {
    const empNo = String(employeeNumber ?? '').trim();
    if (!empNo) return null;
    return read((connection) => defaultRepository.findEmployeeAvatar(connection, empNo));
  };

  const markReceivedWishesRead = async (empNo, type) => {
    const recipientEmpNo = String(empNo ?? '').trim();
    if (!recipientEmpNo) {
      return { success: false, error: 'Recipient is required' };
    }
    let filter = null;
    if (type !== undefined && type !== null && String(type).trim() !== '') {
      filter = normalizeCelebrationType(type, { fallback: null });
      if (!filter) {
        return { success: false, error: 'Unsupported celebration type' };
      }
    }
    try {
      const updatedCount = await write((connection) =>
        defaultRepository.markReceivedWishesRead(connection, recipientEmpNo, filter),
      );
      return { success: true, updatedCount };
    } catch (error) {
      logger.error({ err: error }, 'Failed to mark received wishes as read');
      throw error;
    }
  };

  return {
    sendWish,
    getTodayBirthdays,
    getTodayAnniversaries,
    getTodayCelebrations,
    getReceivedWishes,
    markReceivedWishesRead,
    getEmployeeAvatar,
  };
}

export { ALLOWED_TYPES };
