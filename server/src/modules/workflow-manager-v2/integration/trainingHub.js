import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Router } from 'express';
import { POOLS } from '../../../database/oracle.js';
import { listEffectivePermissions } from '../../access-control/authorization.repository.js';
import { createRequireCsrfToken } from '../../../middleware/csrf.js';
import { validate } from '../../../middleware/validate.js';
import { AppError } from '../../../shared/errors/AppError.js';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { formHandlerRegistry } from './formHandlers.js';
import { emptyQuerySchema, trainingRequestBodySchema } from './trainingHub.validation.js';

export const TRAINING_REQUEST_FORM = 'TRAINING_REQUEST';

// Load from the Training Hub workspace so its runtime and domain dependencies stay together.
// The main application can start independently of the hub. Only hub calls need its workspace.
let adapter;
function loadAdapter() {
  const root = new URL('../../../../../traininghub/', import.meta.url);
  const requireHub = createRequire(new URL('package.json', root));
  adapter ??= import(pathToFileURL(requireHub.resolve('tsx/esm/api')).href)
    .then(({ tsImport }) =>
      tsImport(new URL('apps/api/src/domain/workflow-v2.ts', root).href, import.meta.url),
    )
    .catch((error) => {
      adapter = undefined;
      throw error;
    });
  return adapter;
}

const keyOf = (id) => ({ ID: id });

function trainingRequestId(recordKey) {
  const id = Number(recordKey.ID);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid Training Hub request key.');
  return id;
}

async function employeeNumberOf(connection, userId) {
  const { rows } = await connection.execute(
    `SELECT employee_number FROM xx_zrv_users
       WHERE user_id = :userId AND account_status = 'ACTIVE'`,
    { userId },
  );
  if (rows.length !== 1 || !rows[0][0]) {
    throw new AppError(403, 'FORBIDDEN', 'An active Zamil employee account is required.');
  }
  return String(rows[0][0]);
}

/**
 * The user's TRAINING_HUB function permissions (Security Administration), as the hub's keys. The
 * hub uses them where its own pages would (e.g. REQUESTS:VIEW sees every request).
 */
export async function hubPermissionsOf(connection, userId, list = listEffectivePermissions) {
  return (await list(connection, userId))
    .filter((p) => p.moduleCode === 'TRAINING_HUB')
    .map((p) => `TRAINING_HUB.${p.resourceCode}:${p.actionCode}`);
}

export function registerTrainingRequestWorkflow({
  registry = formHandlerRegistry,
  load = loadAdapter,
  permissionsOf = hubPermissionsOf,
} = {}) {
  if (registry.has(TRAINING_REQUEST_FORM)) return;
  registry.register({
    formCode: TRAINING_REQUEST_FORM,
    async canView(connection, { userId, recordKey }) {
      const hub = await load();
      const employeeNumber = await employeeNumberOf(connection, userId);
      return hub.canViewV2TrainingRequest(
        connection,
        employeeNumber,
        trainingRequestId(recordKey),
        await permissionsOf(connection, userId),
      );
    },
    async applyStatus(connection, { recordKey, status, actorUserId }) {
      const hub = await load();
      const employeeNumber = await employeeNumberOf(connection, actorUserId);
      await hub.applyV2TrainingOutcome(
        connection,
        employeeNumber,
        trainingRequestId(recordKey),
        status,
        await permissionsOf(connection, actorUserId),
      );
    },
  });
}

export function createTrainingRequestWorkflowRouter({
  db,
  runtime,
  authenticate,
  auditService,
  load = loadAdapter,
  permissionsOf = hubPermissionsOf,
}) {
  const router = Router();
  const requireCsrfToken = createRequireCsrfToken({ auditService });

  router.post(
    '/',
    authenticate,
    requireCsrfToken,
    validate({ query: emptyQuerySchema, body: trainingRequestBodySchema }),
    async (req, res) => {
      const actor = req.auth;
      let submitted;
      const requestId = await db.withTransaction(POOLS.LOW, async (connection) => {
        if (!(await runtime.isLive(connection, TRAINING_REQUEST_FORM))) {
          throw new AppError(
            409,
            'APPROVAL_NOT_LIVE',
            'Training Request approval is not live in V2.',
          );
        }
        const hub = await load();
        const employeeNumber = await employeeNumberOf(connection, actor.userId);
        try {
          return await hub.submitV2TrainingRequest(
            connection,
            employeeNumber,
            req.body,
            async (id) => {
              submitted = await runtime.submit(connection, {
                formCode: TRAINING_REQUEST_FORM,
                recordKey: keyOf(id),
                actorUserId: actor.userId,
              });
            },
            await permissionsOf(connection, actor.userId),
          );
        } catch (error) {
          if ([400, 403, 404, 409].includes(error.httpStatus)) {
            throw new AppError(error.httpStatus, error.code, error.message, error.details);
          }
          throw error;
        }
      });
      await runtime.sendQueued(submitted);
      sendSuccess(res, { requestId }, 201);
    },
  );
  return router;
}
