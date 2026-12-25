// Implements: API §8 — Payables and Quick Pays (FINANCE_AP).
import { PERMISSIONS, QUICK_PAY_QUEUE_STATUSES } from '../shared/index.js';
import { excludeSchema, sendRequestSchema } from '../validation/schemas.js';
import { Router } from 'express';
import Joi from 'joi';
import { createRateLimiter } from '../../../middleware/rateLimit.js';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { oneOf, schema, urlId } from '../validation/request.js';
import { authOf, requirePermission } from '../auth/rbac.js';
import { jobRunDto } from '../admin/admin.routes.js';

const idParam = schema(Joi.object({ id: urlId() }));
const qpQuery = schema(Joi.object({ status: oneOf(QUICK_PAY_QUEUE_STATUSES) }));

export function payablesRoutes({ config, payables, quickPays, refreshRateLimit }) {
  const router = Router();
  const refreshLimit = createRateLimiter(refreshRateLimit ?? { max: 10, windowMs: 60_000 });
  const managePayables = requirePermission(PERMISSIONS.PAYABLES_MANAGE);
  const manageQuickPays = requirePermission(PERMISSIONS.QUICK_PAYS_MANAGE);

  router.get('/payables', managePayables, async (req, res) => {
    const body = {
      items: await payables.list(authOf(req)),
      fusionPodUrl: config.fusion.podUrl,
      fusionMode: config.fusion.mode,
    };
    sendSuccess(res, body);
  });

  router.post('/payables/send', managePayables, async (req, res) => {
    const { ids } = sendRequestSchema.parse(req.body);
    sendSuccess(res, { items: await payables.send(authOf(req), ids) });
  });

  router.post('/payables/:id/retry', managePayables, async (req, res) => {
    const { id } = idParam.parse(req.params);
    sendSuccess(res, { items: await payables.send(authOf(req), [id]) });
  });

  router.post('/payables/refresh-status', managePayables, refreshLimit, async (_req, res) => {
    sendSuccess(res, jobRunDto(await payables.refreshStatus()));
  });

  router.get('/quick-pays', manageQuickPays, async (req, res) => {
    const { status } = qpQuery.parse(req.query);
    sendSuccess(res, {
      items: await quickPays.list(authOf(req), status),
      fusionPodUrl: config.fusion.podUrl,
    });
  });

  router.post('/quick-pays/invoice', manageQuickPays, async (req, res) => {
    const { ids } = sendRequestSchema.parse(req.body);
    sendSuccess(res, { items: await quickPays.invoice(authOf(req), ids) });
  });

  router.post('/quick-pays/:id/exclude', manageQuickPays, async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { reason } = excludeSchema.parse(req.body);
    await quickPays.exclude(authOf(req), id, reason);
    res.status(204).end();
  });

  return router;
}
