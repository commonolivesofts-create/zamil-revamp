// Request schemas: Joi rules behind the small parse() interface the routes use. Unknown properties
// are dropped (never stored); input is never echoed back in a message.
import Joi from 'joi';
import { EhError } from '../expenseHub.errors.js';

const OPTIONS = {
  abortEarly: false,
  convert: true,
  stripUnknown: true,
  errors: { wrap: { label: false }, label: 'key' },
};

function refuse(issues) {
  throw new EhError('VALIDATION', 'Check the highlighted fields and try again.', {
    issues,
    fields: Object.fromEntries(issues.toReversed().map((i) => [i.path || 'form', i.message])),
  });
}

/**
 * @param {import('joi').Schema} rules
 * @param {(value: object) => [string, string][]} [check] cross-field rules: every
 *   [field, message] that fails
 */
export function schema(rules, check) {
  return Object.freeze({
    rules,
    parse(value) {
      const result = rules.validate(value ?? {}, OPTIONS);
      if (result.error) {
        refuse(result.error.details.map((d) => ({ path: d.path.join('.'), message: d.message })));
      }
      const problems = check?.(result.value) ?? [];
      if (problems.length) refuse(problems.map(([path, message]) => ({ path, message })));
      return result.value;
    },
  });
}

/** JSON numbers only: a number sent as text is refused, as in the standalone hub. */
const strictNumber = () => Joi.number().strict();
export const id = () => strictNumber().integer().positive();
/** A positive id from the URL (always text). */
export const urlId = () => Joi.number().integer().positive().required();
export const version = () => strictNumber().integer().positive().required();
export const bool = () => Joi.boolean().strict();
export const number = strictNumber;
export const oneOf = (values) => Joi.string().valid(...values);
export const queryBool = () =>
  Joi.boolean().truthy('1', 'yes', 'on', 'y', 'enabled').falsy('0', 'no', 'off', 'n', 'disabled');
/** A JSON list only: Joi would also take the text "[1,2]". */
export const idList = () => Joi.array().strict().items(id());

const realDate = (value, helpers) => {
  const at = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== value
    ? helpers.error('string.isoDate')
    : value;
};
export const isoDate = () =>
  Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .custom(realDate)
    .messages({ 'string.pattern.base': 'Enter a date', 'string.isoDate': 'Enter a valid date' });

/**
 * Text that may be empty or null. The field itself must be sent: an update replaces the whole
 * record, so a forgotten field would silently erase what was stored.
 */
export const optionalText = (max) => Joi.string().trim().max(max).allow('', null).required();
export const pattern = (regex, message) =>
  Joi.string().trim().pattern(regex).messages({ 'string.pattern.base': message });

export const sarAmount = () =>
  pattern(/^\d{1,12}(\.\d{1,2})?$/, 'Enter an amount like 150 or 150.00');
export const unitRate = () =>
  pattern(/^\d{1,10}(\.\d{1,4})?$/, 'Enter a rate with up to 4 decimals');
