import { Router } from 'express';
import Joi from 'joi';
import { validate } from '../../../middleware/validate.js';
import { POOLS, withConnection as defaultWithConnection } from '../../../database/oracle.js';
import { AppError } from '../../../shared/errors/AppError.js';
import { sendPaginated, sendSuccess } from '../../../shared/responses/apiResponse.js';
import * as defaultRepository from './overtimeRegister.repository.js';

// Basic salary and overtime pay are payroll data: one VIEW-only resource (CI3 intent: HR & IT).
export const OVERTIME_REGISTER_RESOURCE = 'PRODUCTION_PLANNING.OVERTIME_REGISTER';

const SOURCE_MISSING = new Set([942, 4043]); // ORA-00942 table/view, ORA-04043 object missing

export function sourceUnavailable(error) {
  return (
    SOURCE_MISSING.has(error?.errorNum) || /\bORA-(00942|04043)\b/.test(String(error?.message))
  );
}

const unavailable = (error) =>
  new AppError(
    503,
    'REPORT_SOURCE_UNAVAILABLE',
    'The overtime register source view is not available in this environment.',
    undefined,
    { cause: error },
  );

const payrollSchema = Joi.string()
  .trim()
  .max(80)
  .pattern(/^[\p{L}\p{N} ._&()/-]+$/u);
const employeeNumberSchema = Joi.string()
  .trim()
  .max(30)
  .pattern(/^[A-Za-z0-9-]+$/);

const reportQuery = Joi.object({
  payroll: payrollSchema,
  employeeNumber: employeeNumberSchema,
  year: Joi.number().integer().min(1990).max(2100).required(),
  page: Joi.number().integer().min(1).max(100000).default(1),
  limit: Joi.number().integer().min(1).max(500).default(25),
});
const employeeQuery = Joi.object({
  q: Joi.string().trim().allow('').max(100),
});

export function overtimeRegisterRoutes({
  authenticate,
  authorize,
  db = {},
  repository = defaultRepository,
}) {
  const router = Router();
  router.use(authenticate, authorize(OVERTIME_REGISTER_RESOURCE, 'VIEW'), (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  const withConnection = db.withConnection ?? defaultWithConnection;
  const readSource = async (read) => {
    try {
      return await withConnection(POOLS.LOW, read);
    } catch (error) {
      throw sourceUnavailable(error) ? unavailable(error) : error;
    }
  };

  router.get('/filters', validate({ query: Joi.object({}) }), async (_req, res) =>
    sendSuccess(res, await readSource((connection) => repository.filters(connection))),
  );
  router.get('/employees', validate({ query: employeeQuery }), async (req, res) =>
    sendSuccess(
      res,
      await withConnection(POOLS.LOW, (connection) => repository.employees(connection, req.query)),
    ),
  );
  router.get('/', validate({ query: reportQuery }), async (req, res) => {
    const result = await readSource((connection) => repository.report(connection, req.query));
    return sendPaginated(res, { rows: result.rows, totals: result.totals }, result);
  });
  return router;
}
