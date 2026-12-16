// Zamil single sign-on through packages/hub-kit, end to end with a fake main server: Security
// Administration decides who may open ExpenseHub (EXPENSE_HUB.HUB:VIEW).
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { expenseHubZamil } from '../services';
import { H, seededApp, testConfig } from '../test-utils';

const TOKEN = 'e'.repeat(43);
const ZAMIL_COOKIE = `zr_session=${TOKEN}`;

let permissions: string[];
let calls: string[];

async function build(env: NodeJS.ProcessEnv = {}) {
  const fakeFetch = (async (url: string) => {
    calls.push(String(url));
    return new Response(
      JSON.stringify({
        success: true,
        data: {
          user: { employeeNumber: '1011' },
          session: { expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
          permissions,
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;
  const { app } = await seededApp({
    env,
    zamil: expenseHubZamil(testConfig(env), { fetch: fakeFetch }),
  });
  return app;
}

const cookies = (res: request.Response) => (res.headers['set-cookie'] as unknown as string[]) ?? [];
const sessionCookie = (res: request.Response) =>
  cookies(res).find((c) => c.startsWith('eh_session=') && !c.startsWith('eh_session=;'));

beforeEach(() => {
  permissions = ['EXPENSE_HUB.HUB:VIEW'];
  calls = [];
});

describe('Zamil SSO and EXPENSE_HUB.HUB:VIEW', () => {
  it('signs in with access and reports the permissions in /auth/me', async () => {
    const app = await build();
    const res = await request(app).post('/api/v1/auth/sso').set(H).set('Cookie', ZAMIL_COOKIE);
    expect(res.status).toBe(200);
    expect(res.body.user.personNumber).toBe('1011');
    expect(res.body.permissions).toEqual(['EXPENSE_HUB.HUB:VIEW']);
    expect(calls[0]).toMatch(/\/access-control\/me\/hub-context\?module=EXPENSE_HUB$/);
    const me = await request(app)
      .get('/api/v1/auth/me')
      .set(H)
      .set('Cookie', [ZAMIL_COOKIE, sessionCookie(res)!.split(';')[0]!]);
    expect(me.status).toBe(200);
    expect(me.body.permissions).toEqual(['EXPENSE_HUB.HUB:VIEW']);
  });

  it('refuses a Zamil user without access, with a reason the web app can show', async () => {
    permissions = [];
    const app = await build();
    const res = await request(app).post('/api/v1/auth/sso').set(H).set('Cookie', ZAMIL_COOKIE);
    expect(res.status).toBe(403);
    expect(res.body.error.details).toEqual({ reason: 'NO_HUB_ACCESS' });
    expect(sessionCookie(res)).toBeUndefined();
  });

  it('signs in on GET /auth/me?sso=1 in one round trip, and only with that exact flag', async () => {
    const app = await build();
    const res = await request(app).get('/api/v1/auth/me?sso=1').set(H).set('Cookie', ZAMIL_COOKIE);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(sessionCookie(res)).toBeDefined();
    expect(
      (await request(app).get('/api/v1/auth/me').set(H).set('Cookie', ZAMIL_COOKIE)).status,
    ).toBe(401);
    expect(
      (await request(app).get('/api/v1/auth/me?sso=1&x=1').set(H).set('Cookie', ZAMIL_COOKIE))
        .status,
    ).toBe(401);
  });

  it('ends an existing session once access is withdrawn', async () => {
    const app = await build();
    const res = await request(app).post('/api/v1/auth/sso').set(H).set('Cookie', ZAMIL_COOKIE);
    const session = sessionCookie(res)!.split(';')[0]!;
    permissions = [];
    // A fresh app has an empty 30 s cache, so the withdrawal is seen on the next check. The same
    // session secret means the old cookie is still valid for the new app.
    const fresh = await build();
    const me = await request(fresh)
      .get('/api/v1/auth/me')
      .set(H)
      .set('Cookie', [ZAMIL_COOKIE, session]);
    expect(me.status).toBe(403);
    expect(me.body.error.details).toEqual({ reason: 'NO_HUB_ACCESS' });
    expect(cookies(me).some((c) => c.startsWith('eh_session=;'))).toBe(true);
  });

  it('admits users during the rollout window when enforcement is switched off', async () => {
    permissions = [];
    const app = await build({ ZAMIL_HUB_ACCESS_ENFORCED: 'false' });
    const res = await request(app).post('/api/v1/auth/sso').set(H).set('Cookie', ZAMIL_COOKIE);
    expect(res.status).toBe(200);
    // Only the hub gate is waived: functions still need their own grant.
    const session = sessionCookie(res)!.split(';')[0]!;
    const me = await request(app)
      .get('/api/v1/auth/me')
      .set(H)
      .set('Cookie', [ZAMIL_COOKIE, session]);
    expect(me.body.permissions).toEqual(['EXPENSE_HUB.HUB:VIEW']);
    const jobs = await request(app)
      .post('/api/v1/admin/jobs/sync-hcm/run')
      .set(H)
      .set('Cookie', [ZAMIL_COOKIE, session]);
    expect(jobs.status).toBe(403);
  });
});
