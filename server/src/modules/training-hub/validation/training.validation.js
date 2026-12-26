// Joi schemas for the trainer, assessments, library, setup, integration and audit routes, ported
// from the hub's zod schemas (packages/shared/src/schemas.ts) with the same limits. Unknown keys
// are refused (Joi's default).
import Joi from 'joi';

const id = Joi.number().integer().positive().max(Number.MAX_SAFE_INTEGER);
const text = (min, max) => Joi.string().trim().min(min).max(max);
const code = (max) =>
  text(2, max)
    .pattern(/^[A-Z0-9_]+$/)
    .message('Upper-case letters, digits and _');
const optionalText = (max) => Joi.string().trim().max(max).allow('').default('');
/** Record keyed by a person id (the hub's z.record(z.string(), …)), bounded in size. */
const personRecord = (value) =>
  Joi.object()
    .pattern(Joi.string().pattern(/^\d{1,15}$/), value)
    .max(1000);

export const ATTENDANCE_MARKS = Object.freeze(['PRESENT', 'LATE', 'ABSENT']);
export const RULE_SEVERITY = Object.freeze(['BLOCK', 'WARN']);

export const examParams = Joi.object({ id: id.required() });
export const questionParams = Joi.object({ id: id.required(), qid: id.required() });
export const assessmentParams = Joi.object({ sessionId: id.required() });
export const ruleParams = Joi.object({ code: Joi.string().max(40).required() });

export const attendanceBodySchema = Joi.object({
  marks: personRecord(Joi.string().valid(...ATTENDANCE_MARKS)).required(),
});

export const practicalBodySchema = Joi.object({
  marks: personRecord(Joi.number().integer().min(0).max(10).allow(null)).required(),
});

export const examBodySchema = Joi.object({
  passTheory: Joi.number().integer().min(0).max(100).required(),
  passPractical: Joi.number().integer().min(0).max(10).required(),
  hasPractical: Joi.boolean().default(true),
});

export const questionBodySchema = Joi.object({
  text: text(5, 1000).required(),
  choices: Joi.array().items(text(1, 300)).min(2).max(6).required(),
  correctIndex: Joi.number().integer().min(0).required(),
}).custom((v, helpers) => {
  if (v.correctIndex >= v.choices.length) return helpers.message('Pick a correct answer');
  if (new Set(v.choices.map((c) => c.toLowerCase())).size !== v.choices.length) {
    return helpers.message('Choices must be different');
  }
  return v;
});

export const publishBodySchema = Joi.object({ publish: Joi.boolean().required() });
export const forceBodySchema = Joi.object({ force: Joi.boolean().default(false) });

export const examSubmitBodySchema = Joi.object({
  answers: Joi.array().items(Joi.number().integer().min(0)).max(200).required(),
});

export const categoryBodySchema = Joi.object({
  code: code(20).required(),
  name: text(2, 100).required(),
  colorIndex: Joi.number().integer().min(1).max(8).default(1),
  sortOrder: Joi.number().integer().min(0).max(999).default(0),
});

export const skillBodySchema = Joi.object({
  code: code(30).required(),
  name: text(2, 150).required(),
  categoryId: id.required(),
  description: optionalText(500),
  level1: optionalText(300),
  level2: optionalText(300),
  level3: optionalText(300),
  level4: optionalText(300),
  active: Joi.boolean().default(true),
});

export const ruleBodySchema = Joi.object({
  enabled: Joi.boolean().required(),
  severity: Joi.string()
    .valid(...RULE_SEVERITY)
    .required(),
  paramValue: Joi.number().min(0).max(10_000_000).allow(null).default(null),
  message: optionalText(300),
});

// The screen always sends every setting, so a blank one ('') must pass here: some may be empty
// (JSM_MANDATORY_SKILLS). saveSettings() refuses a blank number or yes/no with its own message.
export const settingsBodySchema = Joi.object({
  values: Joi.object()
    .pattern(Joi.string().max(40), Joi.string().max(1000).allow(''))
    .max(100)
    .required(),
});

export const employeesQuerySchema = Joi.object({
  q: Joi.string().trim().max(100).allow('').default(''),
  inactive: Joi.string().valid('0', '1').default('0'),
});

export const employeePositionBodySchema = Joi.object({ positionId: id.allow(null).required() });

export const auditQuerySchema = Joi.object({
  q: Joi.string().trim().max(200).allow('').default(''),
});
