// Test harness: an app with fake repositories, a fake Zamil resolver and a fixed clock.
import type { Express } from 'express';
import request from 'supertest';
import {
  CSRF_HEADER,
  CSRF_HEADER_VALUE,
  pageMeta,
  PERMISSIONS,
  type Paged,
} from '@attendance/shared';
import { createApp, type AppDeps } from './app';
import type { Identity, IdentityRepository } from './auth/identity';
import type { ZamilResolver } from './auth/zamil';
import { SessionService } from './auth/session';
import type { AppConfig } from './config';
import type { Binds, Db, ExecuteResult, Row, Tx } from './db/oracle';
import { AppError } from './lib/errors';
import { silentLogger } from './lib/logger';
import type { ReportRepository } from './modules/report';

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    env: 'test',
    logLevel: 'silent',
    api: { port: 0, host: '127.0.0.1' },
    session: { secret: 'x'.repeat(48), secure: false },
    adw: { user: 'u', password: 'p', connectString: 'c', poolMin: 0, poolMax: 1 },
    ebs: null,
    oracleClientLibDir: null,
    ebsSource: 'ebs',
    auth: {
      zamil: {
        apiBaseUrl: 'http://zamil.test/api/v1',
        sessionCookieName: 'zr_session',
        cookieSecure: false,
        cookieSameSite: 'lax',
        enforceHubAccess: true,
      },
    },
    ...overrides,
  };
}

export const fakeDb = (adwUp = true): Db => ({
  query: async () => {
    throw new Error('fake db: use repository fakes');
  },
  execute: async () => {
    throw new Error('fake db: use repository fakes');
  },
  transaction: async () => {
    throw new Error('fake db: use repository fakes');
  },
  ping: async (pool) => (pool === 'adw' ? adwUp : null),
  close: async () => {},
});

export interface RecordedStatement {
  kind: 'query' | 'execute';
  sql: string;
  binds: Binds;
  inTransaction: boolean;
}

/**
 * A Db that records every statement and answers from `respond` (rows for queries,
 * rowsAffected/outBinds for writes). Transactions record commit or rollback.
 */
export function scriptedDb(
  respond: (statement: RecordedStatement) => Row[] | Partial<ExecuteResult> | undefined = () =>
    undefined,
) {
  const statements: RecordedStatement[] = [];
  const outcomes: ('commit' | 'rollback')[] = [];
  const run = (kind: 'query' | 'execute', sql: string, binds: Binds, inTransaction: boolean) => {
    const statement = { kind, sql: sql.replace(/\s+/g, ' ').trim(), binds, inTransaction };
    statements.push(statement);
    return respond(statement);
  };
  const tx = (inTransaction: boolean): Tx => ({
    query: async <T extends Row = Row>(sql: string, binds: Binds = {}) =>
      ((run('query', sql, binds, inTransaction) as T[] | undefined) ?? []) as T[],
    execute: async (sql, binds = {}) => {
      const result = (run('execute', sql, binds, inTransaction) ?? {}) as Partial<ExecuteResult>;
      return { rowsAffected: result.rowsAffected ?? 1, outBinds: result.outBinds ?? {} };
    },
  });
  const db: Db = {
    query: (_pool, sql, binds) => tx(false).query(sql, binds),
    execute: (_pool, sql, binds) => tx(false).execute(sql, binds),
    transaction: async (_pool, work) => {
      try {
        const result = await work(tx(true));
        outcomes.push('commit');
        return result;
      } catch (error) {
        outcomes.push('rollback');
        throw error;
      }
    },
    ping: async () => true,
    close: async () => {},
  };
  return { db, statements, outcomes };
}

export const identity = (overrides: Partial<Identity> = {}): Identity => ({
  userId: 501,
  employeeNumber: '1001',
  fullName: 'Test Employee',
  email: 'test@example.com',
  jobTitle: 'Analyst',
  department: 'IT',
  userName: 'test.user',
  ...overrides,
});

export function fakeIdentities(...people: Identity[]): IdentityRepository {
  return {
    findByEmployeeNumber: async (emp) => people.find((p) => p.employeeNumber === emp) ?? null,
  };
}

/** A repository fake that records the queries it receives. */
export function fakeReport<F, T>(rows: T[]) {
  const calls: { list: unknown[]; export: unknown[] } = { list: [], export: [] };
  const repository: ReportRepository<F, T> = {
    list: async (query) => {
      calls.list.push(query);
      const start = (query.page - 1) * query.limit;
      return {
        items: rows.slice(start, start + query.limit),
        pagination: pageMeta(query.page, query.limit, rows.length),
      } satisfies Paged<T>;
    },
    exportRows: async (query) => {
      calls.export.push(query);
      return rows;
    },
  };
  return { repository, calls };
}

/**
 * The Zamil session is simulated by a `zr_session` cookie whose value is the employee number
 * (the real resolver validates a 43-character token against the main server). An optional
 * suffix sets the ATTENDANCE permissions from Security Administration:
 *   `1001`              every attendance permission (an administrator)
 *   `1001:hub`          ATTENDANCE.HUB:VIEW only (Manager View and nothing else)
 *   `1001:+KEY|KEY`     ATTENDANCE.HUB:VIEW plus the listed keys
 *   `1001:none`         signed in to Zamil without attendance access
 */
export const fakeZamil: ZamilResolver = async (req) => {
  const value: unknown = req.cookies?.zr_session;
  if (typeof value !== 'string' || !value)
    throw new AppError('FORBIDDEN', 'No Zamil session cookie');
  if (value === 'expired') throw new AppError('UNAUTHENTICATED', 'Sign in to Zamil first.');
  const sep = value.indexOf(':');
  const emp = sep < 0 ? value : value.slice(0, sep);
  const access = sep < 0 ? undefined : value.slice(sep + 1);
  return {
    personNumber: emp,
    absoluteExpiresAt: Math.floor(Date.now() / 1000) + 3600,
    permissions: fakePermissions(access),
  };
};

function fakePermissions(access: string | undefined): string[] {
  if (access === undefined) return Object.values(PERMISSIONS);
  if (access === 'none') return [];
  const extra = access.startsWith('+') ? access.slice(1).split('|').filter(Boolean) : [];
  return [PERMISSIONS.HUB_VIEW, ...extra];
}

export function testApp(deps: Partial<AppDeps> = {}): Express {
  const config = deps.config ?? testConfig();
  return createApp({
    config,
    logger: silentLogger(),
    db: fakeDb(),
    sessions: new SessionService(config.session.secret, false, () => new Date()),
    identities: fakeIdentities(identity()),
    resolveZamil: fakeZamil,
    revokeZamil: async () => {},
    ...deps,
  });
}

export const H = { [CSRF_HEADER]: CSRF_HEADER_VALUE };

/** Signs in through /auth/sso and returns the cookies to send on later requests. */
export async function signIn(app: Express, employeeNumber = '1001'): Promise<string[]> {
  const res = await request(app)
    .post('/api/v1/auth/sso')
    .set(H)
    .set('Cookie', `zr_session=${employeeNumber}`)
    .expect(200);
  const session = (res.headers['set-cookie'] as unknown as string[]).find((c) =>
    c.startsWith('at_session='),
  );
  if (!session) throw new Error('no session cookie');
  return [`zr_session=${employeeNumber}`, session.split(';')[0]!];
}
