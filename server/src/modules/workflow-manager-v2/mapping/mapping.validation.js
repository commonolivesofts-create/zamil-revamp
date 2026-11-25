import Joi from 'joi';
import { id, optionalMultiline, requiredText, rowVersion } from '../wf2.validation.js';
import { FIELD_ROLES, FIELD_TYPES, MAX_LINE_ROWS, STATUS_OUTCOMES } from './mappingModel.js';

/*
 * Request schemas for V2 form mappings. The mapping config is validated structurally here
 * (shape, names, limits); mappingModel.validateMapping checks it against the live dictionary.
 */
const ORACLE_NAME = /^[A-Z][A-Z0-9_$#]{0,127}$/;
const oracleName = Joi.string().trim().uppercase().pattern(ORACLE_NAME);
// Names inside the mapping (lookup/line ids, field keys): camelCase, e.g. requesterEmployee.
const localName = Joi.string().pattern(/^[a-z][a-zA-Z0-9]{0,39}$/);
const label = Joi.string()
  .trim()
  .min(1)
  .max(120)
  .pattern(/^[^\p{Cc}]+$/u);

const joinPair = Joi.object({ parentColumn: oracleName.required(), column: oracleName.required() });
const join = Joi.array().items(joinPair).min(1).max(5).required();

export const mappingConfigSchema = Joi.object({
  mode: Joi.string().valid('SIMPLE', 'ADVANCED').default('SIMPLE'),
  main: Joi.object({
    object: oracleName.required(),
    key: Joi.array().items(oracleName).min(1).max(5).required(),
    keyAttested: Joi.boolean().default(false),
  }).required(),
  lookups: Joi.array()
    .items(
      Joi.object({
        id: localName.invalid('main').required(),
        label: label.required(),
        parent: Joi.alternatives(Joi.string().valid('main'), localName).required(),
        object: oracleName.required(),
        join,
        required: Joi.boolean().default(false),
      }),
    )
    .max(15)
    .default([]),
  lines: Joi.array()
    .items(
      Joi.object({
        id: localName.invalid('main').required(),
        label: label.required(),
        object: oracleName.required(),
        join,
        orderBy: Joi.array()
          .items(
            Joi.object({
              column: oracleName.required(),
              dir: Joi.string().valid('ASC', 'DESC').default('ASC'),
            }),
          )
          .max(3)
          .default([]),
        maxRows: Joi.number().integer().min(1).max(MAX_LINE_ROWS).default(50),
      }),
    )
    .max(5)
    .default([]),
  fields: Joi.array()
    .items(
      Joi.object({
        key: localName.required(),
        label: label.required(),
        source: Joi.alternatives(Joi.string().valid('main'), localName).required(),
        column: oracleName.required(),
        type: Joi.string()
          .valid(...FIELD_TYPES)
          .required(),
        role: Joi.string()
          .valid(...FIELD_ROLES)
          .allow(null)
          .default(null),
      }),
    )
    .max(150)
    .default([]),
  status: Joi.object({
    column: oracleName.required(),
    values: Joi.object(
      Object.fromEntries(
        STATUS_OUTCOMES.map((outcome) => [
          outcome,
          Joi.string()
            .max(100)
            .pattern(/^[^\p{Cc}]+$/u)
            .allow(null, '')
            .empty('')
            .default(null),
        ]),
      ),
    ).default(),
  }).required(),
  scope: Joi.object({
    type: Joi.string().valid('NONE', 'FIELD', 'FIXED').default('NONE'),
    field: Joi.when('type', {
      is: 'FIELD',
      then: localName.required(),
      otherwise: Joi.forbidden(),
    }),
    value: Joi.when('type', { is: 'FIXED', then: requiredText(100), otherwise: Joi.forbidden() }),
  }).default({ type: 'NONE' }),
});

export const formMappingParams = Joi.object({ formId: id.required(), mappingId: id.required() });

export const mappingCreateBodySchema = Joi.object({
  // Either a fresh config or a copy of an existing version of the same form.
  config: mappingConfigSchema,
  cloneFromMappingId: id,
}).xor('config', 'cloneFromMappingId');

export const mappingUpdateBodySchema = Joi.object({
  config: mappingConfigSchema.required(),
  rowVersion,
});

export const mappingDeleteQuerySchema = Joi.object({
  rowVersion: Joi.number().integer().min(1).max(9999999999).required(),
});

export const previewBodySchema = Joi.object({
  key: Joi.object()
    .pattern(oracleName, Joi.alternatives(Joi.string().max(200), Joi.number()))
    .min(1)
    .max(5)
    .required(),
});

export const sourceObjectsQuerySchema = Joi.object({
  search: Joi.string()
    .trim()
    .uppercase()
    .max(128)
    .pattern(/^[A-Z0-9_$#]*$/)
    .allow('')
    .optional(),
});
export const sourceObjectParams = Joi.object({ objectName: oracleName.required() });
export const sourceColumnParams = Joi.object({
  objectName: oracleName.required(),
  column: oracleName.required(),
});

export const publicationBodySchema = Joi.object({
  rowVersion,
  comment: optionalMultiline(2000),
});
