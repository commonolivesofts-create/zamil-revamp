// Test helpers: a valid test config, an app on an empty store, and an app on the dev seed.
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { createApp, type AppDeps } from './app';
import { loadConfig, type AppConfig } from './config';
import { MemoryDataLayer } from './data/memory/store';
import { seedDatabase } from './data/seed';
import { MockFusionClient } from './integrations/fusion/mock/client';
import type { Clock } from './lib/dates';
import { createLogger } from './lib/logger';
import { buildServices } from './services';

export const TEST_SECRET = 'test-secret-0123456789-0123456789-abcdef';
export const H = { 'X-Requested-With': 'ExpenseHub' };

export function testConfig(overrides: NodeJS.ProcessEnv = {}): AppConfig {
  return loadConfig({
    NODE_ENV: 'test',
    SESSION_SECRET: TEST_SECRET,
    FUSION_RETRY_DELAYS_MS: '0,0,0',
    // Never write test receipts into storage/; OCR only where a test asks for it.
    RECEIPTS_DIR: path.join(tmpdir(), `eh-test-receipts-${process.pid}`),
    OCR_PROVIDER: 'none',
    FUSION_MOCK_STATE: '',
    ...overrides,
  });
}

export function testApp(deps: Partial<Omit<AppDeps, 'config' | 'logger'>> = {}) {
  const config = testConfig();
  return createApp({
    config,
    logger: createLogger(config),
    data: new MemoryDataLayer(),
    ...deps,
  });
}

/** A controllable clock for session and lockout tests. */
export function testClock(start = '2026-10-18T06:00:00.000Z') {
  let now = new Date(start);
  const clock: Clock = () => new Date(now);
  return {
    clock,
    advance(ms: number) {
      now = new Date(now.getTime() + ms);
    },
  };
}

/** App on the 16-user dev seed (dev quick login for everyone), with a controllable mock Fusion. */
export async function seededApp(
  options: {
    env?: NodeJS.ProcessEnv;
    clock?: Clock;
    /** A hub-kit client with a fake main server (Zamil SSO tests). */
    zamil?: Parameters<typeof buildServices>[0]['zamil'];
  } = {},
) {
  const config = testConfig(options.env);
  const logger = createLogger(config);
  const data = new MemoryDataLayer();
  await seedDatabase(data);
  const fusion = new MockFusionClient();
  const services = buildServices({
    config,
    data,
    logger,
    clock: options.clock,
    fusionClient: fusion,
    sleep: async () => {},
    zamil: options.zamil,
  });
  const app = createApp({ config, logger, data, services });
  return { app, data, config, services, fusion };
}

/**
 * Signs in through the dev quick login (a demo persona's roles stand in for its Security
 * Administration grants); returns an agent that keeps the session cookie.
 */
export async function signedIn(app: ReturnType<typeof createApp>, personNumber: string) {
  const agent = request.agent(app);
  await agent.post('/api/v1/auth/dev-login').set(H).send({ personNumber }).expect(200);
  return agent;
}
