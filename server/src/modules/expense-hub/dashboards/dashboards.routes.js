// Implements: API §11 dashboards.
import { BUSINESS_UNITS, PERMISSIONS } from '../shared/index.js';
import { Router } from 'express';
import Joi from 'joi';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { oneOf, schema } from '../validation/request.js';
import { authOf, requireApprover, requireAuth, requirePermission } from '../auth/rbac.js';

const financeQuery = schema(Joi.object({ bu: oneOf(BUSINESS_UNITS) }));

export function dashboardRoutes({ dashboards }) {
  const router = Router();

  router.get('/dashboards/employee', requireAuth, async (req, res) => {
    sendSuccess(res, await dashboards.employee(authOf(req).personId));
  });

  router.get('/dashboards/approver', requireApprover, async (req, res) => {
    sendSuccess(res, await dashboards.approver(authOf(req).personId));
  });

  router.get(
    '/dashboards/finance',
    requirePermission(PERMISSIONS.FINANCE_DASHBOARD_VIEW),
    async (req, res) => {
      const { bu } = financeQuery.parse(req.query);
      sendSuccess(res, await dashboards.finance(authOf(req), bu));
    },
  );

  return router;
}
