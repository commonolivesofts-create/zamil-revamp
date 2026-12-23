import oracledb from 'oracledb';

import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../database/oracle.js';
import { logger } from '../../shared/logger/index.js';
import { createTrainingHubStore } from './data/trainingHub.store.js';
import { sendReminders } from './domain/requests.js';
import { createEmployeeSource } from './integrations/fusion/employees.js';
import { configureTrainingHubIntegration } from './integrations/fusion/index.js';
import { warmDirectory } from './domain/context.js';
import { startTrainingHubJobs } from './trainingHub.jobs.js';
import { createTrainingHubRouter } from './trainingHub.routes.js';

/**
 * Mounts TrainingHub at /api/v1/training-hub when TRAINING_HUB_MODULE_ENABLED is true. Off by
 * default: until cutover the standalone hub (traininghub/) keeps serving users. Background jobs
 * start only when TRAINING_HUB_JOBS_ENABLED is also true; their stop function is pushed to
 * `deps.stopHooks` (server.js runs them on shutdown).
 */
export function registerTrainingHubRoutes(router, appConfig, deps, shared) {
  if (!appConfig.trainingHub?.enabled && !deps.trainingHubStore) return;
  const { db = {}, authenticate, authorize, authorizationService, auditService } = shared;
  const withConnection = db.withConnection ?? defaultWithConnection;
  const store =
    deps.trainingHubStore ??
    createTrainingHubStore({
      withConnection,
      withTransaction: db.withTransaction ?? defaultWithTransaction,
      schema: appConfig.trainingHub?.dbSchema ?? null,
      poolName: POOLS.LOW,
      // Reports and the CSV export scan whole tables: the analytical pool, as other reports do.
      reportPoolName: POOLS.HIGH,
    });

  const fusion = appConfig.trainingHub?.fusion;
  if (fusion) {
    // sql mode reads HCM through the main Oracle pool: no new pool.
    const source =
      deps.trainingHubEmployeeSource ??
      createEmployeeSource(fusion, {
        withConnection,
        poolName: POOLS.LOW,
        outFormat: oracledb.OUT_FORMAT_OBJECT,
      });
    configureTrainingHubIntegration(store, { fusion, source });
    if (appConfig.trainingHub.enabled && appConfig.trainingHub.jobsEnabled) {
      const stop = startTrainingHubJobs({
        store,
        config: appConfig.trainingHub,
        source,
        sendReminders: deps.trainingHubSendReminders ?? sendReminders,
        log: logger,
      });
      deps.stopHooks?.push(stop);
    }
  }

  // Load the directory now, so the first Training Hub page after a restart does not wait for it.
  if (appConfig.trainingHub?.enabled && deps.warmTrainingHub !== false) {
    void warmDirectory({ store, log: logger });
  }

  router.use(
    '/training-hub',
    createTrainingHubRouter({
      store,
      authenticate,
      authorize,
      authorizationService,
      auditService,
    }),
  );
}
