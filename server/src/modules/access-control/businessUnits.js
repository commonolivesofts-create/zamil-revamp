import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/index.js';

// Business-unit limits of role assignments (XX_ZRV_USER_ROLES.BUSINESS_UNITS): a comma-separated
// list of codes, or NULL for every unit.

/** Zamil's business units (the same codes as EH_EMPLOYEES and Oracle Fusion's units). */
export const BUSINESS_UNITS = Object.freeze(['AAP', 'PKG', 'APP']);

/**
 * Modules whose permissions honour the limit. Every other module ignores it, so an assignment can
 * be limited only for a role that grants something in one of these.
 */
export const BUSINESS_UNIT_MODULES = Object.freeze(['EXPENSE_HUB']);

/** Stands for an assignment without a limit when SQL joins several assignments into one list. */
export const EVERY_UNIT = '*';

/** A stored (or joined) list as a sorted array without repeats; null = every business unit. */
export function parseBusinessUnits(list) {
  if (list === null || list === undefined) return null;
  const units = new Set(
    list
      .split(',')
      .map((unit) => unit.trim())
      .filter(Boolean),
  );
  return units.has(EVERY_UNIT) ? null : [...units].sort();
}

/** The units a permission covers, given its assignments' list: only some modules have a limit. */
export const permissionBusinessUnits = (moduleCode, list) =>
  BUSINESS_UNIT_MODULES.includes(moduleCode) ? parseBusinessUnits(list) : null;

/** Whether holding `held` (null = every unit) covers all of `wanted` (null = every unit). */
export const coversBusinessUnits = (held, wanted) =>
  held === null || (wanted !== null && wanted.every((unit) => held.includes(unit)));

const RETRY_MS = 60_000;
let missingUntil = 0;

const isMissingColumn = (error) =>
  (error?.errorNum === 904 || /ORA-00904/.test(error?.message ?? '')) &&
  /BUSINESS_UNITS/i.test(error?.message ?? '');

/**
 * Runs `run(true)`, whose SQL may use XX_ZRV_USER_ROLES.BUSINESS_UNITS. A server deployed before
 * the migration that adds the column must keep working, so when the column is missing `run(false)`
 * answers without it: no limit can have been stored, so every assignment is unlimited. The answer
 * is remembered for a minute, so the failing statement is not repeated on every request.
 * `required`: the change needs the column (it stores a limit), so it is refused instead.
 */
export async function withBusinessUnitColumn(run, { required = false } = {}) {
  if (required || Date.now() >= missingUntil) {
    try {
      const result = await run(true);
      missingUntil = 0;
      return result;
    } catch (error) {
      if (!isMissingColumn(error)) throw error;
      missingUntil = Date.now() + RETRY_MS;
      logger.warn('XX_ZRV_USER_ROLES.BUSINESS_UNITS is missing: run its database migration');
      if (required) {
        throw new AppError(
          409,
          'BUSINESS_UNITS_NOT_AVAILABLE',
          'Roles cannot be limited to business units yet: the database has not been updated. Nothing was saved.',
        );
      }
    }
  }
  return run(false);
}
