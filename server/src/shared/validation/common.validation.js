import Joi from 'joi';
import { isValidIsoDate } from '../utils/date.js';

export const POSITIVE_ID_PATTERN = /^[1-9][0-9]{0,18}$/;
export const NO_CONTROL_CHARACTERS_PATTERN = /^[^\p{Cc}]*$/u;
export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const STRICT_DATE_ONLY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export const emptySchema = Joi.object({});

/** Decimal positive identifier up to 19 digits, serialized cleanly for Oracle NUMBER(19,0). */
export const positiveIdSchema = Joi.string().pattern(POSITIVE_ID_PATTERN);

/** Reusable empty-object validation schema for endpoints taking no query/body payload. */
export function createEmptySchema() {
  return emptySchema;
}

/** Validates an ISO `YYYY-MM-DD` calendar date string without coercing it into a Date timestamp. */
export function isoDateSchema({
  pattern = STRICT_DATE_ONLY_PATTERN,
  errorCode = 'date.invalid',
  message = '{{#label}} must be a real calendar date in YYYY-MM-DD format',
} = {}) {
  let schema = Joi.string()
    .pattern(pattern)
    .custom((value, helpers) => (isValidIsoDate(value) ? value : helpers.error(errorCode)));

  if (message) {
    schema = schema.messages({ [errorCode]: message });
  }

  return schema;
}
