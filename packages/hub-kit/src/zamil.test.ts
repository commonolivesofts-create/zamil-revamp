import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hasPermission, hubAccessPermission, NO_HUB_ACCESS, permissionKey } from './permissions.ts';
import { createZamilClient, type ZamilClientOptions, type ZamilErrorCode } from './zamil.ts';

const TOKEN = 'a'.repeat(43);
const OTHER = 'b'.repeat(43);

class HubError extends Error {
  code: ZamilErrorCode;
  details: Record<string, unknown> | undefined;
  constructor(code: ZamilErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

interface Call {
  url: string;
  init: RequestInit;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const future = () => new Date(Date.now() + 3_600_000).toISOString();

function hubContext(permissions: unknown, employeeNumber: unknown = '1234') {
  return json(200, {
    success: true,
    data: { user: { employeeNumber }, session: { expiresAt: future() }, permissions },
  });
}

function setup(
  respond: (call: Call) => Response | Promise<Response>,
  overrides: Partial<ZamilClientOptions> = {},
) {
  const calls: Call[] = [];
  const client = createZamilClient({
    module: 'ATTENDANCE',
    hubName: 'the attendance system',
    config: {
      apiBaseUrl: 'http://zamil.test/api/v1',
      sessionCookieName: '__Host-zr_session',
      cookieSecure: false,
      cookieSameSite: 'lax',
    },
    toError: (code, message, details) => new HubError(code, message, details),
    fetch: (async (url: string, init: RequestInit) => {
      const call = { url: String(url), init };
      calls.push(call);
      return respond(call);
    }) as typeof fetch,
    ...overrides,
  });
  return { client, calls };
}

const req = (cookies: Record<string, unknown>) => ({
  cookies,
  get: (name: string) => (name === 'User-Agent' ? 'test-agent' : undefined),
});

describe('permissions', () => {
  it('builds MODULE.RESOURCE:ACTION keys and rejects malformed ones', () => {
    assert.equal(permissionKey('ATTENDANCE', 'PROCESSING', 'RUN'), 'ATTENDANCE.PROCESSING:RUN');
    assert.equal(hubAccessPermission('TRAINING_HUB'), 'TRAINING_HUB.HUB:VIEW');
    assert.throws(() => permissionKey('ATTENDANCE', 'bad.code', 'RUN'));
  });

  it('denies by default', () => {
    assert.equal(hasPermission(undefined, 'ATTENDANCE.HUB:VIEW'), false);
    assert.equal(hasPermission([], 'ATTENDANCE.HUB:VIEW'), false);
    assert.equal(hasPermission(['ATTENDANCE.HUB:VIEW'], 'ATTENDANCE.HUB:VIEW'), true);
  });
});

describe('createZamilClient.resolve', () => {
  it('asks the main server for this hub only, forwarding only the session cookie', async () => {
    const { client, calls } = setup(() => hubContext(['ATTENDANCE.HUB:VIEW']));
    const context = await client.resolve(req({ '__Host-zr_session': TOKEN, other: 'x' }));
    assert.equal(context.personNumber, '1234');
    assert.deepEqual(context.permissions, ['ATTENDANCE.HUB:VIEW']);
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0]!.url,
      'http://zamil.test/api/v1/access-control/me/hub-context?module=ATTENDANCE',
    );
    const headers = calls[0]!.init.headers as Record<string, string>;
    assert.equal(headers.Cookie, `__Host-zr_session=${TOKEN}`);
    assert.equal(calls[0]!.init.redirect, 'error');
  });

  it('keeps only well-formed permissions of its own module', async () => {
    const { client } = setup(() =>
      hubContext([
        'ATTENDANCE.HUB:VIEW',
        'TRAINING_HUB.HUB:VIEW',
        'SECURITY_ADMINISTRATION.ROLES:VIEW',
        'ATTENDANCE.bad',
        42,
      ]),
    );
    const context = await client.resolve(req({ zr_session: TOKEN }));
    assert.deepEqual(context.permissions, ['ATTENDANCE.HUB:VIEW']);
  });

  it('caches the answer per session and shares one in-flight call', async () => {
    const { client, calls } = setup(() => hubContext([]));
    await Promise.all([
      client.resolve(req({ zr_session: TOKEN })),
      client.resolve(req({ zr_session: TOKEN })),
    ]);
    await client.resolve(req({ zr_session: TOKEN }));
    assert.equal(calls.length, 1);
    await client.resolve(req({ zr_session: OTHER }));
    assert.equal(calls.length, 2);
  });

  it('refreshes after the cache window so revocations take effect', async () => {
    let clock = Date.now();
    const { client, calls } = setup(() => hubContext([]), { now: () => clock });
    await client.resolve(req({ zr_session: TOKEN }));
    clock += 30_001;
    await client.resolve(req({ zr_session: TOKEN }));
    assert.equal(calls.length, 2);
  });

  it('never forwards a cookie value that is not a session token', async () => {
    const { client, calls } = setup(() => hubContext([]));
    await assert.rejects(
      client.resolve(req({ zr_session: 'x; admin=1' })),
      (error: HubError) => error.code === 'FORBIDDEN',
    );
    assert.equal(calls.length, 0);
  });

  it('maps a rejected Zamil session to UNAUTHENTICATED and tries the other profile cookie', async () => {
    const { client, calls } = setup((call) =>
      (call.init.headers as Record<string, string>).Cookie.startsWith('zr_session=')
        ? hubContext([])
        : json(401, { success: false }),
    );
    const context = await client.resolve(req({ '__Host-zr_session': TOKEN, zr_session: OTHER }));
    assert.equal(context.personNumber, '1234');
    assert.equal(calls.length, 2);

    const rejected = setup(() => json(401, { success: false }));
    await assert.rejects(
      rejected.client.resolve(req({ zr_session: TOKEN })),
      (error: HubError) => error.code === 'UNAUTHENTICATED',
    );
  });

  it('reports an unreachable server with the configured code and an invalid answer as INTERNAL', async () => {
    const down = setup(
      () => {
        throw new Error('ECONNREFUSED');
      },
      { unavailableCode: 'INTERNAL' },
    );
    await assert.rejects(
      down.client.resolve(req({ zr_session: TOKEN })),
      (error: HubError) => error.code === 'INTERNAL',
    );
    const invalid = setup(() => hubContext('not-a-list'));
    await assert.rejects(
      invalid.client.resolve(req({ zr_session: TOKEN })),
      (error: HubError) => error.code === 'INTERNAL' && /invalid/.test(error.message),
    );
  });

  it('does not cache failures', async () => {
    let fail = true;
    const { client, calls } = setup(() => (fail ? json(500, {}) : hubContext([])));
    await assert.rejects(client.resolve(req({ zr_session: TOKEN })));
    fail = false;
    await client.resolve(req({ zr_session: TOKEN }));
    assert.equal(calls.length, 2);
  });
});

describe('createZamilClient.assertHubAccess', () => {
  const context = (permissions: string[]) => ({
    personNumber: '1',
    absoluteExpiresAt: 0,
    permissions,
  });

  it('requires <MODULE>.HUB:VIEW', () => {
    const { client } = setup(() => hubContext([]));
    assert.doesNotThrow(() => client.assertHubAccess(context(['ATTENDANCE.HUB:VIEW'])));
    assert.throws(
      () => client.assertHubAccess(context(['TRAINING_HUB.HUB:VIEW'])),
      (error: HubError) => error.code === 'FORBIDDEN' && error.details?.reason === NO_HUB_ACCESS,
    );
  });

  it('can be switched off only explicitly, for the rollout window', () => {
    const { client } = setup(() => hubContext([]), { enforceHubAccess: false });
    assert.equal(client.enforceHubAccess, false);
    assert.doesNotThrow(() => client.assertHubAccess(context([])));
  });
});

describe('createZamilClient.revoke', () => {
  it('revokes the central session with its CSRF token and clears every profile cookie', async () => {
    const { client, calls } = setup((call) =>
      call.url.endsWith('/auth/csrf')
        ? json(200, { success: true, data: { token: OTHER, headerName: 'X-CSRF-Token' } })
        : json(200, {}),
    );
    const cleared: string[] = [];
    await client.revoke(req({ zr_session: TOKEN }), {
      clearCookie: (name: string) => cleared.push(name),
    });
    assert.deepEqual(
      calls.map((c) => c.url.replace('http://zamil.test/api/v1', '')),
      ['/auth/csrf', '/auth/logout'],
    );
    assert.equal((calls[1]!.init.headers as Record<string, string>)['X-CSRF-Token'], OTHER);
    assert.deepEqual(cleared.sort(), ['__Host-zr_session', 'zr_session']);
  });
});
