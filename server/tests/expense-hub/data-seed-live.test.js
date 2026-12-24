// D-50: first live start — people from the Fusion syncs and account-based expense types.
// Nobody is made an administrator: functions are granted in Security Administration.
import { describe, expect, it } from './support/spec.js';
import { MockFusionClient } from '../../src/modules/expense-hub/integrations/fusion/mock/client.js';
import { createExpenseHubServices } from '../../src/modules/expense-hub/expenseHub.services.js';
import { testClock, testConfig, testLogger } from './support/test-utils.js';
import { MemoryDataLayer } from '../../src/modules/expense-hub/data/memory/store.js';
import {
  bootstrapLive,
  LIVE_EXPENSE_ACCOUNTS,
} from '../../src/modules/expense-hub/data/seed/live.js';

function setup() {
  const config = testConfig();
  const data = new MemoryDataLayer();
  const logger = testLogger;
  const services = createExpenseHubServices({
    config,
    data,
    logger,
    clock: testClock().clock,
    fusionClient: new MockFusionClient(),
    sleep: async () => {},
  });
  const run = () =>
    bootstrapLive({
      data,
      jobs: services.jobs,
      logger,
    });
  return { data, run };
}

describe('live bootstrap (D-50)', () => {
  it('syncs people and builds expense types from the accounts', async () => {
    const { data, run } = setup();
    await run();
    const [employees, types, roles, rules] = await data.read(async (r) => [
      await r.employees.list(),
      await r.expenseTypes.list(),
      await r.roleAssignments.list(),
      await r.approvalRules.listActive('STANDARD'),
    ]);
    expect(employees.length).toBeGreaterThan(0);
    expect(types.map((t) => t.naturalAccount)).toEqual([...LIVE_EXPENSE_ACCOUNTS]);
    expect(types.every((t) => t.defaultLimitSar === null && t.isPlaceholder === 'N')).toBe(true);
    expect(types[0]).toMatchObject({ typeCode: 'ACC_55101', category: 'STANDARD' });
    expect(roles).toEqual([]);
    expect(rules[0]).toMatchObject({ approverSource: 'SUPERVISOR_HIERARCHY' });
  });

  it('does nothing on the next start', async () => {
    const { data, run } = setup();
    await run();
    const runs = () => data.read(async (r) => (await r.jobRuns.list(100)).length);
    const before = await runs();
    await run();
    expect(await runs()).toBe(before);
  });
});
