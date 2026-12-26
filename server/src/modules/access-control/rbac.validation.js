import Joi from 'joi';
import { BUSINESS_UNITS } from './businessUnits.js';

// Codes follow the locked CHECK constraints (^[A-Z][A-Z0-9_]*$, trimmed); lengths follow the columns.
const code = (max) =>
  Joi.string()
    .max(max)
    .pattern(/^[A-Z][A-Z0-9_]*$/)
    .messages({
      'string.pattern.base': '{{#label}} must be upper-case letters, digits and underscores',
    });
const NO_CONTROL_CHARACTERS = /^[^\p{Cc}]+$/u;
const name = Joi.string().trim().min(1).max(120).pattern(NO_CONTROL_CHARACTERS);
const description = Joi.string().trim().min(1).max(500).allow(null);
// NUMBER(19,0) identifiers travel as decimal strings; never as JS numbers.
const id = Joi.string().pattern(/^[1-9][0-9]{0,18}$/);
const futureTimestamp = Joi.date()
  .iso()
  .greater('now')
  .allow(null)
  .messages({ 'date.greater': '{{#label}} must be in the future' });

export const emptyQuerySchema = Joi.object({});

/**
 * Module codes of the HRMS hubs (traininghub/, expensehub/, attendance/) that may ask for their
 * own slice of the caller's permissions (packages/hub-kit). An allowlist, so a hub can never read
 * another module's permissions, and never the security module's.
 */
export const HUB_MODULE_CODES = Object.freeze(['TRAINING_HUB', 'EXPENSE_HUB', 'ATTENDANCE']);

export const hubContextQuerySchema = Joi.object({
  module: Joi.string()
    .valid(...HUB_MODULE_CODES)
    .required(),
});
export const emptyBodySchema = Joi.object({});

export const pageQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).max(100000).default(1),
  limit: Joi.number().integer().min(1).max(100).default(25),
});

export const roleIdParams = Joi.object({ roleId: id.required() });
export const userIdParams = Joi.object({ userId: id.required() });
export const moduleIdParams = Joi.object({ moduleId: id.required() });
export const resourceIdParams = Joi.object({ resourceId: id.required() });
export const permissionIdParams = Joi.object({ permissionId: id.required() });
export const rolePermissionParams = Joi.object({
  roleId: id.required(),
  permissionId: id.required(),
});
export const userRoleParams = Joi.object({ userId: id.required(), roleId: id.required() });
export const userPermissionParams = Joi.object({
  userId: id.required(),
  permissionId: id.required(),
});
const catalogEntrySchema = Joi.object({
  entity: Joi.string().valid('MODULE', 'RESOURCE', 'PERMISSION').required(),
  id: id.required(),
});
export const catalogBulkSchema = Joi.object({
  action: Joi.string().valid('DEACTIVATE', 'DELETE').required(),
  entries: Joi.array()
    .items(catalogEntrySchema)
    .min(1)
    .max(100)
    .unique((left, right) => left.entity === right.entity && left.id === right.id)
    .required(),
});
export const rolePermissionBulkRevokeSchema = Joi.object({
  permissionIds: Joi.array().items(id).min(1).max(100).unique().required(),
});

export const createRoleSchema = Joi.object({
  roleCode: code(60).required(),
  roleName: name.required(),
  description,
});

export const updateRoleSchema = Joi.object({ roleName: name, description }).min(1);

export const createModuleSchema = Joi.object({
  moduleCode: code(60).required(),
  moduleName: name.required(),
  description,
  displayOrder: Joi.number().integer().min(0).max(99999),
});

export const createResourceSchema = Joi.object({
  resourceCode: code(80).required(),
  resourceName: name.required(),
  description,
});

export const createPermissionSchema = Joi.object({
  actionCode: code(40).required(),
  description,
});

export const activationSchema = Joi.object({ isActive: Joi.boolean().strict().required() });

export const assignRoleSchema = Joi.object({
  expiresAt: futureTimestamp,
  // null (or left out) = every business unit.
  businessUnits: Joi.array()
    .items(Joi.string().valid(...BUSINESS_UNITS))
    .min(1)
    .unique()
    .allow(null),
});

export const overrideSchema = Joi.object({
  effect: Joi.string().valid('ALLOW', 'DENY').required(),
  justification: Joi.string()
    .trim()
    .max(500)
    .pattern(NO_CONTROL_CHARACTERS)
    .allow('', null)
    .optional(),
  expiresAt: futureTimestamp,
});
