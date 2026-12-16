import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { config } from '../src/config/index.js';

const POLICY_PATH = join(import.meta.dirname, '../../docs/security/safe-scan-limits.json');

describe('safe scan limits policy', () => {
  const policy = JSON.parse(readFileSync(POLICY_PATH, 'utf8'));

  it('restricts scan targets to local loopback hosts and forbids production/UAT', () => {
    assert.equal(policy.mode, 'safe-read-only');
    assert.ok(policy.allowedTargets.length > 0);
    for (const target of policy.allowedTargets) {
      const url = new URL(target);
      assert.ok(
        url.hostname === '127.0.0.1' || url.hostname === 'localhost',
        `Scan target must be loopback, got ${target}`,
      );
    }
    assert.ok(policy.forbiddenEnvironments.includes('production'));
    assert.ok(policy.forbiddenEnvironments.includes('uat'));
  });

  it('keeps scan concurrency and rate safely below application and Oracle pool limits', () => {
    assert.ok(policy.rateLimits.maxRequestsPerSecond <= 5);
    assert.ok(policy.rateLimits.maxConcurrentThreads <= 2);
    assert.ok(policy.rateLimits.maxLoginAttemptsPerMinute < config.auth.loginRateLimit.max);
    assert.ok(policy.rateLimits.requestDelayMs >= 100);
  });

  it('excludes destructive, email-triggering, and session-terminating endpoints', () => {
    const excluded = new Set(policy.excludedPaths);
    for (const requiredExclusion of [
      '/api/v1/auth/logout',
      '/api/v1/auth/recovery/*',
      '/api/v1/auth/mfa/recovery/*',
      '/api/v1/users/*/disable',
      '/api/v1/users/*/sessions',
      '/api/v1/users/*/recovery',
      '/api/v1/hr/recruitment/employment-offers/public/accept',
    ]) {
      assert.ok(excluded.has(requiredExclusion), `Missing exclusion: ${requiredExclusion}`);
    }
  });
});
