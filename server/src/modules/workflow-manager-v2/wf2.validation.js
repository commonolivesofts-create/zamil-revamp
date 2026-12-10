import Joi from 'joi';

/*
 * Shared Joi primitives for Workflow Manager V2 request schemas. Lengths follow the
 * XX_ZRV_WF2_* DDL (docs/db/migrations/2026-11-25-wf2-configuration-schema/01-migration.sql).
 * NUMBER(19,0) identifiers travel as decimal strings; ROW_VERSION is the optimistic lock.
 */
export const id = Joi.string().pattern(/^[1-9][0-9]{0,18}$/);
export const NO_CONTROL_CHARACTERS = /^[^\p{Cc}]+$/u;
// Multi-line text (comments, descriptions): control characters other than tab / line breaks.
// Each character is either a non-control character or a tab/line break; the two classes are
// disjoint, so matching is linear. The former `[^Cc]*(?:[\t\r\n]+[^Cc]*)*` backtracked
// exponentially on a run of line breaks followed by a control character, freezing the event
// loop for minutes on a single 4000-character comment.
export const NO_CONTROL_EXCEPT_LINES = /^(?:[^\p{Cc}]|[\t\r\n])*$/u;

export const requiredText = (max) =>
  Joi.string().trim().min(1).max(max).pattern(NO_CONTROL_CHARACTERS).required();
export const optionalText = (max) =>
  Joi.string()
    .trim()
    .max(max)
    .pattern(NO_CONTROL_CHARACTERS)
    .allow('', null)
    .empty('')
    .default(null);
export const optionalMultiline = (max) =>
  Joi.string()
    .trim()
    .max(max)
    .pattern(NO_CONTROL_EXCEPT_LINES)
    .allow('', null)
    .empty('')
    .default(null);

// Stable machine codes: upper-case letters, digits and underscores, starting with a letter.
export const CODE = /^[A-Z][A-Z0-9_]*$/;
export const code = (max) => Joi.string().trim().max(max).pattern(CODE);

// An application route of the React frontend, such as /hr/requisitions/:requisitionId.
// Never a URL with a scheme or host.
const SEGMENT = '(?::[A-Za-z][A-Za-z0-9]*|[a-z0-9][a-z0-9-]*)';
export const DETAIL_ROUTE = new RegExp(`^/${SEGMENT}(?:/${SEGMENT})*$`);

export const rowVersion = Joi.number().integer().min(1).max(9999999999).required();
export const page = Joi.number().integer().min(1).max(100000).default(1);
export const pageSize = Joi.number().integer().min(1).max(100).default(20);
export const search = Joi.string()
  .trim()
  .max(100)
  .pattern(NO_CONTROL_CHARACTERS)
  .allow('')
  .optional();
export const activeStatus = Joi.string().valid('ACTIVE', 'INACTIVE').optional();
export const sortDir = Joi.string().valid('asc', 'desc').default('asc');

export const emptyQuerySchema = Joi.object({});
export const emptyBodySchema = Joi.object({});
export const rowVersionBodySchema = Joi.object({ rowVersion });

/** GET /exceptions: runtime problems, newest first. */
export const exceptionListQuerySchema = Joi.object({
  status: Joi.string().valid('OPEN', 'RESOLVED', 'DISMISSED').optional(),
  page,
  pageSize,
});
