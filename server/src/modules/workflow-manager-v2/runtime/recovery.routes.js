import Joi from 'joi';
import { sendPaginated, sendSuccess } from '../../../shared/responses/apiResponse.js';
import {
  emptyBodySchema,
  id,
  optionalMultiline,
  page,
  pageSize,
  rowVersion,
} from '../wf2.validation.js';

/*
 * Recovery routes (E5), RECOVERY:MANAGE: workflow e-mails (list, retry, cancel, send waiting),
 * reminders and escalations on demand, and closing runtime problems.
 */
export const outboxQuerySchema = Joi.object({
  status: Joi.string().valid('PENDING', 'SENDING', 'SENT', 'FAILED', 'CANCELLED').optional(),
  page,
  pageSize,
});
export const outboxIdParams = Joi.object({ outboxId: id.required() });
export const exceptionIdParams = Joi.object({ exceptionId: id.required() });
export const closeExceptionBodySchema = Joi.object({
  status: Joi.string().valid('RESOLVED', 'DISMISSED').required(),
  note: optionalMultiline(1000),
  rowVersion,
});

export function registerRecoveryRoutes(router, { read, write, P, service }) {
  const MANAGE = [P.RECOVERY, 'MANAGE'];
  const ok = (work, status) => async (req, res) => sendSuccess(res, await work(req), status);
  router.get('/outbox', ...read(MANAGE, { query: outboxQuerySchema }), async (req, res) => {
    const { total, items } = await service.listOutbox(req.query);
    sendPaginated(res, items, { page: req.query.page, limit: req.query.pageSize, total });
  });
  router.get(
    '/outbox/summary',
    ...read(MANAGE),
    ok(() => service.outboxSummary()),
  );
  router.post(
    '/outbox/send-pending',
    ...write(MANAGE, { body: emptyBodySchema }),
    ok(() => service.sendPending()),
  );
  router.post(
    '/outbox/:outboxId/retry',
    ...write(MANAGE, { params: outboxIdParams, body: emptyBodySchema }),
    ok((req) => service.retryEmail(req.params.outboxId)),
  );
  router.post(
    '/outbox/:outboxId/cancel',
    ...write(MANAGE, { params: outboxIdParams, body: Joi.object({ rowVersion }) }),
    ok((req) => service.cancelEmail(req.params.outboxId, req.body)),
  );
  router.post(
    '/recovery/run-sla',
    ...write(MANAGE, { body: emptyBodySchema }),
    ok(() => service.runSla()),
  );
  router.post(
    '/exceptions/:exceptionId/close',
    ...write(MANAGE, { params: exceptionIdParams, body: closeExceptionBodySchema }),
    ok((req) => service.closeException(req.auth, req.params.exceptionId, req.body)),
  );
}
