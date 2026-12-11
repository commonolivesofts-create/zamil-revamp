import Joi from 'joi';
import { sendPaginated, sendSuccess } from '../../../shared/responses/apiResponse.js';
import { id, optionalMultiline, page, pageSize, rowVersion, search } from '../wf2.validation.js';

/*
 * Monitoring and export (E6) — MONITOR:VIEW / MONITOR:EXPORT — and cancelling a request
 * (WORKLIST:VIEW; the requester or submitter, or an administrator, is checked by the service).
 */
const filters = {
  status: Joi.string()
    .valid('IN_PROCESS', 'RETURNED', 'APPROVED', 'REJECTED', 'CANCELLED', 'WITHDRAWN', 'SUPERSEDED')
    .optional(),
  formId: id.optional(),
  overdue: Joi.boolean().default(false),
  search,
  from: Joi.date().iso().optional(),
  to: Joi.date().iso().optional(),
};
export const monitorQuerySchema = Joi.object({ ...filters, page, pageSize });
export const exportQuerySchema = Joi.object(filters);
export const cancelBodySchema = Joi.object({ comment: optionalMultiline(4000), rowVersion });

export function registerMonitorRoutes(router, { read, write, P, monitor, approvals }) {
  const VIEW = [P.MONITOR, 'VIEW'];
  router.get(
    '/monitor/requests',
    ...read(VIEW, { query: monitorQuerySchema }),
    async (req, res) => {
      const { total, items } = await monitor.list(req.query);
      sendPaginated(res, items, { page: req.query.page, limit: req.query.pageSize, total });
    },
  );
  router.get('/monitor/summary', ...read(VIEW), async (_req, res) => {
    sendSuccess(res, await monitor.summary());
  });
  router.get(
    '/monitor/export',
    ...read([VIEW, [P.MONITOR, 'EXPORT']], { query: exportQuerySchema }),
    async (req, res) => {
      sendSuccess(res, await monitor.exportCsv(req.auth, req.query));
    },
  );
  router.post(
    '/requests/:instanceId/cancel',
    ...write([P.WORKLIST, 'VIEW'], {
      params: Joi.object({ instanceId: id.required() }),
      body: cancelBodySchema,
    }),
    async (req, res) => {
      sendSuccess(res, await approvals.cancelRequest(req.auth, req.params.instanceId, req.body));
    },
  );
}
