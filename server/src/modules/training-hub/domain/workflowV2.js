// Workflow Manager V2 entry points for TRAINING_REQUEST (ported from the hub's
// domain/workflow-v2.ts). V2 calls these on its own open connection, so the TH_REQUESTS row and
// the V2 approval record commit or roll back together: every store call here runs on that
// connection inside one store transaction, never with autocommit.
import { createTrainingHubStore, trainingHubTablePrefix } from '../data/trainingHub.store.js';
import { PERMISSIONS } from '../trainingHub.constants.js';
import { forbidden, invalid, notFound, validation } from '../trainingHub.errors.js';
import { requestCreateSchema } from '../validation/requests.validation.js';
import { audit, can, directory, nameOf, notify, nowIso, systemClock, today } from './context.js';
import { canViewRequest, createTrainingRequest, finalizeApprovedRequest } from './requests.js';

const LOCKABLE = Object.freeze({ sessions: 'SESSIONS', requests: 'REQUESTS' });

/**
 * A TrainingHub store bound to an existing (V2) connection. `run(work)` opens a store
 * transaction on that connection (the caller owns commit / rollback), so no statement
 * autocommits; `lock(table, id)` takes the hub's row lock (SELECT … FOR UPDATE WAIT 5).
 */
export function bindTrainingHubStoreToConnection(connection, { schema = null } = {}) {
  const prefix = trainingHubTablePrefix(schema);
  const store = createTrainingHubStore({
    schema,
    withTransaction: (_pool, work) => work(connection),
    withConnection: () => {
      throw new Error('TrainingHub V2 store used outside its transaction');
    },
  });
  return {
    store,
    run: (work) => store.tx(work),
    async lock(table, id) {
      const name = Object.hasOwn(LOCKABLE, table) ? LOCKABLE[table] : null;
      if (!name) throw new Error(`Cannot lock TrainingHub table ${table}`);
      await connection.execute(`SELECT id FROM ${prefix}${name} WHERE id = :id FOR UPDATE WAIT 5`, {
        id,
      });
    },
  };
}

/**
 * @param {object} [deps]
 * @param {string|null} [deps.schema] owner of the TH_* tables
 * @param {Function} [deps.bind] (connection) -> { store, run, lock } (tests inject a fake)
 * @param {Function} [deps.clock]
 * @param {object} [deps.log]
 */
export function createTrainingHubWorkflowV2({
  schema = null,
  bind = (connection) => bindTrainingHubStoreToConnection(connection, { schema }),
  clock = systemClock,
  log,
} = {}) {
  // `permissions` are the caller's TRAINING_HUB keys, computed by Workflow Manager V2 from
  // Security Administration (the same keys req.trainingHub carries).
  async function withActor(connection, employeeNumber, permissions, work) {
    const bound = bind(connection);
    return bound.run(async () => {
      const person = await bound.store.one('employees', {
        personNumber: String(employeeNumber ?? ''),
        activeFlag: true,
      });
      if (!person) {
        throw forbidden('This Zamil account is not linked to an active Training Hub employee.');
      }
      const ctx = {
        store: bound.store,
        clock,
        log,
        actor: person.personId,
        permissions: Object.freeze([...(permissions ?? [])]),
      };
      return work(bound, ctx);
    });
  }

  async function submitV2TrainingRequest(
    connection,
    employeeNumber,
    body,
    startApproval,
    permissions = [],
  ) {
    const { error, value: input } = requestCreateSchema.validate(body ?? {}, {
      abortEarly: false,
      convert: true,
    });
    if (error) {
      throw validation(
        'Check the training request fields.',
        Object.fromEntries(error.details.map((d) => [d.path.join('.'), d.message])),
      );
    }
    return withActor(connection, employeeNumber, permissions, async (bound, ctx) => {
      await bound.lock('sessions', input.sessionId);
      return createTrainingRequest(ctx, input, async (id, dir) => {
        const managerId = dir.people.get(input.personId)?.managerId;
        if (!managerId || managerId === input.personId || !dir.people.get(managerId)?.active) {
          throw invalid(
            'Correct the trainee’s direct manager in the employee directory before submitting.',
          );
        }
        await startApproval(id);
      });
    });
  }

  async function canViewV2TrainingRequest(connection, employeeNumber, requestId, permissions = []) {
    return withActor(connection, employeeNumber, permissions, async (bound, ctx) => {
      const request = await bound.store.one('requests', { id: requestId });
      return request ? canViewRequest(ctx, request) : false;
    });
  }

  async function applyV2TrainingOutcome(
    connection,
    employeeNumber,
    requestId,
    status,
    permissions = [],
  ) {
    return withActor(connection, employeeNumber, permissions, async (bound, ctx) => {
      const { store } = bound;
      await bound.lock('requests', requestId);
      const request = await store.one('requests', { id: requestId });
      if (!request) throw notFound('Request');
      const hasLocalStep = request.currentStepNo !== null && request.currentStepNo !== undefined;
      if (request.statusCode !== 'PENDING' || hasLocalStep) {
        throw invalid('The request is unavailable for Workflow Manager V2.');
      }
      if (status === 'IN_PROCESS') return;
      if ((status === 'APPROVED' || status === 'REJECTED') && request.personId === ctx.actor) {
        throw forbidden('The trainee cannot approve or reject this request.');
      }
      if (status === 'APPROVED') {
        await bound.lock('sessions', request.sessionId);
        const session = await store.one('sessions', { id: request.sessionId });
        if (!session || session.statusCode !== 'SCHEDULED' || session.attendanceLockedAt) {
          throw invalid('This session can no longer accept approvals.');
        }
        return finalizeApprovedRequest(ctx, request, session, { traineeTold: true });
      }
      if (status !== 'REJECTED' && status !== 'CANCELLED' && status !== 'WITHDRAWN') {
        throw invalid('Training requests do not support this decision.');
      }
      if (status === 'CANCELLED' || status === 'WITHDRAWN') {
        const session = await store.one('sessions', { id: request.sessionId });
        if (!session || session.startDate <= today(ctx)) {
          throw invalid('The training session has started.');
        }
        if (
          ![request.personId, request.createdBy].includes(ctx.actor) &&
          !can(ctx, PERMISSIONS.REQUESTS_MANAGE)
        ) {
          throw forbidden('You cannot withdraw this training request.');
        }
      }
      const at = nowIso(ctx);
      const rejected = status === 'REJECTED';
      await store.update(
        'requests',
        { id: requestId },
        {
          statusCode: rejected ? 'REJECTED' : 'WITHDRAWN',
          currentStepNo: null,
          ...(rejected ? { decidedAt: at } : {}),
          updatedAt: at,
        },
      );
      const message = rejected ? 'Training request rejected' : 'Training request withdrawn';
      await audit(ctx, message, 'REQUEST', request.requestNo ?? String(requestId));
      // Workflow Manager V2 tells the trainee (its requester) itself; whoever raised the request
      // for them hears it only from here.
      if (request.createdBy !== request.personId && request.createdBy !== ctx.actor) {
        const who = nameOf(await directory(ctx), request.personId);
        await notify(
          ctx,
          request.createdBy,
          who ? `${message}: ${who}` : message,
          `/requests/${requestId}`,
        );
      }
    });
  }

  return Object.freeze({
    submitV2TrainingRequest,
    canViewV2TrainingRequest,
    applyV2TrainingOutcome,
  });
}
