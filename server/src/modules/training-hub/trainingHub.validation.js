import Joi from 'joi';

import { AppError } from '../../shared/errors/AppError.js';
import { DELIVERY_MODES, SESSION_TYPES } from './trainingHub.constants.js';

export const emptyQuerySchema = Joi.object({});
export const emptyBodySchema = Joi.object({});

/** POST /notifications/read: one notification, or all when `id` is omitted. */
export const markReadBodySchema = Joi.object({
  id: Joi.number().integer().positive().max(Number.MAX_SAFE_INTEGER),
});

const id = Joi.number().integer().positive().max(Number.MAX_SAFE_INTEGER);
const isoDate = Joi.string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/)
  .message('Use YYYY-MM-DD');
const hhmm = Joi.string()
  .pattern(/^([01]\d|2[0-3]):[0-5]\d$/)
  .message('Use HH:MM');
const level = Joi.number().integer().min(0).max(4);
const text = (min, max) => Joi.string().trim().min(min).max(max);

export const idParams = Joi.object({ id: id.required() });

export const sessionsQuerySchema = Joi.object({
  from: isoDate.allow(''),
  to: isoDate.allow(''),
});

export const catalogQuerySchema = Joi.object({
  personId: id,
  from: isoDate.allow(''),
});

export const eligibilityQuerySchema = Joi.object({ personId: id });

/** Session create / edit (the hub's `sessionInput`, same limits and cross-field rules). */
export const sessionBodySchema = Joi.object({
  title: text(5, 200).required(),
  skillId: id.required(),
  sessionType: Joi.string()
    .valid(...SESSION_TYPES)
    .required(),
  trainerPersonId: id.allow(null).default(null),
  provider: Joi.string().trim().max(200).allow('').default(''),
  startDate: isoDate.required(),
  endDate: isoDate.required(),
  startTime: hhmm.required(),
  endTime: hhmm.required(),
  capacity: Joi.number().integer().min(1).max(500).required(),
  externalSeats: Joi.number().integer().min(0).max(500).default(0),
  bandFrom: level.required(),
  bandTo: level.required(),
  costSar: Joi.number().min(0).max(10_000_000).required(),
  location: text(3, 200).required(),
  deliveryMode: Joi.string()
    .valid(...DELIVERY_MODES)
    .required(),
  description: Joi.string().trim().max(2000).allow('').default(''),
}).custom((v, helpers) => {
  // Cross-field rules: the message names the field, as the hub's form expects.
  const fail = (_field, message) => helpers.message(message);
  if (v.endDate < v.startDate) return fail('endDate', 'endDate must be on or after the start date');
  if (v.endTime <= v.startTime) return fail('endTime', 'endTime must be after the start time');
  if (v.bandFrom > v.bandTo) return fail('bandTo', 'bandTo cannot be below bandFrom');
  if (v.externalSeats > v.capacity)
    return fail('externalSeats', 'externalSeats cannot exceed capacity');
  if (v.sessionType === 'INTERNAL' && !v.trainerPersonId) {
    return fail('trainerPersonId', 'Choose an internal trainer');
  }
  if (v.sessionType === 'EXTERNAL' && v.provider.length < 2) {
    return fail('provider', 'Enter the provider name');
  }
  if (v.sessionType === 'EXTERNAL' && v.costSar <= 0) {
    return fail('costSar', 'External sessions need a cost');
  }
  return v;
});

export const cancelBodySchema = Joi.object({
  comment: Joi.string().trim().max(500).allow('').required(),
});

/** Joi validation with the main server's 400 envelope; unknown keys are refused. */
export function validate(schemas) {
  return (req, _res, next) => {
    for (const [part, schema] of Object.entries(schemas)) {
      const { error, value } = schema.validate(req[part] ?? {}, {
        abortEarly: false,
        convert: true,
      });
      if (error) {
        return next(
          new AppError(
            400,
            'VALIDATION',
            'Validation failed',
            error.details.map((e) => ({ field: e.path.join('.'), message: e.message })),
          ),
        );
      }
      Object.defineProperty(req, part, {
        value,
        writable: true,
        configurable: true,
        enumerable: true,
      });
    }
    next();
  };
}
