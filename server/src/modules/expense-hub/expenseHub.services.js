// Builds every ExpenseHub service once over a data layer. Used by the module and by tests (which
// inject a mock Fusion client, a clock, a no-op sleep and a capturing mail transport).
import path from 'node:path';
import { createClaimWorkflow } from './approvals/claimWorkflow.js';
import { WaitingService } from './approvals/waiting.service.js';
import { AuditService } from './audit/audit.service.js';
import { DashboardService } from './dashboards/dashboards.service.js';
import { ExpenseService } from './expenses/expenses.service.js';
import { LiveFusionClient } from './integrations/fusion/client.js';
import { FusionGateway } from './integrations/fusion/gateway.js';
import { MockFusionClient } from './integrations/fusion/mock/client.js';
import { JobRunner } from './jobs/runner.js';
import { systemClock } from './lib/dates.js';
import { NotificationDispatcher } from './notifications/dispatcher.js';
import { createTeamsNotifier, createTransport } from './notifications/transports.js';
import { PayablesService, QuickPayService } from './payables/payables.service.js';
import { ReceiptFiles } from './receipts/files.js';
import { createOcr } from './receipts/ocr.js';
import { ReceiptService } from './receipts/receipts.service.js';
import { ReportService } from './reports/reports.service.js';
import { SetupService } from './setup/setup.service.js';

/**
 * @param {object} deps
 * @param {object} deps.config
 * @param {object} deps.data
 * @param {object} deps.logger
 * @param {object} [deps.delivery]
 * @param {object|null} [deps.workflowRuntime] Workflow Manager V2; null = claims cannot be submitted
 * @param {(keys: string[], options: { connection: object|null }) => Promise<object[]>}
 *   [deps.permissionHolders] who holds a permission, from Security Administration
 * @param {object|null} [deps.managers] approvals/managerCheck.js; null = managers are not checked
 */
export function createExpenseHubServices(deps) {
  const { config, data, logger } = deps;
  const clock = deps.clock ?? systemClock;
  const { appBaseUrl } = config;

  const fusionClient =
    deps.fusionClient ??
    (config.fusion.mode === 'live'
      ? new LiveFusionClient(config.fusion)
      : new MockFusionClient({
          stateFile: config.fusion.mockStateFile
            ? path.resolve(config.fusion.mockStateFile)
            : undefined,
        }));
  const fusion = new FusionGateway({
    client: fusionClient,
    data,
    config,
    retryDelaysMs: config.fusion.retryDelaysMs,
    sleep: deps.sleep,
  });
  const files = new ReceiptFiles(path.resolve(config.receipts.dir));
  const workflow = createClaimWorkflow(deps.workflowRuntime);
  const jobs = new JobRunner({
    data,
    fusion,
    clock,
    logger,
    files,
    appBaseUrl,
    permissionHolders: deps.permissionHolders ?? (async () => []),
    importsOff: config.dataMode === 'oracle' && config.fusion.mode !== 'live',
  });
  const receipts = new ReceiptService({
    data,
    files,
    ocr: deps.ocr ?? createOcr(config.ocr.provider),
    clock,
    logger,
  });
  const payablesDeps = { data, fusion, clock, files, appBaseUrl };
  return {
    clock,
    fusionClient,
    fusion,
    jobs,
    receipts,
    workflow,
    managers: deps.managers ?? null,
    setup: new SetupService({ data }),
    expenses: new ExpenseService({ data, clock, files }),
    reports: new ReportService({ data, clock, workflow }),
    waiting: new WaitingService({ data, workflow }),
    audit: new AuditService({ data, clock, appBaseUrl, workflow }),
    payables: new PayablesService({ ...payablesDeps, jobs }),
    quickPays: new QuickPayService(payablesDeps),
    dashboards: new DashboardService({ data, clock }),
    notifications: new NotificationDispatcher({
      data,
      logger,
      transport: deps.transport ?? createTransport(config, logger, deps.delivery),
      teams: deps.teams ?? createTeamsNotifier(config),
    }),
  };
}
