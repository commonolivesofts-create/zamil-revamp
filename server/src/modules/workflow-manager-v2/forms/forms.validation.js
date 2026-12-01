import Joi from 'joi';
import { TRIGGER_EVENT_CODES } from '../wf2.catalog.js';
import {
  activeStatus,
  code,
  DETAIL_ROUTE,
  id,
  optionalMultiline,
  optionalText,
  page,
  pageSize,
  requiredText,
  rowVersion,
  search,
  sortDir,
} from '../wf2.validation.js';

/* Form registry request schemas (XX_ZRV_WF2_FORMS). */

export const formIdParams = Joi.object({ formId: id.required() });

export const formListQuerySchema = Joi.object({
  page,
  pageSize,
  search,
  moduleCode: code(80).optional(),
  status: activeStatus,
  sortBy: Joi.string()
    .valid('FORM_CODE', 'FORM_NAME', 'MODULE_CODE', 'UPDATED_AT')
    .default('FORM_CODE'),
  sortDir,
});

const formFields = {
  formName: requiredText(200),
  moduleCode: code(80).required(),
  businessOwner: optionalText(200),
  detailRoute: Joi.string()
    .trim()
    .max(500)
    .pattern(DETAIL_ROUTE)
    .allow('', null)
    .empty('')
    .default(null),
  description: optionalMultiline(1000),
  triggerEvents: Joi.array()
    .items(Joi.string().valid(...TRIGGER_EVENT_CODES))
    .min(1)
    .unique()
    .required(),
};

/** Registration: FORM_CODE is chosen once and never changes afterwards. */
export const formCreateBodySchema = Joi.object({ formCode: code(80).required(), ...formFields });

export const formUpdateBodySchema = Joi.object({ ...formFields, rowVersion });

export const formRuntimeBodySchema = Joi.object({
  rowVersion,
  // Enabling requires an explicit statement that no other approval engine owns this form.
  confirmation: Joi.boolean().default(false),
  note: optionalMultiline(1000),
});
