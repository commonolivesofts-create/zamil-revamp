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
import { DESIGN_THEMES } from './emailDesignSystem.js';
import { CONTEXT_RECIPIENTS, TEMPLATE_EVENTS } from './templateModel.js';

/* Request schemas for V2 email templates. */
const TEXT_LINE = /^[^\p{Cc}]*$/u;
// Linear-time; see NO_CONTROL_EXCEPT_LINES in ../wf2.validation.js.
const MULTILINE = /^(?:[^\p{Cc}]|[\t\r\n])*$/u;

const templateDesignSchema = Joi.object({
  theme: Joi.string()
    .valid(...Object.keys(DESIGN_THEMES))
    .default('zamil-corporate'),
  mode: Joi.string().valid('light', 'dark').default('light'),
  width: Joi.string().valid('680', '800', '100%').default('680'),
  logoUrl: Joi.string()
    .trim()
    .max(500)
    .pattern(/^https:\/\//i)
    .allow(null, '')
    .optional(),
  preheader: Joi.string().trim().max(240).pattern(TEXT_LINE).allow(null, '').optional(),
}).optional();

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
        style: Joi.object({
          stripe: Joi.boolean().default(true),
          bordered: Joi.boolean().default(false),
          compact: Joi.boolean().default(false),
        }).optional(),
      }),
    )
    .max(5)
    .default([]),
  design: templateDesignSchema,
  isGlobal: Joi.boolean().optional(),
});

/** Render an unsaved editor draft; allows in-progress empty text and sample overrides. */
const previewText = (max) =>
  Joi.string().trim().max(max).pattern(TEXT_LINE).allow(null, '').default('');
const previewMultiline = (max) =>
  Joi.string().trim().max(max).pattern(MULTILINE).allow(null, '').default('');

export const templateDraftPreviewBodySchema = Joi.object({
  config: Joi.object({
    subject: Joi.object({
      en: previewText(300),
      ar: previewText(300),
    }).required(),
    body: Joi.object({
      en: previewMultiline(20000),
      ar: previewMultiline(20000),
    }).required(),
    recipients: Joi.object({ to: recipients, cc: recipients, bcc: recipients }).default({
      to: [],
      cc: [],
      bcc: [],
    }),
    tables: templateConfigSchema.extract('tables'),
    design: templateDesignSchema,
    isGlobal: Joi.boolean().optional(),
  }).required(),
  fields: Joi.object()
    .pattern(
      /^[a-zA-Z][a-zA-Z0-9_]{0,60}$/,
      Joi.alternatives(Joi.string().max(500).allow(''), Joi.number()),
    )
    .default({}),
  // Live history rows built from the editor's current sample values.
  history: Joi.array()
    .items(Joi.array().items(Joi.string().max(500).allow('')).length(4))
    .max(20),
  eventCode: Joi.string()
    .valid(...TEMPLATE_EVENTS, 'AUTO_APPROVED')
    .allow(null, '')
    .optional(),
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

export const templateGlobalApplyBodySchema = Joi.object({
  resetOverrides: Joi.boolean().default(true),
}).default({ resetOverrides: true });

export const templateGlobalStandardBodySchema = Joi.object({
  resetOverrides: Joi.boolean().default(true),
  overwriteCustom: Joi.boolean().default(false),
}).default({ resetOverrides: true, overwriteCustom: false });
