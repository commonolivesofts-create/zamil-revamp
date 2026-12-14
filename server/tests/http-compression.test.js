import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { compressionFilter, createApp } from '../src/app.js';
import { config } from '../src/config/index.js';

const SPEC_ROUTE = '/api/openapi.json';
const withHttp = (http) =>
  createApp({ ...config, apiDocs: { enabled: true }, http: { ...config.http, ...http } });

describe('response compression', () => {
  it('is on by default and gzips large responses', async () => {
    assert.equal(config.http.compression, true);
    const res = await request(withHttp({})).get(SPEC_ROUTE).set('Accept-Encoding', 'gzip');
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-encoding'], 'gzip');
    assert.match(res.headers.vary ?? '', /Accept-Encoding/i);
  });

  it('can be switched off for a gateway that compresses', async () => {
    const res = await request(withHttp({ compression: false }))
      .get(SPEC_ROUTE)
      .set('Accept-Encoding', 'gzip');
    assert.equal(res.headers['content-encoding'], undefined);
  });

  it('never compresses auth responses, which carry the CSRF token', () => {
    const res = { getHeader: () => 'application/json' };
    const req = (path) => ({ path, headers: { 'accept-encoding': 'gzip' } });
    for (const path of ['/api/v1/auth/csrf', '/api/v1/auth/me', '/api/v1/auth']) {
      assert.equal(compressionFilter(req(path), res), false, path);
    }
    assert.equal(compressionFilter(req('/api/v1/hr/requisitions'), res), true);
    assert.equal(compressionFilter(req('/api/v1/authority'), res), true);
  });
});
