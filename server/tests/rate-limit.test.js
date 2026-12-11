import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { clientKey, createRateLimiter } from '../src/middleware/rateLimit.js';

function harness(options) {
  let time = 0;
  const limiter = createRateLimiter({ now: () => time, ...options });
  const hit = (ip) => {
    let result;
    const headers = {};
    limiter({ ip, path: '/x', id: 'r' }, { set: (k, v) => (headers[k] = v) }, (error) => {
      result = error ? error.statusCode : 200;
    });
    return { status: result, headers };
  };
  return { hit, advance: (ms) => (time += ms) };
}

describe('clientKey', () => {
  it('counts IPv4 per address and IPv4-mapped IPv6 as IPv4', () => {
    assert.equal(clientKey('10.0.0.7'), '10.0.0.7');
    assert.equal(clientKey('::ffff:10.0.0.7'), '10.0.0.7');
    assert.equal(clientKey(undefined), 'unknown');
  });

  it('counts IPv6 per /64, however the address is written', () => {
    const key = '2001:db8:0:1::/64';
    assert.equal(clientKey('2001:db8:0:1::1'), key);
    assert.equal(clientKey('2001:0db8:0000:0001:abcd:1:2:3'), key);
    assert.equal(clientKey('2001:DB8:0:1:ffff::9%eth0'), key);
    assert.notEqual(clientKey('2001:db8:0:2::1'), key);
    assert.equal(clientKey('::1'), '0:0:0:0::/64');
  });
});

describe('createRateLimiter', () => {
  it('allows max requests per window, then answers 429 with Retry-After', () => {
    const { hit, advance } = harness({ max: 2, windowMs: 60_000 });
    assert.equal(hit('1.1.1.1').status, 200);
    assert.equal(hit('1.1.1.1').status, 200);
    const limited = hit('1.1.1.1');
    assert.equal(limited.status, 429);
    assert.equal(limited.headers['Retry-After'], '60');
    advance(60_000);
    assert.equal(hit('1.1.1.1').status, 200, 'a new window starts');
  });

  it('rotating addresses inside one IPv6 /64 does not escape the limit', () => {
    const { hit } = harness({ max: 2, windowMs: 60_000 });
    assert.equal(hit('2001:db8::1').status, 200);
    assert.equal(hit('2001:db8::2').status, 200);
    assert.equal(hit('2001:db8::3').status, 429);
  });

  it('a full table drops the oldest window instead of refusing new clients', () => {
    const { hit } = harness({ max: 1, windowMs: 60_000, maxClients: 3 });
    for (const ip of ['1.0.0.1', '1.0.0.2', '1.0.0.3']) assert.equal(hit(ip).status, 200);
    assert.equal(hit('9.9.9.9').status, 200, 'a new client is admitted');
    assert.equal(hit('1.0.0.3').status, 429, 'recent clients keep their count');
  });
});
