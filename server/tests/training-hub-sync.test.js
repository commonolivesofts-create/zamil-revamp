import assert from 'node:assert/strict';
import test from 'node:test';

import { syncEmployees } from '../src/modules/training-hub/integrations/fusion/sync.js';
import { memoryStore } from './helpers/trainingHubFakes.js';

const emp = (personId, extra = {}) => ({
  personId,
  personNumber: `E${personId}`,
  fullName: `Person ${personId}`,
  activeFlag: true,
  syncedAt: '2026-01-01T00:00:00.000Z',
  ...extra,
});
const fromFusion = (personId, extra = {}) => ({
  personId,
  personNumber: `E${personId}`,
  fullName: `Person ${personId}`,
  active: true,
  ...extra,
});

/** Wraps the memory store to count UPDATE calls on TH_EMPLOYEES. */
function countingStore(data) {
  const store = memoryStore(data);
  const updates = [];
  return {
    updates,
    store: {
      ...store,
      update: (table, where, patch) => {
        if (table === 'employees') updates.push(where.personId);
        return store.update(table, where, patch);
      },
    },
  };
}

test('employee sync: inserts, updates changes, batches unchanged rows and deactivations', async () => {
  const existing = Array.from({ length: 1000 }, (_, i) => emp(i + 1));
  existing.push(emp(2001), emp(2002));
  const { store, updates } = countingStore({ employees: existing, syncRuns: [], audit: [] });
  const rows = Array.from({ length: 1000 }, (_, i) => fromFusion(i + 1));
  rows[0].fullName = 'Renamed'; // person 1 changed
  rows.push(fromFusion(3000)); // new
  const ctx = { store, actor: null, clock: () => new Date('2026-12-23T03:00:00Z') };

  const result = await syncEmployees(
    ctx,
    { fetchEmployees: async () => ({ rows, report: 'TEST', skipped: 0 }) },
    { maxDrop: 0.5 },
  );

  assert.equal(result.statusCode, 'SUCCESS');
  assert.deepEqual(
    { inserted: result.inserted, updated: result.updated, deactivated: result.deactivated },
    { inserted: 1, updated: 1, deactivated: 2 },
  );
  // 1 changed row, 999 unchanged in 2 batches (900 + 99), 2 deactivations in 1 batch.
  assert.equal(updates.length, 4);
  assert.equal(updates[0], 1);
  assert.deepEqual(
    updates.slice(1).map((ids) => ids.length),
    [900, 99, 2],
  );
  const at = '2026-12-23T03:00:00.000Z';
  const all = new Map((await store.find('employees')).map((e) => [e.personId, e]));
  assert.equal(all.get(1).fullName, 'Renamed');
  assert.equal(all.get(500).syncedAt, at, 'unchanged rows are stamped');
  assert.equal(all.get(2001).activeFlag, false);
  assert.equal(all.get(2001).syncedAt, at);
  assert.equal(all.get(3000).personNumber, 'E3000');
});

test('employee sync: closes runs left RUNNING by an interrupted process, refuses a concurrent one', async () => {
  const store = memoryStore({
    employees: [],
    audit: [],
    syncRuns: [
      { id: 1, kind: 'EMPLOYEES', statusCode: 'RUNNING', startedAt: '2026-12-23T01:00:00.000Z' },
    ],
  });
  const source = { fetchEmployees: async () => ({ rows: [], report: 'TEST', skipped: 0 }) };
  const ctx = { store, actor: null, clock: () => new Date('2026-12-23T03:00:00Z') };
  const result = await syncEmployees(ctx, source, { maxDrop: 0.5 });
  assert.equal(result.statusCode, 'SUCCESS');
  const stale = await store.one('syncRuns', { id: 1 });
  assert.equal(stale.statusCode, 'FAILED');
  assert.match(stale.message, /Interrupted/);

  await store.insert('syncRuns', {
    kind: 'EMPLOYEES',
    statusCode: 'RUNNING',
    startedAt: '2026-12-23T02:55:00.000Z',
  });
  await assert.rejects(syncEmployees(ctx, source, { maxDrop: 0.5 }), { code: 'INVALID_STATE' });
});
