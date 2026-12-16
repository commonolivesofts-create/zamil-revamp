import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  INVENTORY_DOC_PATH,
  collectAttackSurface,
  renderAttackSurfaceMarkdown,
} from '../scripts/export-attack-surface.js';

describe('attack surface inventory', () => {
  it('enumerates mounted health, docs, auth, access-control, users, HR, and workflow entry points', () => {
    const inventory = collectAttackSurface();
    const keys = new Set(inventory.routes.map((r) => `${r.method} ${r.path}`));

    for (const expected of [
      'GET /health/live',
      'GET /health/ready',
      'GET /api/openapi.json',
      'POST /api/v1/auth/login',
      'POST /api/v1/auth/recovery/request',
      'GET /api/v1/users',
      'GET /api/v1/access-control/roles',
      'GET /api/v1/workflow-v2/workflows',
      'POST /api/v1/workflow-v2/hubs/training-requests',
    ]) {
      assert.ok(keys.has(expected), `Expected entry point in inventory: ${expected}`);
    }

    assert.ok(inventory.total >= 400, `Expected full route inventory, got ${inventory.total}`);
  });

  it('matches docs/ATTACK-SURFACE-INVENTORY.md', () => {
    const expected = renderAttackSurfaceMarkdown(collectAttackSurface());
    const actual = readFileSync(INVENTORY_DOC_PATH, 'utf8');
    assert.equal(
      actual,
      expected,
      'docs/ATTACK-SURFACE-INVENTORY.md is out of date; run `node --import ./tests/setup.js scripts/export-attack-surface.js --write`',
    );
  });
});
