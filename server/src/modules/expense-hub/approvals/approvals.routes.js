// Implements: API §6 approvals (approvers only; each decision re-checks the step assignee).
import { approveSchema, reasonSchema } from '../validation/schemas.js';
import { Router } from 'express';
import Joi from 'joi';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { schema, urlId } from '../validation/request.js';
import { authOf, requireApprover } from '../auth/rbac.js';
import { reportDetail } from '../reports/dto.js';

const stepParam = schema(Joi.object({ stepId: urlId() }));

export function approvalRoutes({ data, approvals, reports }) {
  const router = Router();

  router.get('/approvals/inbox', requireApprover, async (req, res) => {
    sendSuccess(res, { items: await approvals.inbox(authOf(req).personId) });
  });

  /** The report as the approver now sees it (they stay a past step actor, so may view it). */
  const decided = (req, reportId) => {
    const auth = authOf(req);
    return data.read(async (r) =>
      reportDetail(r, await reports.getVisible(r, auth, reportId), auth),
    );
  };

  router.post('/approvals/:stepId/approve', requireApprover, async (req, res) => {
    const { stepId } = stepParam.parse(req.params);
    const { comment } = approveSchema.parse(req.body ?? {});
    const { report } = await approvals.approve(authOf(req), stepId, comment ?? null);
    sendSuccess(res, await decided(req, report.reportId));
  });

  router.post('/approvals/:stepId/reject', requireApprover, async (req, res) => {
    const { stepId } = stepParam.parse(req.params);
    const { comment } = reasonSchema.parse(req.body);
    const report = await approvals.reject(authOf(req), stepId, comment);
    sendSuccess(res, await decided(req, report.reportId));
  });

  router.post('/approvals/:stepId/request-info', requireApprover, async (req, res) => {
    const { stepId } = stepParam.parse(req.params);
    const { comment } = reasonSchema.parse(req.body);
    const report = await approvals.requestInfo(authOf(req), stepId, comment);
    sendSuccess(res, await decided(req, report.reportId));
  });

  return router;
}
