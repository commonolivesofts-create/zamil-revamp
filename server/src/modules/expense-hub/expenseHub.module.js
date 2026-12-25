import { logger as mainLogger } from '../../shared/logger/index.js';
import { createDataLayer } from './data/index.js';
import { createExpenseHubRouter } from './expenseHub.routes.js';
import { createExpenseHubServices } from './expenseHub.services.js';
import { JOBS } from './jobs/registry.js';
import { Scheduler } from './jobs/scheduler.js';

const DISPATCH_INTERVAL_MS = 60_000;

/** Nightly Fusion syncs, invoice polling and the mail outbox. Returns the stop function. */
export function startExpenseHubJobs(services, logger) {
  const scheduler = new Scheduler(services.jobs, JOBS, services.clock, logger).start();
  const dispatcher = services.notifications.start(DISPATCH_INTERVAL_MS);
  return async () => {
    scheduler.stop();
    dispatcher.stop();
  };
}

/**
 * Mounts ExpenseHub at /api/v1/expense-hub when EXPENSE_HUB_MODULE_ENABLED is true. Off by default:
 * until cutover the standalone hub (expensehub/) keeps serving users. Claims live in the EH_*
 * tables on the main LOW pool; EXPENSE_HUB_DATA_MODE=memory (never in production) runs the module
 * on demo data before those tables exist. Jobs start only with EXPENSE_HUB_JOBS_ENABLED=true, on
 * one server instance.
 */
export function registerExpenseHubRoutes(router, appConfig, deps, shared) {
  const config = appConfig.expenseHub;
  if (!config?.enabled) return null;
  const { db = {}, authenticate, authorize, authorizationService, auditService, delivery } = shared;
  assertProductionSafe(config, appConfig.env);
  const logger = deps.expenseHubLogger ?? mainLogger;
  const data = deps.expenseHubData ?? createDataLayer(config, db, logger);
  const services = createExpenseHubServices({ config, data, logger, delivery });

  if (config.jobsEnabled) deps.stopHooks?.push(startExpenseHubJobs(services, logger));
  // The OCR worker is a child thread: stop it, or shutdown waits for it.
  deps.stopHooks?.push(() => services.receipts.close());
  deps.stopHooks?.push(() => data.close?.());

  router.use(
    '/expense-hub',
    createExpenseHubRouter({
      config,
      data,
      services,
      authenticate,
      authorize,
      authorizationService,
      auditService,
    }),
  );
  return services;
}

/** The configuration refuses this too; a second check, as demo data and dev screens go unnoticed. */
function assertProductionSafe(config, env) {
  if (env !== 'production') return;
  if (config.devTools || config.devPersona || config.dataMode === 'memory') {
    throw new Error('ExpenseHub demo data and dev tools are not allowed in production');
  }
}
