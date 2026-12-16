import Joi from 'joi';
import { Router } from 'express';
import { POOLS } from '../../../../database/oracle.js';
import { createRequireCsrfToken } from '../../../../middleware/csrf.js';
import { validate } from '../../../../middleware/validate.js';
import { AppError } from '../../../../shared/errors/AppError.js';
import { sendSuccess } from '../../../../shared/responses/apiResponse.js';
import { formHandlerRegistry } from '../formHandlers.js';
import { employeeNumberOf, hubPermissionsOf } from './hubContext.js';
import { createTrainingRequestAdapter } from './trainingRequest.adapter.js';

/*
 * Hub forms on Workflow Manager V2 (hub unification plan, Phase 4). A hub form — a record a hub
 * (TrainingHub, ExpenseHub, Attendance) creates but V2 approves — is one adapter:
 *
 *   {
 *     formCode, moduleCode,             // V2 form code; the hub's RBAC module
 *     bodySchema,                       // Joi schema of the hub's submit payload
 *     keyOf(id), recordIdOf(recordKey), // hub record id <-> V2 record key
 *     submit(connection, { employeeNumber, body, startApproval, permissions }) -> id,
 *     canView(connection, { employeeNumber, recordId, permissions }) -> boolean,
 *     applyStatus(connection, { employeeNumber, recordId, status, permissions }),
 *   }
 *
 * The hub's code runs on V2's own connection, so the hub row and the approval record commit or
 * roll back together. `permissions` are the caller's keys in the hub module, from Security
 * Administration. One route serves every adapter: POST /workflow-v2/hubs/:formCode.
 */
export function createHubAdapters({ loadTrainingHub } = {}) {
  return [createTrainingRequestAdapter(loadTrainingHub ? { load: loadTrainingHub } : {})];
}

/** Registers a V2 form handler for each hub adapter (once, at start-up). */
export function registerHubWorkflows({
  registry = formHandlerRegistry,
  adapters = createHubAdapters(),
  permissionsOf = hubPermissionsOf,
} = {}) {
  for (const adapter of adapters) {
    if (registry.has(adapter.formCode)) continue;
    const context = async (connection, userId, recordKey) => ({
      employeeNumber: await employeeNumberOf(connection, userId),
      recordId: adapter.recordIdOf(recordKey),
      permissions: await permissionsOf(connection, userId, adapter.moduleCode),
    });
    registry.register({
      formCode: adapter.formCode,
      async canView(connection, { userId, recordKey }) {
        return adapter.canView(connection, await context(connection, userId, recordKey));
      },
      async applyStatus(connection, { recordKey, status, actorUserId }) {
        await adapter.applyStatus(connection, {
          ...(await context(connection, actorUserId, recordKey)),
          status,
        });
      },
    });
  }
}

const paramsSchema = Joi.object({
  formCode: Joi.string()
    .pattern(/^[A-Z][A-Z0-9_]*$/)
    .max(60)
    .required(),
});
const emptyQuerySchema = Joi.object({});

/** Hub errors carry an HTTP status; client errors pass through, anything else stays a 500. */
function asClientError(error) {
  if ([400, 403, 404, 409].includes(error?.httpStatus)) {
    return new AppError(error.httpStatus, error.code, error.message, error.details);
  }
  return error;
}

/**
 * POST /workflow-v2/hubs/:formCode — creates the hub record and submits it to V2 in one
 * transaction. Fails closed (409 APPROVAL_NOT_LIVE) while the form is not live in V2.
 */
export function createHubWorkflowRouter({
  db,
  runtime,
  authenticate,
  auditService,
  adapters = createHubAdapters(),
  permissionsOf = hubPermissionsOf,
}) {
  const router = Router();
  const requireCsrfToken = createRequireCsrfToken({ auditService });
  const byCode = new Map(adapters.map((adapter) => [adapter.formCode, adapter]));

  router.post(
    '/:formCode',
    authenticate,
    requireCsrfToken,
    validate({ params: paramsSchema, query: emptyQuerySchema }),
    (req, res, next) => {
      const adapter = byCode.get(req.params.formCode);
      if (!adapter) {
        next(new AppError(404, 'NOT_FOUND', 'This form is not a hub form.'));
        return;
      }
      res.locals.hubAdapter = adapter;
      validate({ body: adapter.bodySchema })(req, res, next);
    },
    async (req, res) => {
      const adapter = res.locals.hubAdapter;
      const actorUserId = req.auth.userId;
      let submitted;
      const recordId = await db.withTransaction(POOLS.LOW, async (connection) => {
        if (!(await runtime.isLive(connection, adapter.formCode))) {
          throw new AppError(409, 'APPROVAL_NOT_LIVE', 'This approval is not live in V2.');
        }
        try {
          return await adapter.submit(connection, {
            employeeNumber: await employeeNumberOf(connection, actorUserId),
            body: req.body,
            permissions: await permissionsOf(connection, actorUserId, adapter.moduleCode),
            startApproval: async (id) => {
              submitted = await runtime.submit(connection, {
                formCode: adapter.formCode,
                recordKey: adapter.keyOf(id),
                actorUserId,
              });
            },
          });
        } catch (error) {
          throw asClientError(error);
        }
      });
      await runtime.sendQueued(submitted);
      sendSuccess(res, { recordId }, 201);
    },
  );
  return router;
}
