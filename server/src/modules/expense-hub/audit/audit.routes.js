// Implements: API §7 audit. Guarded for approvers; every action re-checks that the caller holds
// the open audit step (normally an Accountant; their supervisor for their own claim, D-34).
import { approveSchema, lineAdjustSchema, reasonSchema } from '../validation/schemas.js';
import { Router } from 'express';
import Joi from 'joi';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { schema, urlId } from '../validation/request.js';
import { authOf, requireApprover } from '../auth/rbac.js';
import { reportDetail } from '../reports/dto.js';

const reportParam = schema(Joi.object({ reportId: urlId() }));
const receiptParams = schema(Joi.object({ reportId: urlId(), receiptId: urlId() }));
const lineParams = schema(Joi.object({ reportId: urlId(), expenseId: urlId() }));

export function auditRoutes({ data, audit, reports }) {
  const router = Router();

  const detail = (req, reportId) => {
    const auth = authOf(req);
    return data.read(async (r) =>
      reportDetail(r, await reports.getVisible(r, auth, reportId), auth),
    );
  };

  router.get('/audit/queue', requireApprover, async (req, res) => {
    sendSuccess(res, { items: await audit.queue(authOf(req).personId) });
  });

  router.post('/audit/:reportId/receipts/:receiptId/verify', requireApprover, async (req, res) => {
    const { reportId, receiptId } = receiptParams.parse(req.params);
    await audit.verifyReceipt(authOf(req), reportId, receiptId);
    sendSuccess(res, await detail(req, reportId));
  });

  router.post('/audit/:reportId/lines/:expenseId/adjust', requireApprover, async (req, res) => {
    const { reportId, expenseId } = lineParams.parse(req.params);
    await audit.adjust(authOf(req), reportId, expenseId, lineAdjustSchema.parse(req.body));
    sendSuccess(res, await detail(req, reportId));
  });

  router.post('/audit/:reportId/release', requireApprover, async (req, res) => {
    const { reportId } = reportParam.parse(req.params);
    const { comment } = approveSchema.parse(req.body ?? {});
    await audit.release(authOf(req), reportId, comment ?? null);
    sendSuccess(res, await detail(req, reportId));
  });

  router.post('/audit/:reportId/reject', requireApprover, async (req, res) => {
    const { reportId } = reportParam.parse(req.params);
    const { comment } = reasonSchema.parse(req.body);
    await audit.reject(authOf(req), reportId, comment);
    sendSuccess(res, await detail(req, reportId));
  });

  return router;
}
