// The statements the Oracle data layer sends: names from the DDL only, values only as binds, locks,
// round trips and errors. Results are covered by the contract (data-oracle-contract.test.js).
import { describe, expect, it } from './support/spec.js';
import { SYSTEM, basics, employee, expense, expenseType, report } from './support/builders.js';
import { ddlTables } from './support/ddl.js';
import { createSqliteOracle } from './support/sqlite-oracle.js';
import { mapOracleError } from '../../src/modules/expense-hub/data/oracle/errors.js';
import { createOracleRepos } from '../../src/modules/expense-hub/data/oracle/repos.js';
import { SCHEMA, ownerPrefix } from '../../src/modules/expense-hub/data/oracle/schema.js';
import { createOracleDataLayer } from '../../src/modules/expense-hub/data/oracle/store.js';
import { LOCK_WAIT_SECONDS } from '../../src/modules/expense-hub/data/oracle/table.js';
import { createMemoryRepos } from '../../src/modules/expense-hub/data/memory/repos.js';
import { emptyState } from '../../src/modules/expense-hub/data/memory/state.js';

const CLOCK = () => new Date('2026-10-18T06:00:00.000Z');
const ORACLE_TYPES = {
  num: ['NUMBER'],
  sar: ['NUMBER'],
  dec4: ['NUMBER'],
  dec8: ['NUMBER'],
  str: ['VARCHAR2', 'CHAR'],
  text: ['VARCHAR2'],
  date: ['DATE'],
  ts: ['TIMESTAMP'],
  json: ['CLOB'],
  clob: ['CLOB'],
};
/** Columns the server neither reads nor writes: they need a default. */
const UNUSED = { EH_REPORTS: ['INFO_REQUESTED'] };
const SCALE = { sar: 2, dec4: 4, dec8: 8 };

const methodsOf = (repo) => {
  const names = new Set();
  if (typeof repo === 'function') return names; // onConnection()
  for (let o = Object.getPrototypeOf(repo); o !== Object.prototype; o = Object.getPrototypeOf(o)) {
    for (const name of Object.getOwnPropertyNames(o)) {
      if (name !== 'constructor' && typeof repo[name] === 'function') names.add(name);
    }
  }
  return names;
};

describe('schema.js ↔ 01-migration.sql', () => {
  it.each(Object.values(SCHEMA).map((def) => [def.table, def]))(
    '%s has the same columns and compatible types',
    (name, def) => {
      const { columns, body } = ddlTables.get(name);
      const used = Object.values(def.columns).map((c) => c.name.toUpperCase());
      const unused = UNUSED[name] ?? [];
      expect([...used, ...unused].sort()).toEqual([...columns.keys()].sort());
      for (const column of unused) expect(columns.get(column).hasDefault, column).toBe(true);
      for (const { name: column, type } of Object.values(def.columns)) {
        const ddl = columns.get(column.toUpperCase());
        expect(ORACLE_TYPES[type].includes(ddl.type), `${name}.${column}`).toBe(true);
        if (SCALE[type]) expect(ddl.precision[1], `${name}.${column}`).toBe(SCALE[type]);
        // A nullable `text` column reads NULL as ''; a NOT NULL one could not store ''.
        if (type === 'text') expect(ddl.notNull, `${name}.${column}`).toBe(false);
      }
      const key = /PRIMARY KEY \(([^)]*)\)/.exec(body)[1].split(', ');
      expect(def.key.map((prop) => def.columns[prop].name)).toEqual(key);
      if (def.identity) {
        expect(columns.get(def.columns[def.identity].name.toUpperCase()).identity).toBe(true);
      }
    },
  );
});

describe('same repositories as the memory store', () => {
  it('has every repository and method', () => {
    const now = () => CLOCK().toISOString();
    const memory = createMemoryRepos({ state: emptyState(now()), writable: true, now });
    const oracle = createOracleRepos({ prefix: '', cache: new Map(), seen: new Map(), now });
    expect(Object.keys(oracle).sort()).toEqual(Object.keys(memory).sort());
    for (const [name, repo] of Object.entries(memory)) {
      const available = methodsOf(oracle[name]);
      for (const method of methodsOf(repo)) {
        expect(available.has(method), `${name}.${method}`).toBe(true);
      }
    }
  });
});

/** Arguments for every repository method that takes more than an id. */
const ARGS = {
  'coaValues.get': [{ segment: 'ACCOUNT', value: '1' }],
  'rates.get': [{ fromCcy: 'EUR', toCcy: 'SAR', rateType: 'C', rateDate: '2026-10-01' }],
  'rates.findLatest': ['EUR', 'Corporate', '2026-10-01'],
  'rates.listSince': ['Corporate', '2026-10-01'],
  'quickPays.getByFusionKey': [1, 2],
  'reports.listByPerson': [1, ['DRAFT', 'PAID', 'REJECTED']],
  'reports.listByStatus': [['DRAFT'], 'AAP'],
  'expenses.findPossibleDuplicates': [
    { personId: 1, merchant: 'x', amountSar: 100, expenseDate: '2026-10-01', excludeExpenseId: 1 },
  ],
  'systemOptions.get': [{ optionKey: 'K', businessUnit: 'AAP' }],
  'systemOptions.getForUpdate': [{ optionKey: 'K', businessUnit: 'AAP' }],
  'systemOptions.resolve': ['K', 'AAP'],
  'reportHistory.listFor': ['REPORT', 1],
  'setupHistory.list': [{ tableName: 'EH_REPORTS', rowKey: '1', limit: 5 }],
  'integrationLog.list': [{ interface: 'INT-01', status: 'OK', limit: 5 }],
  'jobRuns.latestWithStatus': ['sync-hcm', 'OK'],
  'jobRuns.list': [5],
  'notifications.listRecent': [5],
};
const READS = /^(get|list|find|count|latest|resolve)/;
/** Text constants the generated SQL may contain; everything else must be a bind. */
const FORMATS = [
  `'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'`,
  `'YYYY-MM-DD'`,
  `'UTC'`,
  `'FM9999999990D00000000'`,
  `'9999999990D99999999'`,
  `'FM9999999990D0000'`,
  `'9999999990D9999'`,
  `'NLS_NUMERIC_CHARACTERS=''.,'''`,
];

function assertSafe(sql) {
  let rest = sql;
  for (const format of FORMATS) rest = rest.replaceAll(format, '');
  expect(rest.includes("'"), `text literal in: ${sql}`).toBe(false);
  for (const [number] of rest.matchAll(/(?<![\w:."])\d+/g)) {
    expect(['1', '0', '100', String(LOCK_WAIT_SECONDS)].includes(number), `${number}: ${sql}`).toBe(
      true,
    );
  }
  for (const [, before] of rest.matchAll(/(\S*)\bEH_\w+/g)) {
    expect(before, sql).toBe('EH_OWNER.');
  }
}

describe('statements', () => {
  it('every read method runs on the tables of the migration, with binds and the owner prefix', async () => {
    const store = createSqliteOracle({ clock: CLOCK, schema: 'EH_OWNER' });
    const names = await store.data.withTransaction(async (r) => {
      const called = [];
      for (const [name, repo] of Object.entries(r)) {
        for (const method of methodsOf(repo)) {
          if (!READS.test(method) || method === 'getOrThrow') continue;
          await repo[method](...(ARGS[`${name}.${method}`] ?? [1]));
          called.push(`${name}.${method}`);
        }
      }
      return called;
    });
    expect(names.length).toBeGreaterThan(80);
    for (const { sql } of store.statements) assertSafe(sql);
  });

  it('writes with binds only, whatever the values contain', async () => {
    const store = createSqliteOracle({ clock: CLOCK, schema: 'EH_OWNER' });
    const nasty = `'); DROP TABLE eh_reports; -- :b1`;
    await store.data.withTransaction(async (r) => {
      const { claimant, typeId } = await basics(r);
      await r.employees.upsertMany([employee(9, { fullName: nasty })]);
      const rep = await r.reports.insert(report(claimant, { purpose: nasty }), SYSTEM);
      const line = await r.expenses.insert(
        expense(claimant, typeId, '10.00', { reportId: rep.reportId, merchant: nasty }),
        SYSTEM,
      );
      await r.policyViolations.replaceForExpense(line.expenseId, [
        { ruleCode: 'LIMIT', level: 'WARN', message: nasty },
      ]);
      await r.reports.update(rep.reportId, { purpose: `${nasty}2` }, SYSTEM);
      await r.sequences.next(nasty);
      await r.locks.release(nasty, await r.locks.claim(nasty, 1000));
      await r.expenses.delete(line.expenseId);
      expect((await r.reports.get(rep.reportId)).purpose).toBe(`${nasty}2`);
    });
    const verbs = new Set(store.statements.map((s) => s.sql.split(' ')[0]));
    expect([...verbs].sort()).toEqual(['DELETE', 'INSERT', 'MERGE', 'SELECT', 'UPDATE']);
    for (const { sql } of store.statements) assertSafe(sql);
  });

  it('refuses a property that is not a column, and a schema that is not an identifier', async () => {
    const { data } = createSqliteOracle();
    await expect(
      data.withTransaction((r) =>
        r.expenseTypes.insert({ ...expenseType('A'), 'name = 1 --': 1 }, SYSTEM),
      ),
    ).rejects.toThrow(/Unknown column/);
    expect(ownerPrefix(null)).toBe('');
    expect(ownerPrefix('xxzp')).toBe('XXZP.');
    expect(() => ownerPrefix('X; DROP')).toThrow(/Invalid EXPENSE_HUB_DB_SCHEMA/);
  });

  it('locks with FOR UPDATE and a wait shorter than the call timeout, without a row limit', async () => {
    const store = createSqliteOracle();
    await store.data.withTransaction(async (r) => {
      await r.reports.getForUpdate(1);
      await r.quickPays.listForUpdate();
      await r.locks.acquire('JOB:x');
      await r.sequences.next('EH-AAP-2026');
    });
    const locking = store.statements.filter((s) => / FOR UPDATE WAIT 15$/.test(s.sql));
    expect(locking.map((s) => /FROM (\w+)/.exec(s.sql)[1])).toEqual([
      'EH_REPORTS',
      'EH_QUICK_PAYS',
      'EH_LOCKS',
      'EH_DOC_SEQUENCES',
      'EH_DOC_SEQUENCES', // the first number of a series creates its counter
    ]);
    // Oracle: ORA-02014.
    expect(locking.some((s) => s.sql.includes('FETCH FIRST'))).toBe(false);
  });

  it('reads many rows asked for one by one in one round trip, and reuses them', async () => {
    const store = createSqliteOracle();
    await store.data.withTransaction((r) =>
      r.employees.upsertMany(Array.from({ length: 40 }, (_, i) => employee(i + 1))),
    );
    store.statements.length = 0;
    const names = await store.data.read(async (r) => {
      const ids = Array.from({ length: 41 }, (_, i) => i + 1);
      const rows = await Promise.all(ids.map((id) => r.employees.get(id)));
      await r.employees.get(3);
      return rows.map((row) => row?.fullName);
    });
    expect(names[39]).toBe('Person 40');
    expect(names[40]).toBeUndefined();
    expect(store.statements).toHaveLength(1);
  });

  it('sees its own writes in tables it had already read', async () => {
    const { data } = createSqliteOracle();
    await data.withTransaction(async (r) => {
      await r.employees.upsert(employee(1, { fullName: 'Old' }));
      expect((await r.employees.get(1)).fullName).toBe('Old');
      await r.employees.upsert(employee(1, { fullName: 'New' }));
      expect((await r.employees.get(1)).fullName).toBe('New');
    });
  });
});

describe('transactions', () => {
  it('uses the LOW pool, and a disconnected browser does not cancel them', async () => {
    const store = createSqliteOracle();
    await store.data.withTransaction((r) => r.sequences.next('X'));
    expect(store.transactions).toEqual([{ name: 'LOW', options: { signal: null } }]);
  });

  it('takes one connection however reads and transactions are nested', async () => {
    const { data } = createSqliteOracle(); // its pool refuses a second connection
    await data.withTransaction(async () => {
      await data.withTransaction((r) => r.sequences.next('X'));
      expect(await data.read((r) => r.reports.list())).toEqual([]);
    });
    await data.read(() => data.read((r) => r.reports.list()));
  });

  it('refuses a repository kept after its transaction ended', async () => {
    const { data } = createSqliteOracle();
    const kept = await data.withTransaction(async (r) => r);
    await expect(kept.reports.list()).rejects.toThrow(/after its transaction ended/);
  });

  it('refuses to overwrite a row that changed after this transaction read it', async () => {
    const store = createSqliteOracle();
    const id = await store.data.withTransaction(async (r) => {
      const { claimant } = await basics(r);
      return (await r.reports.insert(report(claimant), SYSTEM)).reportId;
    });
    const elsewhere = () =>
      store.db.exec(`UPDATE eh_reports SET version = version + 1, purpose = 'theirs'`);
    await expect(
      store.data.withTransaction(async (r) => {
        await r.reports.get(id);
        elsewhere();
        return r.reports.update(id, { purpose: 'mine' }, SYSTEM);
      }),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    // Reading again under a lock accepts the new state.
    const saved = await store.data.withTransaction(async (r) => {
      await r.reports.get(id);
      elsewhere();
      await r.reports.getForUpdate(id);
      return r.reports.update(id, { purpose: 'mine' }, SYSTEM);
    });
    expect(saved).toMatchObject({ purpose: 'mine', version: 3 });
  });

  it('pings with a query that needs no table', async () => {
    const sent = [];
    const db = { withConnection: (_p, fn) => fn({ execute: async (sql) => sent.push(sql) }) };
    expect(await createOracleDataLayer({ db }).ping()).toBe(true);
    expect(sent).toEqual(['SELECT 1 FROM dual']);
  });
});

describe('Oracle errors', () => {
  const ora = (errorNum, text = '') =>
    Object.assign(new Error(`ORA-${String(errorNum).padStart(5, '0')}: ${text}`), { errorNum });

  it.each([
    [1, 'unique constraint (XXZP.EH_REPORTS_NUMBER_UK) violated', 'eh_reports_number_uk'],
    [2290, 'check constraint (XXZP.EH_REPORTS_NET_CK) violated', 'eh_reports_net_ck'],
    [2291, 'integrity constraint (XXZP.EH_EXPENSES_TYPE_FK) violated', 'eh_expenses_type_fk'],
    [
      2292,
      'integrity constraint (XXZP.EH_EXPENSES_REPORT_FK) violated - child record found',
      'eh_expenses_report_fk',
    ],
  ])('ORA-%s is INVALID_STATE with the constraint', (code, text, constraint) => {
    expect(mapOracleError(ora(code, text))).toMatchObject({
      code: 'INVALID_STATE',
      details: { constraint },
    });
  });

  it.each([
    [54, 'VERSION_CONFLICT'],
    [60, 'VERSION_CONFLICT'],
    [30006, 'VERSION_CONFLICT'],
    [20002, 'SOD_VIOLATION'],
    [20003, 'SOD_VIOLATION'],
    [20004, 'SOD_VIOLATION'],
    [20005, 'INVALID_STATE'],
    [20006, 'INVALID_STATE'],
  ])('ORA-%s is %s', (code, expected) => {
    expect(mapOracleError(ora(code)).code).toBe(expected);
  });

  it('leaves any other error alone (logged, answered as a 500)', () => {
    const error = ora(942);
    expect(mapOracleError(error)).toBe(error);
  });
});
