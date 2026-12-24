// ExpenseHub inside the main API: /api/v1/expense-hub/*. Every route needs the Zamil session,
// EXPENSE_HUB.HUB:VIEW (deny by default) and an Expense Hub profile; writes also need the CSRF
// token. Function permissions, approval steps and row access are checked per route and in the
// services, exactly as the standalone hub does.
import { Router } from 'express';

import { createRequireCsrfToken } from '../../middleware/csrf.js';
import { sendSuccess } from '../../shared/responses/apiResponse.js';
import { adminRoutes } from './admin/admin.routes.js';
import { approvalRoutes } from './approvals/approvals.routes.js';
import { auditRoutes } from './audit/audit.routes.js';
import { toMe } from './auth/context.js';
import { dashboardRoutes } from './dashboards/dashboards.routes.js';
import { devRoutes } from './dev/dev.routes.js';
import { createExpenseHubActor } from './expenseHub.actor.js';
import { toClientError } from './expenseHub.errors.js';
import { expenseRoutes } from './expenses/expenses.routes.js';
import { payablesRoutes } from './payables/payables.routes.js';
import { receiptRoutes } from './receipts/receipts.routes.js';
import { refRoutes } from './ref/ref.routes.js';
import { reportRoutes } from './reports/reports.routes.js';
import { setupRoutes } from './setup/setup.routes.js';

export function createExpenseHubRouter({
  config,
  data,
  services: s,
  authenticate,
  authorize,
  authorizationService,
  auditService,
}) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  // Safe methods pass the CSRF check; every other method needs the session's token.
  router.use(
    authenticate,
    createRequireCsrfToken({ auditService }),
    authorize('EXPENSE_HUB.HUB', 'VIEW'),
    createExpenseHubActor({
      data,
      authorizationService,
      clock: s.clock,
      devPersona: data.mode === 'memory' ? config.devPersona : null,
    }),
  );

  router.get('/me', (req, res) =>
    sendSuccess(res, toMe(req.expenseHub, { devTools: config.devTools })),
  );
  router.use(refRoutes({ data }));
  router.use(receiptRoutes({ config, data, receipts: s.receipts }));
  router.use(expenseRoutes({ data, expenses: s.expenses }));
  router.use(reportRoutes({ data, reports: s.reports }));
  router.use(approvalRoutes({ data, approvals: s.approvals, reports: s.reports }));
  router.use(auditRoutes({ data, audit: s.audit, reports: s.reports }));
  router.use(setupRoutes({ data, setup: s.setup, clock: s.clock }));
  router.use(
    adminRoutes({
      config,
      data,
      jobs: s.jobs,
      clock: s.clock,
      scheduleEnabled: config.jobsEnabled,
    }),
  );
  router.use(payablesRoutes({ config, payables: s.payables, quickPays: s.quickPays }));
  router.use(dashboardRoutes({ dashboards: s.dashboards }));
  if (config.devTools) {
    router.use(devRoutes({ data, config, fusionClient: s.fusionClient, jobs: s.jobs }));
  }
  router.use((error, _req, _res, next) => next(toClientError(error)));
  return router;
}
