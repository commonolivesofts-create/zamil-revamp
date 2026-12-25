import Joi from 'joi';
import {
  activeStatus,
  code,
  id,
  optionalMultiline,
  page,
  pageSize,
  requiredText,
  rowVersion,
  search,
  sortDir,
} from '../wf2.validation.js';
import { FIELD_ROLES } from '../mapping/mappingModel.js';
import { TEMPLATE_EVENTS } from '../templates/templateModel.js';
import {
  APPROVAL_MODES,
  FIELD_TYPES,
  LEVEL_ACTIONS,
  MAX_LEVELS,
  MAX_ROUTES,
  OPERATORS,
  REJECTION_POLICIES,
} from './workflowModel.js';

/*
 * Request schemas for V2 workflows. The design (CONFIG_JSON) is validated structurally here;
 * workflowModel.validateDesign checks its meaning and validateBinding checks each bound form.
 */
const localName = Joi.string().pattern(/^[a-z][a-zA-Z0-9]{0,39}$/);
const label = Joi.string()
  .trim()
  .min(1)
  .max(120)
  .pattern(/^[^\p{Cc}]+$/u);
const employeeNumber = Joi.string()
  .trim()
  .pattern(/^[A-Za-z0-9-]{1,60}$/);
const scalar = Joi.alternatives(Joi.string().trim().max(200), Joi.number());

const approverSchema = Joi.object({
  type: Joi.string()
    .valid('EMPLOYEE', 'ROLE', 'REQUESTER', 'SUPERVISOR', 'EMPLOYEE_FROM_FIELD', 'LOOKUP_LIST')
    .required(),
  employeeNumber: Joi.when('type', {
    is: 'EMPLOYEE',
    then: employeeNumber.required(),
    otherwise: Joi.forbidden(),
  }),
  // Display only (the name shown in the designer); resolution always uses employeeNumber.
  displayName: Joi.when('type', {
    is: 'EMPLOYEE',
    then: Joi.string().trim().max(240).allow(null, ''),
    otherwise: Joi.forbidden(),
  }),
  roleCode: Joi.when('type', { is: 'ROLE', then: code(60).required(), otherwise: Joi.forbidden() }),
  depth: Joi.when('type', {
    is: 'SUPERVISOR',
    then: Joi.number().integer().min(1).max(5).required(),
    otherwise: Joi.forbidden(),
  }),
  // Skip the level when the employee has no supervisor that high, instead of refusing the request.
  optional: Joi.when('type', {
    is: 'SUPERVISOR',
    then: Joi.boolean().default(false),
    otherwise: Joi.forbidden(),
  }),
  field: Joi.when('type', {
    is: Joi.valid('SUPERVISOR', 'EMPLOYEE_FROM_FIELD'),
    then: localName.required(),
    otherwise: Joi.forbidden(),
  }),
  lookupType: Joi.when('type', {
    is: 'LOOKUP_LIST',
    then: Joi.string()
      .trim()
      .max(255)
      .pattern(/^[A-Z][A-Z0-9_]*$/)
      .required(),
    otherwise: Joi.forbidden(),
  }),
  lookupCode: Joi.when('type', {
    is: 'LOOKUP_LIST',
    then: Joi.string()
      .trim()
      .max(60)
      .pattern(/^[^\p{Cc}]+$/u)
      .allow('')
      .optional(),
    otherwise: Joi.forbidden(),
  }),
});

const ruleSchema = Joi.object({
  field: localName.required(),
  operator: Joi.string()
    .valid(...Object.keys(OPERATORS))
    .required(),
  value: scalar.allow(null, ''),
  values: Joi.array().items(scalar).max(50),
});
const conditionSchema = Joi.object({
  op: Joi.string().valid('AND', 'OR').required(),
  rules: Joi.array()
    .items(Joi.alternatives(ruleSchema, Joi.link('#wf2ConditionGroup')))
    .min(1)
    .max(20)
    .required(),
}).id('wf2ConditionGroup');

const levelSchema = Joi.object({
  id: localName.required(),
  name: label.required(),
  mode: Joi.string()
    .valid(...APPROVAL_MODES)
    .default('ANY'),
  quorum: Joi.number().integer().min(1).max(50).allow(null).default(null),
  rejectionPolicy: Joi.string()
    .valid(...REJECTION_POLICIES)
    .default('FIRST_REJECTION'),
  skipIfSameAsPrevious: Joi.boolean().default(true),
  excludeRequester: Joi.boolean().default(false),
  approvers: Joi.array().items(approverSchema).max(20).required(),
  fyi: Joi.array().items(approverSchema).max(20).default([]),
  actions: Joi.array()
    .items(Joi.string().valid(...LEVEL_ACTIONS))
    .unique()
    .min(1)
    .required(),
  commentRequired: Joi.array()
    .items(Joi.string().valid(...LEVEL_ACTIONS))
    .unique()
    .default([]),
  sla: Joi.object({
    dueHours: Joi.number().integer().min(1).max(2160).allow(null).default(null),
    reminderEveryHours: Joi.number().integer().min(1).max(720).allow(null).default(null),
    escalateAfterHours: Joi.number().integer().min(1).max(2160).allow(null).default(null),
    escalateTo: approverSchema.allow(null).default(null),
  }).default(),
});

export const designSchema = Joi.object({
  fields: Joi.array()
    .items(
      Joi.object({
        key: localName.required(),
        label: label.required(),
        type: Joi.string()
          .valid(...FIELD_TYPES)
          .required(),
        role: Joi.string()
          .valid(...FIELD_ROLES)
          .allow(null)
          .default(null),
      }),
    )
    .min(1)
    .max(60)
    .required(),
  routes: Joi.array()
    .items(
      Joi.object({
        id: localName.required(),
        name: label.required(),
        condition: conditionSchema.allow(null).default(null),
        levels: Joi.array().items(levelSchema).max(MAX_LEVELS).required(),
      }),
    )
    .min(1)
    .max(MAX_ROUTES)
    .required(),
  noMatch: Joi.string().valid('EXCEPTION').default('EXCEPTION'),
  // Email template (by stable template code) per event; events without one send no email.
  emails: Joi.object()
    .pattern(Joi.string().valid(...TEMPLATE_EVENTS), code(80))
    .default({}),
  // Events explicitly overridden by this workflow rather than using the Global Email standard.
  emailOverrides: Joi.array()
    .items(Joi.string().valid(...TEMPLATE_EVENTS))
    .max(20)
    .default([]),
});

const bindingSchema = Joi.object({
  formId: id.required(),
  eventCode: Joi.string().valid('SUBMIT', 'RESUBMIT').required(),
  // '*' = every organization; otherwise the scope value (the form mapping's organization scope).
  scopeKey: Joi.string()
    .trim()
    .max(400)
    .pattern(/^[^\p{Cc}]+$/u)
    .default('*'),
  fieldMap: Joi.object().pattern(localName, localName).max(60).required(),
});

export const workflowIdParams = Joi.object({ workflowId: id.required() });
export const workflowVersionParams = Joi.object({
  workflowId: id.required(),
  versionId: id.required(),
});

export const workflowListQuerySchema = Joi.object({
  page,
  pageSize,
  search,
  status: activeStatus,
  formId: id,
  sortBy: Joi.string()
    .valid('WORKFLOW_CODE', 'WORKFLOW_NAME', 'UPDATED_AT')
    .default('WORKFLOW_NAME'),
  sortDir,
});

const workflowFields = {
  workflowName: requiredText(200),
  description: optionalMultiline(1000),
};

export const workflowCreateBodySchema = Joi.object({
  workflowCode: code(80).required(),
  ...workflowFields,
  designMode: Joi.string().valid('STANDARD', 'ADVANCED').default('STANDARD'),
});
export const workflowUpdateBodySchema = Joi.object({ ...workflowFields, rowVersion });
export const workflowCloneBodySchema = Joi.object({
  workflowCode: code(80).required(),
  workflowName: requiredText(200),
  fromVersionId: id.required(),
});

export const versionCreateBodySchema = Joi.object({ cloneFromVersionId: id.required() });

export const versionUpdateBodySchema = Joi.object({
  designMode: Joi.string().valid('STANDARD', 'ADVANCED').required(),
  config: designSchema.required(),
  bindings: Joi.array().items(bindingSchema).max(30).default([]),
  effectiveFrom: Joi.date().iso().allow(null).default(null),
  effectiveTo: Joi.date().iso().allow(null).default(null),
  rowVersion,
});

export const versionDeleteQuerySchema = Joi.object({
  rowVersion: Joi.number().integer().min(1).max(9999999999).required(),
});

export const employeeSearchQuerySchema = Joi.object({
  search: Joi.string()
    .trim()
    .min(2)
    .max(100)
    .pattern(/^[^\p{Cc}%_]+$/u)
    .required(),
});

export const approverListCheckQuerySchema = Joi.object({
  lookupType: Joi.string()
    .trim()
    .max(255)
    .pattern(/^[A-Z][A-Z0-9_]*$/)
    .required(),
  lookupCode: Joi.string()
    .trim()
    .max(60)
    .pattern(/^[^\p{Cc}]+$/u)
    .allow('')
    .optional(),
});

const scalarValue = Joi.alternatives(Joi.string().trim().max(200), Joi.number()).allow(null);
export const resolvePreviewBodySchema = Joi.object({
  formId: id,
  key: Joi.object()
    .pattern(
      Joi.string().pattern(/^[A-Z][A-Z0-9_0]{0,127}$/),
      Joi.alternatives(Joi.string().max(200), Joi.number()),
    )
    .min(1)
    .max(5),
  values: Joi.object().pattern(localName, scalarValue).max(60),
})
  .xor('formId', 'values')
  .with('formId', 'key');

/** Simulation: the same input plus the moment of submission (default now; up to a year ahead). */
export const simulateBodySchema = resolvePreviewBodySchema.keys({
  at: Joi.date().iso(),
});

export const formFieldsParams = Joi.object({ formId: id.required() });
