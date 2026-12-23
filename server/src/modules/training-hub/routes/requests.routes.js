// Requests & approvals, delegations (the hub's routes.ts, same paths and response shapes inside
// the `data` envelope). Function permissions are checked in the domain, exactly as the hub did.
import { createRateLimiter } from '../../../middleware/rateLimit.js';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { can } from '../domain/context.js';
import * as requests from '../domain/requests.js';
import * as workflow from '../domain/workflow.js';
import { PERMISSIONS } from '../trainingHub.constants.js';
import { idParams } from '../trainingHub.validation.js';
import {
  bulkApproveSchema,
  decisionSchema,
  delegationSchema,
  delegationsQuerySchema,
  requestCreateSchema,
  requestsQuerySchema,
  withdrawSchema,
} from '../validation/requests.validation.js';

/**
 * Registers this slice's routes on the TrainingHub router.
 * @param {{ router, read, write, handle }} slice
 */
export function registerRequestRoutes({ router, read, write, handle, bulkRateLimit }) {
  // Each bulk call decides up to 100 requests (one transaction each): a few a minute is plenty.
  const bulkLimit = createRateLimiter(bulkRateLimit ?? { max: 10, windowMs: 60_000 });
  // Always refused (409): new submissions go through POST /workflow-v2/hubs/TRAINING_REQUEST.
  router.post(
    '/requests',
    ...write({ body: requestCreateSchema }),
    handle(async (req, res) => {
      sendSuccess(res, await requests.submitRequest(req.trainingHub, req.body), 201);
    }),
  );
  router.get(
    '/requests/approval-mode',
    ...read(),
    handle(async (req, res) => {
      sendSuccess(res, await requests.approvalMode(req.trainingHub));
    }),
  );
  router.get(
    '/requests',
    ...read({ query: requestsQuerySchema }),
    handle(async (req, res) => {
      sendSuccess(res, await requests.listRequests(req.trainingHub, req.query.scope));
    }),
  );
  router.post(
    '/requests/bulk-approve',
    ...write({ body: bulkApproveSchema }),
    bulkLimit,
    handle(async (req, res) => {
      sendSuccess(res, await requests.bulkApprove(req.trainingHub, req.body.ids));
    }),
  );
  router.get(
    '/requests/:id',
    ...read({ params: idParams }),
    handle(async (req, res) => {
      sendSuccess(res, await requests.getRequest(req.trainingHub, req.params.id));
    }),
  );
  router.post(
    '/requests/:id/withdraw',
    ...write({ params: idParams, body: withdrawSchema }),
    handle(async (req, res) => {
      sendSuccess(res, await requests.withdraw(req.trainingHub, req.params.id, req.body.comment));
    }),
  );
  router.post(
    '/requests/:id/decision',
    ...write({ params: idParams, body: decisionSchema }),
    handle(async (req, res) => {
      sendSuccess(res, await requests.decide(req.trainingHub, req.params.id, req.body));
    }),
  );
  router.get(
    '/approvals',
    ...read(),
    handle(async (req, res) => {
      sendSuccess(res, await requests.inbox(req.trainingHub));
    }),
  );

  // ?all=1 lists everyone's delegations only for DELEGATIONS:MANAGE (silently mine otherwise, as the hub).
  router.get(
    '/delegations',
    ...read({ query: delegationsQuerySchema }),
    handle(async (req, res) => {
      const ctx = req.trainingHub;
      const all = req.query.all === '1' && can(ctx, PERMISSIONS.DELEGATIONS_MANAGE);
      sendSuccess(res, await workflow.listDelegations(ctx, all));
    }),
  );
  router.post(
    '/delegations',
    ...write({ body: delegationSchema }),
    handle(async (req, res) => {
      await workflow.createDelegation(req.trainingHub, req.body);
      sendSuccess(res, await workflow.listDelegations(req.trainingHub, false), 201);
    }),
  );
  router.delete(
    '/delegations/:id',
    ...write({ params: idParams }),
    handle(async (req, res) => {
      await workflow.cancelDelegation(req.trainingHub, req.params.id);
      sendSuccess(res, { ok: true });
    }),
  );
}
