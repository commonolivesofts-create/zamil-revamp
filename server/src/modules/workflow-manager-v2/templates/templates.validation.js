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
import { CONTEXT_RECIPIENTS, TEMPLATE_EVENTS } from './templateModel.js';

/* Request schemas for V2 email templates. */
const TEXT_LINE = /^[^\p{Cc}]*$/u;
const MULTILINE = /^[^\p{Cc}]*(?:[\t\r\n]+[^\p{Cc}]*)*$/u;

const recipient = Joi.object({
  type: Joi.string().valid('CONTEXT', 'EMPLOYEE', 'ROLE', 'LOOKUP_LIST').required(),
  who: Joi.when('type', {
    is: 'CONTEXT',
    then: Joi.string()
      .valid(...Object.keys(CONTEXT_RECIPIENTS))
      .required(),
    otherwise: Joi.forbidden(),
  }),
  employeeNumber: Joi.when('type', {
    is: 'EMPLOYEE',
    then: Joi.string()
      .trim()
      .pattern(/^[A-Za-z0-9-]{1,60}$/)
      .required(),
    otherwise: Joi.forbidden(),
  }),
  displayName: Joi.when('type', {
    is: 'EMPLOYEE',
    then: Joi.string().trim().max(240).allow(null, ''),
    otherwise: Joi.forbidden(),
  }),
  roleCode: Joi.when('type', { is: 'ROLE', then: code(60).required(), otherwise: Joi.forbidden() }),
  lookupType: Joi.when('type', {
    is: 'LOOKUP_LIST',
    then: Joi.string()
      .trim()
      .max(255)
      .pattern(/^[A-Z][A-Z0-9_]*$/)
      .required(),
    otherwise: Joi.forbidden(),
  }),
});
const recipients = Joi.array().items(recipient).max(20).default([]);

export const templateConfigSchema = Joi.object({
  subject: Joi.object({
    en: Joi.string().trim().min(1).max(300).pattern(TEXT_LINE).required(),
    ar: Joi.string().trim().max(300).pattern(TEXT_LINE).allow(null, '').empty('').default(null),
  }).required(),
  body: Joi.object({
    en: Joi.string().trim().min(1).max(20000).pattern(MULTILINE).required(),
    ar: Joi.string().trim().max(20000).pattern(MULTILINE).allow(null, '').empty('').default(null),
  }).required(),
  recipients: Joi.object({ to: recipients, cc: recipients, bcc: recipients }).required(),
  // Author-owned detail tables: rendered by {{lines}} as label + columns + rows.
  tables: Joi.array()
    .items(
      Joi.object({
        label: Joi.string().trim().min(1).max(200).required(),
        columns: Joi.array()
          .items(Joi.string().trim().min(1).max(200).required())
          .min(1)
          .max(6)
          .required(),
        rows: Joi.array()
          .items(Joi.array().items(Joi.string().trim().max(500).allow('').required()).max(6))
          .max(20),
      }),
    )
    .max(5)
    .default([]),
});

/** Render an unsaved editor draft; the same renderer as preview / test-send / delivery. */
export const templateDraftPreviewBodySchema = Joi.object({
  config: templateConfigSchema.required(),
  fields: Joi.object()
    .pattern(/^[a-z][a-zA-Z0-9]{0,39}$/, Joi.alternatives(Joi.string().max(500), Joi.number()))
    .default({}),
  // Live history rows built from the editor's current sample values.
  history: Joi.array()
    .items(Joi.array().items(Joi.string().max(500).allow('')).length(4))
    .max(20),
});

export const templateIdParams = Joi.object({ templateId: id.required() });
export const templateVersionParams = Joi.object({
  templateId: id.required(),
  versionId: id.required(),
});

export const templateListQuerySchema = Joi.object({
  page,
  pageSize,
  search,
  status: activeStatus,
  eventCode: Joi.string()
    .valid(...TEMPLATE_EVENTS)
    .optional(),
  sortBy: Joi.string()
    .valid('TEMPLATE_CODE', 'TEMPLATE_NAME', 'EVENT_CODE', 'UPDATED_AT')
    .default('TEMPLATE_NAME'),
  sortDir,
});

export const templateCreateBodySchema = Joi.object({
  templateCode: code(80).required(),
  templateName: requiredText(200),
  eventCode: Joi.string()
    .valid(...TEMPLATE_EVENTS)
    .required(),
  description: optionalMultiline(1000),
});
export const templateUpdateBodySchema = Joi.object({
  templateName: requiredText(200),
  description: optionalMultiline(1000),
  rowVersion,
});

export const templateVersionCreateBodySchema = Joi.object({ cloneFromVersionId: id.required() });
/** The editor passes ?forForm= so {{field.*}} can be checked against that workflow's fields. */
export const templateFormQuerySchema = Joi.object({
  formId: Joi.string()
    .pattern(/^[1-9][0-9]{0,18}$/)
    .optional(),
});
export const templateVersionUpdateBodySchema = Joi.object({
  config: templateConfigSchema.required(),
  rowVersion,
});
export const templateVersionDeleteQuerySchema = Joi.object({
  rowVersion: Joi.number().integer().min(1).max(9999999999).required(),
});
/**
 * Deleting a whole template: deactivation is the guard, so no optimistic lock is required.
 * `rowVersion` is accepted (older clients still send it) but deliberately not enforced — a stale
 * rowVersion must never stop someone removing a deactivated template.
 */
export const templateDeleteQuerySchema = Joi.object({
  rowVersion: Joi.number().integer().min(1).max(9999999999).optional(),
});

/** Preview / test-send: optional sample values for {{field.*}} placeholders. */
export const templatePreviewBodySchema = Joi.object({
  fields: Joi.object()
    .pattern(
      Joi.string().pattern(/^[a-z][a-zA-Z0-9]{0,39}$/),
      Joi.alternatives(Joi.string().max(500), Joi.number()).allow(null),
    )
    .max(60)
    .default({}),
});
