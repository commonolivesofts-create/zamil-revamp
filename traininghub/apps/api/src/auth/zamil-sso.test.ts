// Zamil single sign-on through packages/hub-kit, end to end with a fake main server: Security
// Administration decides who may open TrainingHub (TRAINING_HUB.HUB:VIEW).
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { loadConfig } from '../config';
import { MemoryStore } from '../db/memory';
import { createLogger } from '../lib/logger';
import { seedDemo } from '../seed/seed';
import { createServices, trainingHubZamil } from '../services';

const NOW = new Date('2026-11-06T06:00:00.000Z');
const H = { 'X-Requested-With': 'TrainingHub' };
const TOKEN = 'z'.repeat(43);
const ZAMIL_COOKIE = `zr_session=${TOKEN}`;

let permissions: string[];
let employeeNumber: string;
let calls: string[];
let app: ReturnType<typeof createApp>;

async function build(env: Record<string, string> = {}) {
  const config = loadConfig({ NODE_ENV: 'test', SESSION_SECRET: 'x'.repeat(40), ...env });
  const fakeFetch = (async (url: string) => {
    calls.push(String(url));
    return new Response(
      JSON.stringify({
        success: true,
        data: {
          user: { employeeNumber },
          session: { expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
          permissions,
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;
  const store = new MemoryStore(null);
  const svc = createServices(config, createLogger(config), {
    store,
    clock: () => NOW,
    zamil: trainingHubZamil(config, { fetch: fakeFetch }),
  });
  await seedDemo(store, NOW);
  app = createApp(svc);
}

const cookiesOf = (res: request.Response) => (res.headers['set-cookie'] as unknown as string[]) ?? [];

beforeEach(async () => {
  permissions = ['TRAINING_HUB.HUB:VIEW'];
  employeeNumber = '2333';
  calls = [];
  await build();
});

describe('Zamil SSO and TRAINING_HUB.HUB:VIEW', () => {
  it('signs in with access and reports the permissions in /me', async () => {
    const res = await request(app).post('/api/v1/auth/sso').set(H).set('Cookie', ZAMIL_COOKIE);
    expect(res.status).toBe(200);
    expect(res.body.personId).toBe(2333);
    expect(res.body.permissions).toEqual(['TRAINING_HUB.HUB:VIEW']);
    expect(calls[0]).toMatch(/\/access-control\/me\/hub-context\?module=TRAINING_HUB$/);
    const session = cookiesOf(res)
      .find((c) => c.startsWith('th_session='))!
      .split(';')[0]!;
    const me = await request(app).get('/api/v1/me').set('Cookie', [ZAMIL_COOKIE, session]);
    expect(me.status).toBe(200);
    expect(me.body.permissions).toEqual(['TRAINING_HUB.HUB:VIEW']);
  });

  it('refuses a Zamil user without access, with a reason the web app can show', async () => {
    permissions = [];
    const res = await request(app).post('/api/v1/auth/sso').set(H).set('Cookie', ZAMIL_COOKIE);
    expect(res.status).toBe(403);
    expect(res.body.error.details).toEqual({ reason: 'NO_HUB_ACCESS' });
    expect(cookiesOf(res).some((c) => c.startsWith('th_session=') && !c.startsWith('th_session=;'))).toBe(
      false,
    );
  });

  it('signs in on GET /me?sso=1 in one round trip', async () => {
    const res = await request(app).get('/api/v1/me?sso=1').set('Cookie', ZAMIL_COOKIE);
    expect(res.status).toBe(200);
    expect(res.body.personId).toBe(2333);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(cookiesOf(res).some((c) => c.startsWith('th_session=') && !c.startsWith('th_session=;'))).toBe(
      true,
    );
    expect((await request(app).get('/api/v1/me').set('Cookie', ZAMIL_COOKIE)).status).toBe(401);
    expect((await request(app).get('/api/v1/me?sso=1&x=1').set('Cookie', ZAMIL_COOKIE)).status).toBe(401);
    permissions = [];
    await build();
    const denied = await request(app).get('/api/v1/me?sso=1').set('Cookie', ZAMIL_COOKIE);
    expect(denied.status).toBe(403);
    expect(denied.body.error.details).toEqual({ reason: 'NO_HUB_ACCESS' });
  });

  it('ends an existing session once access is withdrawn', async () => {
    const res = await request(app).post('/api/v1/auth/sso').set(H).set('Cookie', ZAMIL_COOKIE);
    const session = cookiesOf(res)
      .find((c) => c.startsWith('th_session='))!
      .split(';')[0]!;
    permissions = [];
    // A fresh app has an empty 30 s cache: the withdrawal is seen on the next check.
    await build();
    const me = await request(app).get('/api/v1/me').set('Cookie', [ZAMIL_COOKIE, session]);
    expect(me.status).toBe(403);
    expect(me.body.error.details).toEqual({ reason: 'NO_HUB_ACCESS' });
    expect(cookiesOf(me).some((c) => c.startsWith('th_session=;'))).toBe(true);
  });

  it('admits users during the rollout window when enforcement is switched off', async () => {
    permissions = [];
    await build({ ZAMIL_HUB_ACCESS_ENFORCED: 'false' });
    const res = await request(app).post('/api/v1/auth/sso').set(H).set('Cookie', ZAMIL_COOKIE);
    expect(res.status).toBe(200);
    // Only the hub gate is waived: no function permission is handed out.
    const session = cookiesOf(res)
      .find((c) => c.startsWith('th_session='))!
      .split(';')[0]!;
    const me = await request(app).get('/api/v1/me').set('Cookie', [ZAMIL_COOKIE, session]);
    expect(me.body.permissions).toEqual(['TRAINING_HUB.HUB:VIEW']);
  });
});
