import Joi from 'joi';

const positiveId = Joi.number().integer().positive().required();

export const emptyQuerySchema = Joi.object({});

export const trainingRequestBodySchema = Joi.object({
  personId: positiveId,
  sessionId: positiveId,
  reason: Joi.string().trim().min(1).max(1000).required(),
});
