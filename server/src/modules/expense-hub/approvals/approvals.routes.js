// The claims waiting for the signed-in person's decision (own tasks only). Deciding is Workflow
// Manager V2's: POST /workflow-v2/tasks/:taskId/decision.
import { Router } from 'express';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { authOf, requireAuth } from '../auth/rbac.js';

export function approvalRoutes({ waiting }) {
  const router = Router();

  router.get('/approvals/waiting', requireAuth, async (req, res) => {
    sendSuccess(res, await waiting.waiting(authOf(req)));
  });

  return router;
}
