// Whole journeys through the API and the jobs on the Oracle repositories (SQL on SQLite): claims,
// approvals, audit, Payables, setup and the Fusion syncs. EXPENSE_HUB_TEST_STORE=oracle runs every
// other seeded spec the same way.
process.env.EXPENSE_HUB_TEST_STORE = 'oracle';

const { newStore } = await import('./support/test-utils.js');
const { expect, it } = await import('./support/spec.js');

it('runs on the Oracle repositories', () => {
  expect(newStore().mode).toBe('oracle');
});

for (const spec of ['reports', 'audit', 'payables', 'setup', 'jobs-jobs']) {
  await import(`./${spec}.test.js`);
}
