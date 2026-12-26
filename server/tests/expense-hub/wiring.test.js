// ExpenseHub inside the real application: createApp with the real session, CSRF and RBAC services
// over in-memory repositories. Only the module's on/off switch and data mode differ from production.
import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/index.js';
import { CSRF_HEADER } from '../../src/middleware/csrf.js';
import { MemoryDataLayer } from '../../src/modules/expense-hub/data/memory/store.js';
import { seedDatabase } from '../../src/modules/expense-hub/data/seed/index.js';
import {
  registerExpenseHubRoutes,
  startExpenseHubJobs,
} from '../../src/modules/expense-hub/expenseHub.module.js';
import { CLAIM_FORM_CODE } from '../../src/modules/expense-hub/approvals/claimWorkflow.js';
import { createExpenseHubServices } from '../../src/modules/expense-hub/expenseHub.services.js';
import { PERMISSIONS } from '../../src/modules/expense-hub/shared/index.js';
import { createFormHandlerRegistry } from '../../src/modules/workflow-manager-v2/integration/formHandlers.js';
import { createAuthStore } from '../helpers/authFakes.js';
import { installRbac, signIn } from '../helpers/rbacFakes.js';
import { installWf2 } from '../helpers/wf2Fakes.js';
import { sampleReceipt } from './support/sample.js';
import { createSqliteOracle } from './support/sqlite-oracle.js';
import { testConfig, testLogger } from './support/test-utils.js';

const BASE = '/api/v1/expense-hub';
const receiptsDir = path.join(tmpdir(), `eh-wiring-${process.pid}`);
after(() => rm(receiptsDir, { recursive: true, force: true }));

const ENABLED = {
  EXPENSE_HUB_MODULE_ENABLED: 'true',
  EXPENSE_HUB_DATA_MODE: 'memory',
  EXPENSE_HUB_OCR_PROVIDER: 'none',
  EXPENSE_HUB_RECEIPTS_DIR: receiptsDir,
};

async function build(env = ENABLED, data = new MemoryDataLayer()) {
  const store = createAuthStore();
  const rbac = installRbac(store, { syncPrivilegeFlags: true });
  const module = rbac.addModule('EXPENSE_HUB');
  const grants = {};
  for (const key of Object.values(PERMISSIONS)) {
    const [resourceCode, action] = key.split('.')[1].split(':');
    const resource = (grants[resourceCode] ??= rbac.addResource(module, resourceCode));
    grants[key] = rbac.addPermission(resource, action);
  }
  /** A signed-in Zamil user with these EXPENSE_HUB permissions. */
  const person = async (employeeNumber, keys) => {
    store.addEmployee({ employeeNumber, username: `user.${employeeNumber}`, fullName: 'Someone' });
    const user = store.addUser(employeeNumber, { passwordHash: 'argon2-hash-placeholder' });
    const role = rbac.addRole(`ROLE_${employeeNumber}`);
    for (const key of keys) rbac.grant(role, grants[key]);
    rbac.assign(user, role);
    const session = await signIn(store, user);
    const call = (method, url) => request(app)[method](url).set('Cookie', session.cookie);
    return {
      user,
      get: (url) => call('get', BASE + url),
      post: (url) => call('post', BASE + url).set(CSRF_HEADER, session.csrf),
      call,
    };
  };

  await seedDatabase(data);
  const stopHooks = [];
  const formHandlers = createFormHandlerRegistry();
  const app = createApp(loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', ...env }), {
    checkReadiness: async () => ({ LOW: true, HIGH: true }),
    api: {
      db: store.db,
      authRepository: store.authRepository,
      sessionRepository: store.sessionRepository,
      auditRepository: store.auditRepository,
      authorizationRepository: store.authorizationRepository,
      rbacRepository: store.rbacRepository,
      usersRepository: store.usersRepository,
      wf2Repositories: installWf2(store).repositories,
      wf2FormHandlers: formHandlers,
      expenseHubData: data,
      stopHooks,
    },
  });
  after(() => Promise.all(stopHooks.map((stop) => stop())));
  return { app, store, person, data, stopHooks, formHandlers };
}

describe('ExpenseHub mounted in the main app', () => {
  it('answers 401 without a session, whatever the route or method', async () => {
    const { app } = await build();
    for (const [method, url] of [
      ['get', '/me'],
      ['get', '/reports'],
      ['get', '/receipts/1/file'],
      ['post', '/expenses'],
      ['post', '/setup/expense-types'],
      ['get', '/no-such-route'],
    ]) {
      const res = await request(app)
        [method](BASE + url)
        .expect(401);
      assert.equal(res.body.error.code, 'UNAUTHENTICATED', `${method} ${url}`);
    }
  });

  it('answers 403 without EXPENSE_HUB.HUB:VIEW, even with other hub permissions', async () => {
    const { person, store } = await build();
    const outsider = await person('1011', [PERMISSIONS.SETUP_MANAGE, PERMISSIONS.PAYABLES_MANAGE]);
    for (const url of ['/me', '/payables', '/setup/options']) {
      const res = await outsider.get(url).expect(403);
      assert.equal(res.body.error.code, 'FORBIDDEN');
    }
    assert.ok(
      store.state.audit.some((row) => row.eventCode === 'ACCESS_DENIED'),
      'the denial is audited',
    );
  });

  it('serves /me in the main envelope with the real permission rows', async () => {
    const { person } = await build();
    const admin = await person('1009', [PERMISSIONS.HUB_VIEW, PERMISSIONS.SETUP_VIEW]);
    const res = await admin.get('/me').expect(200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.user.personNumber, '1009');
    assert.deepEqual(
      [...res.body.data.permissions].sort(),
      [PERMISSIONS.HUB_VIEW, PERMISSIONS.SETUP_VIEW].sort(),
    );
    assert.equal(res.body.data.devTools, false);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    // The function permission decides per route: VIEW reads, MANAGE is needed to change.
    await admin.get('/setup/options').expect(200);
    await admin.post('/setup/expense-types').send({}).expect(403);
    await admin.get('/payables').expect(403);
    await admin.get('/dev/mail').expect(404);
  });

  it('requires the CSRF token of the session on every write', async () => {
    const { person } = await build();
    const ahmed = await person('1011', [PERMISSIONS.HUB_VIEW]);
    for (const [method, url] of [
      ['post', '/reports'],
      ['post', '/receipts'],
      ['patch', '/expenses/1'],
      ['delete', '/reports/1'],
    ]) {
      const missing = await ahmed.call(method, BASE + url).expect(403);
      assert.equal(missing.body.error.code, 'CSRF_REJECTED', `${method} ${url}`);
      await ahmed
        .call(method, BASE + url)
        .set(CSRF_HEADER, 'x'.repeat(43))
        .expect(403);
    }
    await ahmed.post('/reports').send({}).expect(400);
    await ahmed.post('/reports').set('Origin', 'https://evil.example').send({}).expect(403);
  });

  it('refuses a disabled account, a withdrawn permission and an unknown employee at once', async () => {
    const { person, store } = await build();
    const ahmed = await person('1011', [PERMISSIONS.HUB_VIEW]);
    await ahmed.get('/me').expect(200);
    store.state.rbac.userRoles.find((r) => r.userId === ahmed.user.userId).isActive = false;
    await ahmed.get('/me').expect(403);

    const sara = await person('1012', [PERMISSIONS.HUB_VIEW]);
    await sara.get('/me').expect(200);
    store.user(sara.user.userId).accountStatus = 'DISABLED';
    await sara.get('/me').expect(401);

    const stranger = await person('999999', [PERMISSIONS.HUB_VIEW]);
    const res = await stranger.get('/me').expect(403);
    assert.equal(res.body.error.details.reason, 'NO_PROFILE');
  });

  it('serves a receipt to its owner with safe headers and hides it from others', async () => {
    const { person } = await build();
    const ahmed = await person('1011', [PERMISSIONS.HUB_VIEW]);
    const sara = await person('1012', [PERMISSIONS.HUB_VIEW]);
    const { body } = await ahmed
      .post('/receipts')
      .attach('file', await sampleReceipt(), 'a"\r\nX-Injected: 1.png')
      .expect(201);
    const url = body.data.url.slice(BASE.length);
    const file = await ahmed.get(url).expect(200);
    assert.equal(file.headers['content-type'], 'image/png');
    assert.equal(file.headers['x-content-type-options'], 'nosniff');
    assert.match(file.headers['cache-control'], /no-store/);
    assert.equal(file.headers['x-injected'], undefined);
    await sara.get(url).expect(404);
  });

  it('connects claims to Workflow Manager V2 only when they are in the database', async () => {
    assert.equal((await build()).formHandlers.has(CLAIM_FORM_CODE), false, 'demo data in memory');

    const { person, data, formHandlers } = await build(ENABLED, createSqliteOracle().data);
    assert.equal(formHandlers.has(CLAIM_FORM_CODE), true);
    // The form is not registered in Workflow Manager V2 yet, so nothing can be submitted.
    const ahmed = await person('1011', [PERMISSIONS.HUB_VIEW]);
    const types = await data.read((r) => r.expenseTypes.list());
    const expense = await ahmed
      .post('/expenses')
      .send({
        typeId: types.find((type) => type.typeCode === 'AIRFARE').typeId,
        expenseDate: new Date().toISOString().slice(0, 10),
        merchant: 'Saudia',
        description: 'Flight to Jubail',
        attendees: null,
        justification: 'Customer visit',
        amount: '500',
        currency: 'SAR',
        quantity: null,
        tripId: null,
        quickPayId: null,
        costCenter: null,
        taxInvoice: false,
        receiptId: null,
      })
      .expect(201);
    const report = await ahmed
      .post('/reports')
      .send({ purpose: 'Plant visit', expenseIds: [expense.body.data.expenseId] })
      .expect(201);
    const { reportId, version } = report.body.data;
    const res = await ahmed.post(`/reports/${reportId}/submit`).send({ version }).expect(409);
    assert.equal(res.body.error.code, 'APPROVAL_NOT_LIVE');
  });

  it('does not exist while the switch is off, and takes no route of another module', async () => {
    const off = await build({});
    const ahmed = await off.person('1011', [PERMISSIONS.HUB_VIEW]);
    const res = await ahmed.get('/me').expect(404);
    assert.equal(res.body.error.code, 'RESOURCE_NOT_FOUND');
    assert.equal(off.stopHooks.length, 0);

    // Every router of the module is under /expense-hub: the hub's bare paths stay unknown.
    const on = await build();
    const same = await on.person('1011', [PERMISSIONS.HUB_VIEW]);
    for (const url of ['/me', '/expenses', '/reports', '/payables', '/setup/options']) {
      const [before, now] = await Promise.all([
        ahmed.call('get', `/api/v1${url}`),
        same.call('get', `/api/v1${url}`),
      ]);
      assert.equal(now.status, before.status, url);
    }
    await same.call('get', '/api/v1/auth/csrf').expect(200);
  });
});

describe('ExpenseHub in production', () => {
  const register = (overrides) => () =>
    registerExpenseHubRoutes(
      { use() {} },
      { env: 'production', expenseHub: testConfig({ devTools: false, ...overrides }) },
      { expenseHubData: new MemoryDataLayer() },
      {},
    );

  it('refuses demo data and dev tools, whatever the configuration object says', () => {
    assert.throws(register({ dataMode: 'memory' }), /not allowed in production/);
    assert.throws(register({ dataMode: 'oracle', devTools: true }), /not allowed in production/);
    assert.throws(register({ dataMode: 'oracle', devPersona: '1011' }), /not allowed/);
  });
});

describe('shutdown hooks', () => {
  const services = () =>
    createExpenseHubServices({
      config: testConfig(),
      data: new MemoryDataLayer(),
      logger: testLogger,
    });

  it('stops the scheduled jobs and the mail dispatcher', async (t) => {
    t.mock.timers.enable({
      apis: ['setTimeout', 'setInterval', 'Date'],
      now: Date.UTC(2026, 9, 18),
    });
    const s = services();
    let runs = 0;
    s.jobs.run = async () => void (runs += 1);
    s.notifications.dispatchPending = async () => void (runs += 1);
    const stop = startExpenseHubJobs(s, testLogger);
    t.mock.timers.tick(24 * 60 * 60 * 1000);
    assert.ok(runs > 6, 'jobs and dispatcher ran');
    await stop();
    const before = runs;
    t.mock.timers.tick(48 * 60 * 60 * 1000);
    assert.equal(runs, before);
  });

  it('ends the receipt threads', async () => {
    const hooks = [];
    const s = registerExpenseHubRoutes(
      { use() {} },
      { env: 'test', expenseHub: testConfig({ ocr: { provider: 'tesseract' } }) },
      { expenseHubData: new MemoryDataLayer(), stopHooks: hooks, expenseHubLogger: testLogger },
      {
        authenticate: () => {},
        authorize: () => () => {},
        authorizationService: {},
        auditService: {},
      },
    );
    await s.receipts.readReceipt(await sampleReceipt({ zatca: null }), 'image/png');
    const analyzer = s.receipts.analyzer.worker;
    const ocr = (await s.receipts.deps.ocr.worker).worker;
    assert.ok(analyzer.threadId > 0 && ocr.threadId > 0);
    await Promise.all(hooks.map((stop) => stop()));
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(analyzer.threadId, -1);
    assert.equal(ocr.threadId, -1);
  });
});
