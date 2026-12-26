import Joi from 'joi';
import {
  NO_CONTROL_CHARACTERS_PATTERN,
  STRICT_DATE_ONLY_PATTERN,
  emptySchema,
  isoDateSchema,
  positiveIdSchema,
} from '../../shared/validation/common.validation.js';
import { EQUIPMENT, fieldsOf } from './technical.forms.js';

export { emptySchema };

// The columns are sized in bytes, so lengths are checked in UTF-8 bytes. Line breaks are kept.
const TEXT = /^[^\p{Cc}]*$/u;
const LINES = /^(?:[^\p{Cc}]|[\t\r\n])*$/u;
const text = (max) =>
  Joi.string()
    .trim()
    .max(max, 'utf8')
    .pattern(max >= 200 ? LINES : TEXT)
    .allow('', null);
const number = (integer, max = 999999999) => {
  const schema = Joi.number().min(0).max(max);
  return (integer ? schema.integer() : schema.precision(3)).strict().allow(null);
};
const date = isoDateSchema({ pattern: STRICT_DATE_ONLY_PATTERN }).allow('', null);
const MAX_LINES = 100;
const MAX_QUESTIONS = 60;

function fieldSchema(field) {
  switch (field.kind) {
    case 'text':
      return text(field.max);
    case 'decimal':
      return number(false);
    case 'integer':
      return number(true);
    case 'date':
      return date;
    case 'pick':
      return Joi.string()
        .valid(...field.values)
        .allow('', null);
    case 'codes':
      return Joi.array()
        .items(Joi.string().valid(...Object.keys(field.columns)))
        .unique();
    case 'evidence':
      return Joi.object(
        Object.fromEntries(
          Object.keys(field.columns).map((code) => [
            code,
            Joi.object({ remarks: text(field.max) }),
          ]),
        ),
      );
    case 'answers':
      return Joi.object(
        Object.fromEntries(
          EQUIPMENT.map((equipment) => [
            `${field.stage}.${equipment}`,
            Joi.object()
              .pattern(Joi.string().pattern(/^\d{1,2}$/), Joi.string().valid(...field.values))
              .custom((value, helpers) =>
                Object.keys(value).some((key) => Number(key) >= MAX_QUESTIONS)
                  ? helpers.error('any.invalid')
                  : value,
              ),
          ]),
        ),
      );
    case 'lines':
      return Joi.array()
        .max(MAX_LINES)
        .items(
          Joi.object({
            type: Joi.string()
              .valid(...field.types)
              .required(),
            item: text(199),
            description: text(500),
            dosage: number(false, 100),
            kg: number(false),
          }),
        );
    default:
      return Joi.forbidden();
  }
}

/** The save body: any of the form's fields; files travel through their own endpoint. */
export function bodySchema(form) {
  return Joi.object(
    Object.fromEntries(
      Object.entries(fieldsOf(form))
        .filter(([, field]) => field.kind !== 'files')
        // Values the server fills are accepted and dropped.
        .map(([name, field]) => [name, field.server ? Joi.any().strip() : fieldSchema(field)]),
    ),
  );
}

export function listQuerySchema(form) {
  const fields = fieldsOf(form);
  const waits = form.sections
    .filter((section) => section.phase !== 'request')
    .map((section) => section.owner ?? 'RESULTS');
  return Joi.object({
    q: Joi.string().trim().max(100).pattern(NO_CONTROL_CHARACTERS_PATTERN).allow(''),
    status: Joi.string().valid('DRAFT', 'INPROCESS', 'APPROVED', 'REJECTED').allow(''),
    waitingOn: Joi.string()
      .valid(...new Set([...waits, 'APPROVAL']))
      .allow(''),
    from: date,
    to: date,
    page: Joi.number().integer().min(1).max(100000).default(1),
    pageSize: Joi.number().integer().min(1).max(100).default(25),
    ...Object.fromEntries(
      form.filters.map((name) => [
        name,
        Joi.string()
          .valid(...fields[name].values)
          .allow(''),
      ]),
    ),
  });
}

export const idParams = Joi.object({ id: positiveIdSchema.required() });
export const fileParams = Joi.object({
  id: positiveIdSchema.required(),
  fileId: Joi.string().guid().required(),
});

export const consumptionSchema = (form) =>
  Joi.object({
    rows: Joi.array()
      .max(MAX_LINES)
      .required()
      .items(
        form.consumption.kind === 'lines'
          ? Joi.object({ item: text(199), actualKg: decimalText(), comments: text(500) })
          : Joi.object({
              code: text(199).invalid('', null).required(),
              description: text(200),
              quantity: decimalText().invalid('', null).required(),
              remarks: text(500),
            }),
      ),
  });
// The consumption page sends the quantities as typed.
function decimalText() {
  return Joi.alternatives().try(
    Joi.string()
      .trim()
      .pattern(/^\d{1,9}(\.\d{0,3})?$|^\.\d{1,3}$/)
      .allow(''),
    number(false),
  );
}

/** Multipart text parts of an upload: the files field and, for evidence, the test's code. */
export const uploadSchema = (form) => {
  const fields = Object.entries(fieldsOf(form));
  const evidence = fields.filter(([, field]) => field.kind === 'evidence');
  return Joi.object({
    field: Joi.string()
      .valid(
        ...fields
          .filter(([, field]) => ['files', 'evidence'].includes(field.kind))
          .map(([name]) => name),
      )
      .required(),
    ...(evidence.length && {
      code: Joi.when('field', {
        is: Joi.valid(...evidence.map(([name]) => name)),
        then: Joi.string()
          .valid(...evidence.flatMap(([, field]) => Object.keys(field.columns)))
          .required(),
        otherwise: Joi.forbidden(),
      }),
    }),
  });
};
