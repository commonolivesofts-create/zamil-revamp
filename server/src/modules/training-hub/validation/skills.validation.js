// Joi schemas for skills, team / gaps, the Job Skills Matrix and job mapping — the hub's zod
// schemas (packages/shared/src/schemas.ts) with the same limits. Unknown keys are refused.
import Joi from 'joi';

const REQUIREMENTS = ['R', 'O', 'U'];
const id = Joi.number().integer().positive().max(Number.MAX_SAFE_INTEGER);
const level = Joi.number().integer().min(0).max(4);
const text = (min, max) => Joi.string().trim().min(min).max(max);
const requirement = Joi.string().valid(...REQUIREMENTS);

/** Upper bounds the hub left open; they cap request size without limiting real use. */
export const MAX_ASSESSED_SKILLS = 500;
export const MAX_IMPORT_JOBS = 2000;

export const positionSkillParams = Joi.object({ id: id.required(), skillId: id.required() });

/** GET /gaps?positionId= (empty means every position, as the hub's `Number(q) || undefined`). */
export const gapsQuerySchema = Joi.object({ positionId: id.allow('') });

export const assessmentBodySchema = Joi.object({
  personId: id.required(),
  levels: Joi.object()
    .pattern(Joi.string().max(20), level.required())
    .max(MAX_ASSESSED_SKILLS)
    .required(),
  note: Joi.string().trim().max(500).allow('').default(''),
});

export const positionBodySchema = Joi.object({
  name: text(2, 150).required(),
  grade: Joi.string().trim().max(20).allow('').default(''),
  department: Joi.string().trim().max(150).allow('').default(''),
  jobNames: Joi.array().items(text(1, 240)).max(20).default([]),
  ownerPersonId: id.allow(null).default(null),
  requestLimit: Joi.number().integer().min(1).max(50).allow(null).default(null),
});

export const positionSkillBodySchema = Joi.object({
  skillId: id.required(),
  requirement: requirement.required(),
  targetLevel: level.required(),
  critical: Joi.boolean().default(false),
});

/** PUT /positions/:id/skills/:skillId — the skill comes from the path (a body copy is ignored). */
export const positionSkillUpdateBodySchema = positionSkillBodySchema.keys({ skillId: id });

export const positionSkillReplaceBodySchema = Joi.object({
  fromSkillId: id.required(),
  toSkillId: id.required(),
  requirement,
  targetLevel: level,
});

export const positionCopyBodySchema = Joi.object({
  fromPositionId: id.required(),
  mode: Joi.string().valid('merge', 'replace').required(),
});

export const positionDecisionBodySchema = Joi.object({
  action: Joi.string().valid('approve', 'return').required(),
  comment: Joi.string().trim().max(1000).allow('').default(''),
});

export const jobMapBodySchema = Joi.object({
  jobName: text(1, 240).required(),
  positionId: id.allow(null).required(),
});

export const jobImportBodySchema = Joi.object({
  jobNames: Joi.array().items(Joi.string().max(240).allow('')).max(MAX_IMPORT_JOBS),
});
