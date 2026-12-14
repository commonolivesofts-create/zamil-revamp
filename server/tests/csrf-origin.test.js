import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createOriginCheck } from '../src/middleware/csrf.js';

function runOriginCheck(middleware, { method = 'POST', headers = {}, host = 'api.example' } = {}) {
  const req = {
    method,
    path: '/auth/login',
    id: 'req-1',
    protocol: 'https',
    get: (name) => {
      const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
      if (key) return headers[key];
      return name.toLowerCase() === 'host' ? host : undefined;
    },
  };
  let error = null;
  middleware(req, {}, (err) => {
    error = err ?? null;
  });
  return error;
}

describe('createOriginCheck', () => {
  const check = createOriginCheck({ allowedOrigins: ['https://app.example'] });

  it('allows safe methods and matching/allowlisted origins', () => {
    assert.equal(runOriginCheck(check, { method: 'GET' }), null);
    assert.equal(runOriginCheck(check, { headers: { Origin: 'https://api.example' } }), null);
    assert.equal(runOriginCheck(check, { headers: { Origin: 'https://app.example' } }), null);
  });

  it('rejects cross-site, navigate mode, null origin, and stripped-header same-site browser requests', () => {
    assert.equal(
      runOriginCheck(check, { headers: { 'Sec-Fetch-Site': 'cross-site' } }).statusCode,
      403,
    );
    assert.equal(
      runOriginCheck(check, {
        headers: { Origin: 'https://api.example', 'Sec-Fetch-Mode': 'navigate' },
      }).statusCode,
      403,
    );
    assert.equal(runOriginCheck(check, { headers: { Origin: 'null' } }).statusCode, 403);
    assert.equal(
      runOriginCheck(check, { headers: { 'Sec-Fetch-Site': 'same-site' } }).statusCode,
      403,
    );
    assert.equal(runOriginCheck(check, { headers: { 'Sec-Fetch-Site': 'same-origin' } }), null);
  });
});
