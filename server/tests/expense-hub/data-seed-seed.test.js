// Seed integrity (BUILD-PLAN M1): the demo data can exercise every rule.
import {
  BUSINESS_UNITS,
  COMPANY_SEGMENT_BY_BUSINESS_UNIT,
  COA_SEGMENTS,
} from '../../src/modules/expense-hub/shared/index.js';

import { beforeAll, describe, expect, it } from './support/spec.js';
import { MemoryDataLayer } from '../../src/modules/expense-hub/data/memory/store.js';
import { DEMO_USERS } from '../../src/modules/expense-hub/data/seed/demo-users.js';
import { seedDatabase } from '../../src/modules/expense-hub/data/seed/index.js';

let data;
const read = (fn) => data.read(fn);

beforeAll(async () => {
  data = new MemoryDataLayer();
  await seedDatabase(data, { now: new Date('2026-10-18T06:00:00Z') });
});

describe('dev seed', () => {
  it('has 16 demo people (D-35), each an active employee', async () => {
    expect(DEMO_USERS).toHaveLength(16);
    for (const u of DEMO_USERS) {
      const e = await read((r) => r.employees.getByPersonNumber(u.personNumber));
      expect(e?.active, `person ${u.personNumber}`).toBe('Y');
    }
  });

  it('only references supervisors that exist', async () => {
    const employees = await read((r) => r.employees.list());
    const ids = new Set(employees.map((e) => e.personId));
    for (const e of employees) {
      if (e.supervisorId !== null) expect(ids.has(e.supervisorId), e.personNumber).toBe(true);
    }
  });

  it('builds every default expense account from enabled COA values (FR-POL-05)', async () => {
    const coa = await read((r) => r.coaValues.list());
    const enabled = new Set(
      coa.filter((c) => c.enabled === 'Y').map((c) => `${c.segment}:${c.value}`),
    );
    for (const e of await read((r) => r.employees.list())) {
      if (e.active !== 'Y' || !e.defaultExpenseAccount) continue;
      const parts = e.defaultExpenseAccount.split('.');
      expect(parts, e.personNumber).toHaveLength(6);
      parts.forEach((value, i) =>
        expect(
          enabled.has(`${COA_SEGMENTS[i]}:${value}`),
          `${e.personNumber} ${COA_SEGMENTS[i]}=${value}`,
        ).toBe(true),
      );
      expect(parts[0]).toBe(COMPANY_SEGMENT_BY_BUSINESS_UNIT[e.businessUnit]);
    }
  });

  it('points every expense type and per-BU account option at real accounts', async () => {
    const accounts = new Set(
      (await read((r) => r.coaValues.listBySegment('ACCOUNT'))).map((a) => a.value),
    );
    for (const t of await read((r) => r.expenseTypes.list())) {
      expect(accounts.has(t.naturalAccount), t.typeCode).toBe(true);
      expect(t.isPlaceholder).toBe('Y'); // OQ-32
    }
    for (const bu of BUSINESS_UNITS) {
      const opt = await read((r) => r.systemOptions.resolve('ACCT_EMPLOYEE_LIABILITY', bu));
      expect(opt?.optionValue.startsWith(`${COMPANY_SEGMENT_BY_BUSINESS_UNIT[bu]}.`)).toBe(true);
    }
  });

  it('contains the edge cases the tests and demos need', async () => {
    const employees = await read((r) => r.employees.list());
    const byNumber = (n) => employees.find((e) => e.personNumber === n);
    expect(byNumber('1014').payeeOk).toBe('N'); // FR-SET-02
    expect(byNumber('1016').supervisorId).toBeNull(); // nobody to approve
    expect(byNumber('1017').active).toBe('N');
    expect(byNumber('1001').supervisorId).toBeNull(); // the CEO
    const qp = await read((r) => r.quickPays.getByFusionKey(300000040003, 300000041003));
    expect((await read((r) => r.quickPayInvoices.getByQuickPay(qp.quickPayId)))?.status).toBe(
      'PAID',
    );
    expect(
      (await read((r) => r.rates.findLatest('EUR', 'Corporate', '2026-10-18')))?.rateDate,
    ).toBe('2026-10-05');
  });

  it('refuses to seed a store that already has data', async () => {
    await expect(seedDatabase(data)).rejects.toThrow(/not empty/);
  });
});
