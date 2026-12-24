// Joi schemas for requests, approvals and delegations (ported from the hub's zod schemas in
// traininghub/packages/shared/src/schemas.ts, same limits). Unknown keys are refused.
import Joi from 'joi';

const id = Joi.number().integer().positive().max(Number.MAX_SAFE_INTEGER);
const isoDate = Joi.string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/)
  .message('Use YYYY-MM-DD');

/** requestCreateInput */
export const requestCreateSchema = Joi.object({
  personId: id.required(),
  sessionId: id.required(),
  reason: Joi.string().trim().min(1).max(1000).required(),
});

export const requestsQuerySchema = Joi.object({
  scope: Joi.string().valid('mine', 'team', 'all').default('mine'),
});

/** withdrawInput */
export const withdrawSchema = Joi.object({
  comment: Joi.string().trim().max(500).allow('').default(''),
});

/** decisionInput: a rejection needs a reason; a forward needs a target. */
export const decisionSchema = Joi.object({
  action: Joi.string().valid('approve', 'reject', 'forward').required(),
  comment: Joi.string().trim().max(1000).allow('').default(''),
  forwardTo: id,
}).custom((v, helpers) => {
  if (v.action === 'reject' && v.comment.length < 5) {
    return helpers.message('comment: Give a reason (at least 5 characters)');
  }
  if (v.action === 'forward' && !v.forwardTo) {
    return helpers.message('forwardTo: Choose who to forward to');
  }
  return v;
});

/** bulkApproveInput */
export const bulkApproveSchema = Joi.object({
  ids: Joi.array().items(id.required()).min(1).max(100).required(),
});

export const delegationsQuerySchema = Joi.object({
  all: Joi.string().valid('0', '1'),
});

/** delegationInput */
export const delegationSchema = Joi.object({
  fromPersonId: id,
  toPersonId: id.required(),
  startDate: isoDate.required(),
  endDate: isoDate.required(),
  reason: Joi.string().trim().max(300).allow('').default(''),
}).custom((v, helpers) =>
  v.endDate < v.startDate ? helpers.message('endDate: Must be on or after the start') : v,
);
