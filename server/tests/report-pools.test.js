import assert from 'node:assert/strict';
import test from 'node:test';
import { POOLS } from '../src/database/oracle.js';
import { createPeriodwiseEmployeeService } from '../src/modules/hr/reports/employee-report/periodwiseEmployee.service.js';
import { createMonitorService } from '../src/modules/workflow-manager-v2/runtime/monitor.service.js';

// Reporting reads run on the HIGH pool (reserved for analytical queries), so they never compete
// with sign-ins and form saves for the LOW pool's few connections. Interactive lists stay on LOW.
const recordingPools = () => {
  const used = [];
  const withConnection = (pool, work) => {
    used.push(pool);
    return work({});
  };
  return { used, withConnection };
};

test('the period-wise employees report reads on the HIGH pool', async () => {
  const { used, withConnection } = recordingPools();
  const service = createPeriodwiseEmployeeService({
    withConnection,
    repository: { listScope: async () => [] },
    today: () => '2026-12-11',
  });
  await service.report({
    dateFrom: '2026-01-01',
    dateTo: '2026-06-30',
    page: 1,
    pageSize: 20,
    sortBy: 'name',
    sortDir: 'asc',
  });
  assert.deepEqual(used, [POOLS.HIGH]);
});

test('the workflow monitor exports on HIGH but lists on LOW', async () => {
  const { used, withConnection } = recordingPools();
  const service = createMonitorService({
    withConnection,
    repository: {
      listMonitored: async () => ({ total: 0, items: [] }),
      monitorSummary: async () => ({}),
    },
    logger: { info() {} },
  });
  await service.exportCsv({ userId: '1' }, {});
  assert.deepEqual(used, [POOLS.HIGH]);
  await service.summary();
  assert.deepEqual(used, [POOLS.HIGH, POOLS.LOW]);
});
