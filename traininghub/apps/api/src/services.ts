import type { Logger } from 'pino';
import { createZamilClient, type ZamilClient, type ZamilClientOptions } from '@zamil/hub-kit/zamil';
import type { AppConfig } from './config';
import { createStore } from './db';
import type { Store } from './db/store';
import type { Ctx } from './domain/ctx';
import {
  LiveEmployeeSource,
  MockEmployeeSource,
  SqlEmployeeSource,
  type EmployeeSource,
} from './integrations/fusion/employees';
import { OracleStore } from './db/oracle';
import { systemClock, type Clock } from './lib/dates';
import { SessionService } from './auth/session';
import { DEMO_PEOPLE } from './seed/seed';
import { AppError } from './lib/errors';

export interface Services {
  config: AppConfig;
  store: Store;
  clock: Clock;
  log: Logger;
  sessions: SessionService;
  employees: EmployeeSource;
  /** Zamil SSO + Security Administration permissions (packages/hub-kit). */
  zamil: ZamilClient;
  ctx(actor?: number | null): Ctx;
}

/** The TrainingHub client of the shared hub sign-in code. */
export function trainingHubZamil(
  config: AppConfig,
  seams: Pick<ZamilClientOptions, 'fetch'> = {},
): ZamilClient {
  return createZamilClient({
    ...seams,
    module: 'TRAINING_HUB',
    hubName: 'TrainingHub',
    config: config.auth.zamil,
    enforceHubAccess: config.auth.zamil.enforceHubAccess,
    // TrainingHub has no UNAVAILABLE error code and offers its own login page as a fallback.
    unavailableCode: 'INTERNAL',
    messages: {
      signInRequired: 'Sign in to Zamil first, or use your TrainingHub account.',
      unavailable: 'Zamil sign-in could not be checked. Try again or sign in here.',
    },
    toError: (code, message, details) =>
      new AppError(code === 'UNAVAILABLE' ? 'INTERNAL' : code, message, details),
  });
}

export function createServices(
  config: AppConfig,
  log: Logger,
  overrides: Partial<Pick<Services, 'store' | 'clock' | 'employees' | 'zamil'>> = {},
): Services {
  const clock = overrides.clock ?? systemClock;
  const store = overrides.store ?? createStore(config);
  const svc: Services = {
    config,
    store,
    clock,
    log,
    sessions: new SessionService(config.session.secret, config.isProduction, clock),
    employees:
      overrides.employees ??
      (config.fusion.mode === 'live'
        ? new LiveEmployeeSource(config.fusion)
        : config.fusion.mode === 'sql' && store instanceof OracleStore
          ? new SqlEmployeeSource(store, config.fusion.employeeSql!)
          : new MockEmployeeSource(DEMO_PEOPLE)),
    zamil: overrides.zamil ?? trainingHubZamil(config),
    ctx: (actor = null) => ({ store, config, clock, log, actor }),
  };
  return svc;
}
