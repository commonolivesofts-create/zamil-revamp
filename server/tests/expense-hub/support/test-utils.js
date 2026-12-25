// Test helpers: the real ExpenseHub router over the in-memory store and the demo seed. The Zamil
// session is replaced by a header naming the demo person; that person's hub roles stand in for
// their Security Administration grants.
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import request from 'supertest';
import { CSRF_HEADER } from '../../../src/middleware/csrf.js';
import { errorHandler, notFoundHandler } from '../../../src/middleware/errorHandler.js';
import { MemoryDataLayer } from '../../../src/modules/expense-hub/data/memory/store.js';
import { DEMO_USERS } from '../../../src/modules/expense-hub/data/seed/demo-users.js';
import { seedDatabase } from '../../../src/modules/expense-hub/data/seed/index.js';
import { createExpenseHubRouter } from '../../../src/modules/expense-hub/expenseHub.routes.js';
import { createExpenseHubServices } from '../../../src/modules/expense-hub/expenseHub.services.js';
import { MockFusionClient } from '../../../src/modules/expense-hub/integrations/fusion/mock/client.js';
import { permissionsOfRoles } from '../../../src/modules/expense-hub/shared/index.js';

import { createSqliteOracle } from './sqlite-oracle.js';
import { AppError } from '../../../src/shared/errors/AppError.js';

/** The standalone hub's CSRF header; harmless here, kept so its specs run unchanged. */
export const H = { 'X-Requested-With': 'ExpenseHub' };
const PERSON_HEADER = 'x-test-person';
const CSRF = 'test-csrf-token';

const quiet = () => {};
export const testLogger = {
  info: quiet,
  warn: quiet,
  error: quiet,
  debug: quiet,
  child: () => testLogger,
};

export function testConfig(overrides = {}) {
  return {
    enabled: true,
    dataMode: 'memory',
    devPersona: null,
    devTools: true,
    jobsEnabled: false,
    appBaseUrl: 'http://localhost:7386',
    fusion: {
      mode: 'mock',
      baseUrl: null,
      restVersion: '11.13.18.05',
      bipPathPrefix: '/Custom/ExpenseHub',
      retryDelaysMs: [0, 0, 0],
      podUrl: 'https://iaeskf-test.fa.ocs.oraclecloud.com',
      mockStateFile: null,
    },
    receipts: {
      dir: path.join(tmpdir(), `eh-test-receipts-${process.pid}`),
      maxUploadBytes: 10 * 1024 * 1024,
    },
    ocr: { provider: 'none' },
    notify: { transport: 'outbox', teamsWebhookUrl: null },
    ...overrides,
  };
}

/** Demo person → permission rows as the main authorization service returns them. */
function grantsOf(personNumber) {
  const roles = DEMO_USERS.find((d) => d.personNumber === personNumber)?.roles ?? [];
  return permissionsOfRoles(roles).map((key) => {
    const [resource, actionCode] = key.split(':');
    const [moduleCode, resourceCode] = resource.split('.');
    return { moduleCode, resourceCode, actionCode };
  });
}

export function testApp({
  config = testConfig(),
  data = new MemoryDataLayer(),
  services,
  grants,
} = {}) {
  const s =
    services ??
    createExpenseHubServices({
      config,
      data,
      logger: testLogger,
      fusionClient: new MockFusionClient(),
    });
  const app = express();
  app.use(helmet());
  app.use(express.json());
  // Specs read the payload directly, as the standalone hub sent it (no { success, data } envelope).
  app.use((req, res, next) => {
    req.log = testLogger;
    const json = res.json.bind(res);
    res.json = (body) => json(body?.success === true ? body.data : body);
    next();
  });
  const router = createExpenseHubRouter({
    config,
    data,
    services: s,
    authenticate(req, _res, next) {
      const employeeNumber = req.get(PERSON_HEADER);
      if (!employeeNumber) return next(new AppError(401, 'UNAUTHENTICATED', 'Please sign in.'));
      req.auth = { userId: employeeNumber, employeeNumber, csrfToken: CSRF };
      return next();
    },
    authorize: () => (_req, _res, next) => next(),
    authorizationService: {
      effectivePermissions: async (userId) => (grants ?? grantsOf)(userId),
    },
    auditService: { recordIndependently: async () => {} },
  });
  app.use(['/api/v1/expense-hub', '/api/v1'], router);
  app.use(notFoundHandler, errorHandler);
  return app;
}

/** A controllable clock. */
export function testClock(start = '2026-10-18T06:00:00.000Z') {
  let now = new Date(start);
  return {
    clock: () => new Date(now),
    advance(ms) {
      now = new Date(now.getTime() + ms);
    },
  };
}

/** EXPENSE_HUB_TEST_STORE=oracle runs the seeded specs on the Oracle repositories (SQLite). */
export const newStore = () =>
  process.env.EXPENSE_HUB_TEST_STORE === 'oracle'
    ? createSqliteOracle().data
    : new MemoryDataLayer();

/** App on the 16-person demo seed, with a controllable mock Fusion. */
export async function seededApp(options = {}) {
  const config = testConfig(options.config);
  if (options.receipts) config.receipts = { ...config.receipts, ...options.receipts };
  const data = options.data ?? newStore();
  await seedDatabase(data);
  const fusion = new MockFusionClient();
  const services = createExpenseHubServices({
    config,
    data,
    logger: testLogger,
    clock: options.clock,
    fusionClient: fusion,
    sleep: async () => {},
  });
  return {
    app: testApp({ config, data, services, grants: options.grants }),
    data,
    config,
    services,
    fusion,
  };
}

/** An agent signed in as a demo person. */
export async function signedIn(app, personNumber) {
  const agent = request.agent(app);
  agent.set(PERSON_HEADER, personNumber).set(CSRF_HEADER, CSRF);
  return agent;
}
