// ExpenseHub inside the main API: /api/v1/expense-hub/*. Every route needs the Zamil session,
// EXPENSE_HUB.HUB:VIEW (deny by default) and an Expense Hub profile; writes also need the CSRF
// token. Function permissions, their business units and row access are checked per route and in the
// services. Claims are decided on Workflow Manager V2's own endpoints (/api/v1/workflow-v2).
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
  );
  // Read beside the profile, not after it: /me is the first call of every page.
  router.get('/me', (_req, _res, next) => {
    void s.managers?.load();
    next();
  });
  router.use(
    createExpenseHubActor({
      data,
      authorizationService,
      devPersona: data.mode === 'memory' ? config.devPersona : null,
    }),
  );

  router.get('/me', async (req, res) => {
    const { employee } = req.expenseHub;
    const lines = await s.managers?.check([employee]);
    const managers = lines?.get(employee.personNumber);
    sendSuccess(res, toMe(req.expenseHub, { devTools: config.devTools, managers }));
  });
  router.use(refRoutes({ data }));
  router.use(receiptRoutes({ config, data, receipts: s.receipts, workflow: s.workflow }));
  router.use(expenseRoutes({ data, expenses: s.expenses }));
  router.use(reportRoutes({ data, reports: s.reports }));
  router.use(approvalRoutes({ waiting: s.waiting }));
  router.use(auditRoutes({ audit: s.audit, reports: s.reports }));
  router.use(setupRoutes({ data, setup: s.setup, managers: s.managers }));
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
  return router;
}
