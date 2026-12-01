import Joi from 'joi';
import {
  id,
  NO_CONTROL_CHARACTERS,
  optionalMultiline,
  page,
  pageSize,
  rowVersion,
  search,
} from '../wf2.validation.js';
import { DELEGATION_ACTIONS, PHASES, SCOPE_TYPES } from './delegationModel.js';

/* Request schemas of My Delegations and delegation administration (lengths follow the DDL). */
export const delegationIdParams = Joi.object({ delegationId: id.required() });

const phase = Joi.string()
  .valid(...PHASES)
  .optional();

export const myListQuerySchema = Joi.object({
  direction: Joi.string().valid('FROM_ME', 'TO_ME').default('FROM_ME'),
  phase,
  page,
  pageSize,
});

export const adminListQuerySchema = Joi.object({
  phase,
  search,
  delegatorUserId: id.optional(),
  delegateUserId: id.optional(),
  page,
  pageSize,
});

export const peopleQuerySchema = Joi.object({
  search: Joi.string().trim().min(2).max(100).pattern(NO_CONTROL_CHARACTERS).required(),
});

const ruleFields = {
  delegateUserId: id.required(),
  scopeType: Joi.string()
    .valid(...SCOPE_TYPES)
    .required(),
  formId: Joi.when('scopeType', {
    is: 'FORM',
    then: id.required(),
    otherwise: Joi.valid(null).default(null),
  }),
  workflowId: Joi.when('scopeType', {
    is: 'WORKFLOW',
    then: id.required(),
    otherwise: Joi.valid(null).default(null),
  }),
  allowedActions: Joi.array()
    .items(Joi.string().valid(...DELEGATION_ACTIONS))
    .min(1)
    .max(DELEGATION_ACTIONS.length)
    .unique()
    .required(),
  startAt: Joi.date().iso().required(),
  endAt: Joi.date().iso().required(),
  reason: optionalMultiline(1000),
};

export const myCreateBodySchema = Joi.object(ruleFields);
export const adminCreateBodySchema = Joi.object({ ...ruleFields, delegatorUserId: id.required() });
export const updateBodySchema = Joi.object({ ...ruleFields, rowVersion });
export const revokeBodySchema = Joi.object({ rowVersion, reason: optionalMultiline(1000) });
