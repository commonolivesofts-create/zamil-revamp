// Implements: API §7 audit (AUDIT:MANAGE). Every change re-checks that the caller holds the open
// approval task of the claim. Releasing and rejecting are the decision of that task, taken in
// Workflow Manager V2.
import { Router } from 'express';
import Joi from 'joi';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { authOf, requirePermission } from '../auth/rbac.js';
import { PERMISSIONS } from '../shared/index.js';
import { schema, urlId } from '../validation/request.js';
import { lineAdjustSchema } from '../validation/schemas.js';

const receiptParams = schema(Joi.object({ reportId: urlId(), receiptId: urlId() }));
const lineParams = schema(Joi.object({ reportId: urlId(), expenseId: urlId() }));

export function auditRoutes({ audit, reports }) {
  const router = Router();
  const auditor = requirePermission(PERMISSIONS.AUDIT_MANAGE);

  router.get('/audit/queue', auditor, async (req, res) => {
    sendSuccess(res, { items: await audit.queue(authOf(req)) });
  });

  router.post('/audit/:reportId/receipts/:receiptId/verify', auditor, async (req, res) => {
    const auth = authOf(req);
    const { reportId, receiptId } = receiptParams.parse(req.params);
    await audit.verifyReceipt(auth, reportId, receiptId);
    sendSuccess(res, await reports.detail(auth, reportId));
  });

  router.post('/audit/:reportId/lines/:expenseId/adjust', auditor, async (req, res) => {
    const auth = authOf(req);
    const { reportId, expenseId } = lineParams.parse(req.params);
    await audit.adjust(auth, reportId, expenseId, lineAdjustSchema.parse(req.body));
    sendSuccess(res, await reports.detail(auth, reportId));
  });

  return router;
}
