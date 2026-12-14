import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { config } from '../src/config/index.js';

const trustedOrigin = 'http://localhost:7384';
const app = createApp({
  ...config,
  auth: { ...config.auth, allowedOrigins: [trustedOrigin] },
});

describe('TrainingHub credentialed CORS', () => {
  it('allows only configured origins to bootstrap a session CSRF token', async () => {
    const response = await request(app).get('/api/v1/auth/csrf').set('Origin', trustedOrigin);

    assert.equal(response.headers['access-control-allow-origin'], trustedOrigin);
    assert.equal(response.headers['access-control-allow-credentials'], 'true');
    assert.equal(response.status, 401, 'the endpoint still requires a Zamil session');
  });

  it('answers the TrainingHub submission preflight with only required methods and headers', async () => {
    const response = await request(app)
      .options('/api/v1/workflow-v2/hubs/training-requests')
      .set('Origin', trustedOrigin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,x-csrf-token');

    assert.equal(response.status, 204);
    assert.equal(response.headers['access-control-allow-origin'], trustedOrigin);
    assert.equal(response.headers['access-control-allow-credentials'], 'true');
    assert.equal(response.headers['access-control-allow-methods'], 'POST');
    assert.equal(response.headers['access-control-allow-headers'], 'content-type, x-csrf-token');
  });

  it('does not grant credentialed CORS to an unconfigured origin or unsupported preflight', async () => {
    const untrusted = await request(app)
      .options('/api/v1/workflow-v2/hubs/training-requests')
      .set('Origin', 'http://localhost:7384.attacker.invalid')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,x-csrf-token');
    const unsupported = await request(app)
      .options('/api/v1/workflow-v2/hubs/training-requests')
      .set('Origin', trustedOrigin)
      .set('Access-Control-Request-Method', 'DELETE')
      .set('Access-Control-Request-Headers', 'content-type,x-csrf-token');

    assert.equal(untrusted.headers['access-control-allow-origin'], undefined);
    assert.equal(unsupported.status, 403);
    assert.equal(unsupported.headers['access-control-allow-origin'], undefined);
  });

  it('keeps CORS route-scoped and leaves the session requirement in place', async () => {
    const protectedPost = await request(app)
      .post('/api/v1/workflow-v2/hubs/training-requests')
      .set('Origin', trustedOrigin)
      .send({ personId: 1, sessionId: 1, reason: 'Test request' });
    const unrelated = await request(app).get('/api/v1/auth/me').set('Origin', trustedOrigin);

    assert.equal(protectedPost.status, 401);
    assert.equal(protectedPost.headers['access-control-allow-origin'], trustedOrigin);
    assert.equal(unrelated.headers['access-control-allow-origin'], undefined);
  });
});
