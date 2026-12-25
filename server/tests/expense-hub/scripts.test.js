// The operator scripts: the read-only preflight, the TEST guards and the setup load.
import { describe, expect, it } from './support/spec.js';
import { ddlTables, migrationSql } from './support/ddl.js';
import { createSqliteOracle } from './support/sqlite-oracle.js';
import {
  HUB_ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  zamilRoleCode,
} from '../../src/modules/expense-hub/shared/index.js';
import { SETUP_ROWS, seedLiveSetup } from '../../src/modules/expense-hub/data/seed/live.js';
import {
  TRIGGERS,
  assertReadOnly,
  runExpenseHubPreflight,
  summarize,
} from '../../scripts/expense-hub-preflight.js';
import { describeSetup, planSeed } from '../../scripts/expense-hub-seed-setup.js';
import { assertTestDatabase, parseTestTarget } from '../../scripts/lib/testTarget.js';

const COLUMNS = [...ddlTables].flatMap(([table, { columns }]) =>
  [...columns].map(([name, c]) => ({
    TABLE_NAME: table,
    COLUMN_NAME: name,
    NULLABLE: c.notNull ? 'N' : 'Y',
    HAS_DEFAULT: 'N',
  })),
);
const ROLES = HUB_ROLES.flatMap((role) =>
  ROLE_PERMISSIONS[role].map((key) => ({
    ROLE_CODE: zamilRoleCode(role),
    IS_ACTIVE: 1,
    PERM_KEY: key,
  })),
);

function fakeConnection({
  missing = [],
  columns = COLUMNS,
  triggers,
  grants = [],
  total = 5,
  roles = ROLES,
} = {}) {
  const statements = [];
  return {
    statements,
    async execute(sql, binds) {
      statements.push({ sql, binds });
      if (/FROM dual/.test(sql)) return { rows: [{ U: 'XXZP' }] };
      const probe = /^SELECT 1 FROM (?:\w+\.)?(\w+) WHERE 1=0$/.exec(sql);
      if (probe) {
        if (missing === 'all' || missing.includes(probe[1])) {
          throw Object.assign(new Error('ORA-00942: table or view does not exist'), {
            errorNum: 942,
          });
        }
        return { rows: [] };
      }
      if (/all_tab_columns/.test(sql)) return { rows: columns };
      if (/all_triggers/.test(sql)) {
        const names = triggers ?? TRIGGERS;
        return {
          rows: names.map((n) => ({ TRIGGER_NAME: n, STATUS: 'ENABLED', VALIDITY: 'VALID' })),
        };
      }
      if (/all_tab_privs/.test(sql)) return { rows: grants };
      if (/COUNT\(\*\)/.test(sql)) return { rows: [{ TOTAL: total }] };
      if (/xx_zrv_roles/.test(sql)) return { rows: roles };
      if (/xx_zrv_permissions/.test(sql)) {
        return { rows: Object.values(PERMISSIONS).map((key) => ({ PERM_KEY: key, ACTIVE: 1 })) };
      }
      throw new Error(`unexpected statement: ${sql}`);
    },
  };
}

const preflight = async (connection, options) => {
  const lines = [];
  const result = await runExpenseHubPreflight(connection, {
    log: (l) => lines.push(l),
    ...options,
  });
  return { result, text: lines.join('\n') };
};

describe('expense-hub preflight', () => {
  it('passes on the migrated and loaded database, with SELECT statements only', async () => {
    const connection = fakeConnection();
    const { result } = await preflight(connection);
    expect([result.failed, result.warned]).toEqual([0, 0]);
    expect(summarize(result).exitCode).toBe(0);
    for (const { sql } of connection.statements) expect(sql).toMatch(/^SELECT\s/);
  });

  it('checks the triggers the migration creates', () => {
    const created = [...migrationSql.matchAll(/CREATE OR REPLACE TRIGGER (\w+)/g)];
    expect(created.map((m) => m[1].toUpperCase()).sort()).toEqual([...TRIGGERS].sort());
  });

  it('says once that the migration has not run', async () => {
    const { result, text } = await preflight(fakeConnection({ missing: 'all' }));
    expect(result.failed).toBe(1);
    expect(text).toMatch(/none of the 29 tables exists \(XXZP\): run database-changes/);
  });

  it('names a missing table, column and trigger', async () => {
    const { result, text } = await preflight(
      fakeConnection({
        missing: ['EH_LOCKS'],
        columns: COLUMNS.filter((c) => c.COLUMN_NAME !== 'PURPOSE'),
        triggers: TRIGGERS.slice(1),
      }),
    );
    expect(text).toMatch(/EH_LOCKS: not readable \(ORA-00942\)/);
    expect(text).toMatch(/EH_REPORTS: missing PURPOSE/);
    expect(text).toMatch(/EH_APPROVAL_STEPS_SOD_TRG: missing/);
    expect(result.failed).toBe(4); // EH_ADVANCES has a PURPOSE too
  });

  it('checks the grants when another schema owns the tables', async () => {
    const connection = fakeConnection();
    const { result, text } = await preflight(connection, { schema: 'eh_owner' });
    expect(text).toMatch(/EH_REPORTS: missing INSERT, UPDATE, DELETE/);
    expect(result.failed).toBe(29);
    expect(connection.statements.some((s) => s.sql.includes('FROM EH_OWNER.EH_REPORTS'))).toBe(
      true,
    );
  });

  it('warns about empty setup tables and different role grants, fails without the roles', async () => {
    const empty = await preflight(fakeConnection({ total: 0, roles: ROLES.slice(1) }));
    expect(empty.result.warned).toBe(5);
    expect(empty.text).toMatch(/role EXPENSE_HUB_USER is missing/);
    const fewer = await preflight(fakeConnection({ roles: ROLES.slice(0, -1) }));
    expect(fewer.text).toMatch(/role EXPENSE_HUB_ADMIN: not granted EXPENSE_HUB.INTEGRATIONS:RUN/);
  });

  it('refuses anything but a single SELECT', () => {
    for (const sql of [
      'DELETE FROM x',
      'SELECT 1 FROM x; DROP TABLE x',
      'SELECT 1 FROM x FOR UPDATE',
    ]) {
      expect(() => assertReadOnly(sql)).toThrow(/only single SELECT/);
    }
  });
});

describe('scripts that write', () => {
  const live = { dataMode: 'oracle', fusion: { mode: 'live' } };
  const mock = { dataMode: 'oracle', fusion: { mode: 'mock' } };

  it('need --target=TEST and know their arguments', () => {
    for (const argv of [[], ['--target=PROD'], ['--target=test'], ['--target=TEST', '--force']]) {
      expect(() => parseTestTarget(argv, ['--apply'])).toThrow(/required|unknown argument/);
    }
    expect(parseTestTarget(['--target=TEST', '--apply'], ['--apply']).has('--apply')).toBe(true);
  });

  it('refuse any database that is not TEST, and production', async () => {
    const connection = (name) => ({ execute: async () => ({ rows: [[name]] }) });
    await expect(assertTestDatabase(connection('G1_ZPADWPROD'), 'development')).rejects.toThrow(
      /is not TEST/,
    );
    await expect(
      assertTestDatabase(connection('G480281AE328134_ZPADWTEST'), 'production'),
    ).rejects.toThrow(/NODE_ENV is production/);
    expect(await assertTestDatabase(connection('G480281AE328134_ZPADWTEST'), 'test')).toBe(
      'G480281AE328134_ZPADWTEST',
    );
  });

  it('the seed is a dry run by default and never imports the mock people', () => {
    expect(planSeed(['--target=TEST'], mock)).toEqual({ apply: false, withFusion: false });
    expect(() => planSeed(['--target=TEST', '--apply', '--with-fusion'], mock)).toThrow(/live/);
    expect(planSeed(['--target=TEST', '--apply', '--with-fusion'], live)).toEqual({
      apply: true,
      withFusion: true,
    });
    expect(() => planSeed(['--target=TEST'], { ...mock, dataMode: 'memory' })).toThrow(/oracle/);
  });

  it('the setup loads into the tables of the migration, once', async () => {
    const { data } = createSqliteOracle();
    const count = SETUP_ROWS.systemOptions.length;
    expect((await describeSetup(data))[0]).toBe(`systemOptions: 0 rows, ${count} to add`);
    await seedLiveSetup(data);
    await seedLiveSetup(data);
    expect((await describeSetup(data))[0]).toBe(`systemOptions: ${count} rows`);
  });
});
