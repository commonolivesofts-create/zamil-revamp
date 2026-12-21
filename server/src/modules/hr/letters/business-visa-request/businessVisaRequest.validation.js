import Joi from 'joi';
import {
  ISO_DATE_PATTERN,
  emptySchema,
  isoDateSchema,
  positiveIdSchema,
} from '../../../../shared/validation/common.validation.js';

// Legacy visa_request (Visa.php / Visa_model.php): the Business Visa Request form for a visitor
// coming to the company. The legacy APP_BU_INFO divisions, served by GET /lookups/options.
export const DIVISIONS = Object.freeze([
  Object.freeze({ code: '300000003618177', name: 'AAP BU' }),
  Object.freeze({ code: '300000003618190', name: 'PKG BU' }),
]);

export const STATUSES = Object.freeze(['DRAFT', 'INPROCESS', 'APPROVED', 'REJECTED', 'ACCEPTED']);

const iso = isoDateSchema({ pattern: ISO_DATE_PATTERN, errorCode: 'date.invalid', message: null });

// Every legacy column is VARCHAR2(500).
const required = (max = 500) => Joi.string().trim().min(1).max(max).required();
const optional = (max = 500) => Joi.string().trim().max(max).allow('').default('');

export const idParams = Joi.object({
  id: positiveIdSchema.required(),
});

export const documentParams = Joi.object({
  id: positiveIdSchema.required(),
  lineId: positiveIdSchema.required(),
});

export const empty = emptySchema;

export const listQuery = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  pageSize: Joi.number().integer().min(1).max(100).default(25),
  q: Joi.string().trim().max(200).allow(''),
  status: Joi.string()
    .valid(...STATUSES)
    .allow(''),
  division: Joi.string().trim().max(500).allow(''),
  dept: Joi.string().trim().max(500).allow(''),
  dateFrom: iso.allow(''),
  dateTo: iso.allow(''),
});

// The legacy form's required fields (address and "if other" were optional). Visa type and the
// expense boxes are check boxes; the server stores the legacy literals ('Single', 'Null', …).
export const writeBody = Joi.object({
  division: Joi.string()
    .valid(...DIVISIONS.map((item) => item.code))
    .required(),
  dept: required(),
  requestDate: iso.required(),
  visitorName: required(),
  visitorPhone: required(),
  nationality: required(),
  profession: required(),
  passportNo: required(),
  issueDate: iso.required(),
  expiryDate: iso.required(),
  companyName: required(),
  address: optional(),
  tel: required(),
  fax: required(),
  arrivalDate: iso.required(),
  comingFrom: required(),
  travelRoute: required(),
  visitPurpose: required(),
  saudiEmbassy: required(),
  visaSingle: Joi.boolean().default(false),
  visaMultiple: Joi.boolean().default(false),
  travelCompany: Joi.boolean().default(false),
  travelPersonal: Joi.boolean().default(false),
  travelOther: Joi.boolean().default(false),
  hotelCompany: Joi.boolean().default(false),
  hotelPersonal: Joi.boolean().default(false),
  hotelOther: Joi.boolean().default(false),
  otherDetails: optional(),
})
  .custom((value, helpers) => {
    if (value.expiryDate < value.issueDate)
      return helpers.message('expiryDate must not be before issueDate');
    if (!value.visaSingle && !value.visaMultiple) return helpers.message('Choose the visa type');
    if (value.visaSingle && value.visaMultiple)
      return helpers.message('Choose either the single or the multiple visa type, not both');
    if ((value.travelOther || value.hotelOther) && !value.otherDetails) {
      return helpers.message('otherDetails is required when "Others" is chosen');
    }
    return value;
  })
  .unknown(false);

export const documentBody = Joi.object({
  name: Joi.string().trim().max(500).allow('').default(''),
});
