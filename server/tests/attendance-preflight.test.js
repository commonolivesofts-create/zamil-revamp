import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertReadOnly,
  runAttendancePreflight,
  summarize,
} from '../scripts/attendance-preflight.js';
import { PERMISSIONS } from '../src/modules/attendance/attendance.constants.js';

const ALL_KEYS = Object.values(PERMISSIONS).map((p) => p.key);
const missingTable = () =>
  Object.assign(new Error('ORA-00942: table or view does not exist'), {
    errorNum: 942,
  });

/**
 * Fake connection: records every statement; `missing` names tables whose probe fails, `perms` is
 * the registered permission rows, `grants` the privilege rows.
 */
function fakeConnection({ user = 'XXZP', missing = [], perms, grants = [] } = {}) {
  const statements = [];
  return {
    statements,
    async execute(sql, binds) {
      statements.push({ sql, binds });
      if (/FROM dual/i.test(sql)) return { rows: [{ U: user }] };
      const probe = /^SELECT 1 FROM (\S+) WHERE 1=0$/.exec(sql);
      if (probe) {
        if (missing.some((name) => probe[1].endsWith(name))) throw missingTable();
        return { rows: [] };
      }
      if (/xx_zrv_permissions/.test(sql)) {
        return { rows: perms ?? ALL_KEYS.map((key) => ({ PERM_KEY: key, ACTIVE: 1 })) };
      }
      if (/all_tab_privs/.test(sql)) return { rows: grants };
      throw new Error(`unexpected statement: ${sql}`);
    },
  };
}

const run = async (connection, options = {}) => {
  const lines = [];
  const result = await runAttendancePreflight(connection, {
    log: (line) => lines.push(line),
    ...options,
  });
  return { result, text: lines.join('\n') };
};

describe('attendance preflight', () => {
  it('sends only SELECT statements and probes every table with WHERE 1=0', async () => {
    const connection = fakeConnection();
    await run(connection);
    assert.ok(connection.statements.length > 0);
    for (const { sql } of connection.statements) assert.match(sql.trim(), /^SELECT\s/i);
    const probes = connection.statements.filter((s) => / WHERE 1=0$/.test(s.sql));
    assert.equal(probes.length, 9 + 10, '9 XX_DIGI_* tables and 10 ADW tables for EBS data');
  });

  it('passes when everything is there (own schema)', async () => {
    const { result, text } = await run(fakeConnection());
    assert.deepEqual(summarize(result), {
      line: `READY: ${result.passed} pass, 0 warning(s), 0 failure(s)`,
      exitCode: 0,
    });
    assert.match(text, /9 of 9 tables readable/);
    assert.match(text, new RegExp(`${ALL_KEYS.length} ATTENDANCE permissions registered`));
  });

  it('prefixes the configured schema and checks write grants for another owner', async () => {
    const connection = fakeConnection({ user: 'APP_USER' });
    const { result, text } = await run(connection, { schema: 'xxzp' });
    const probes = connection.statements.filter((s) => / WHERE 1=0$/.test(s.sql));
    assert.ok(probes.every((s) => s.sql.startsWith('SELECT 1 FROM XXZP.')));
    const grants = connection.statements.find((s) => /all_tab_privs/.test(s.sql));
    assert.equal(grants.binds.owner, 'XXZP');
    assert.ok(Object.values(grants.binds).includes('XX_DIGI_ATT_ATT_SHEET'));
    assert.match(text, /XX_DIGI_ATT_ATT_SHEET: missing INSERT, UPDATE, DELETE/);
    assert.equal(result.failed, 0, 'missing write grants warn');
  });

  it('warns for missing EBS mirror tables, fails for missing contractor tables', async () => {
    const { result, text } = await run(
      fakeConnection({ missing: ['XX_EBS_ICLOCK_TRANSACTION', 'XX_EBS_PER_PEOPLE_X'] }),
    );
    assert.equal(result.failed, 0);
    assert.equal(result.warned, 2);
    assert.match(text, /WARN {2}XX_EBS_ICLOCK_TRANSACTION .*ORA-00942/);

    const contractors = await run(fakeConnection({ missing: ['XX_CON_EMPLOYEE_INFO'] }));
    assert.equal(contractors.result.failed, 1);
    assert.match(contractors.text, /FAIL {2}XX_CON_EMPLOYEE_INFO/);
    assert.equal(summarize(contractors.result).exitCode, 1);
  });

  it('fails for a missing XX_DIGI_* table', async () => {
    const { result, text } = await run(fakeConnection({ missing: ['XX_DIGI_SHIFT_PR_DTL'] }));
    assert.equal(result.failed, 1);
    assert.match(text, /FAIL {2}XX_DIGI_SHIFT_PR_DTL \(shiftDetail\): not readable \(ORA-00942\)/);
    assert.match(text, /8 of 9 tables readable/);
  });

  it('fails for unregistered keys and warns for inactive ones', async () => {
    const perms = ALL_KEYS.slice(2).map((key, i) => ({ PERM_KEY: key, ACTIVE: i === 0 ? 0 : 1 }));
    const { result, text } = await run(fakeConnection({ perms }));
    assert.equal(result.failed, 1);
    assert.equal(result.warned, 1);
    assert.match(text, new RegExp(`not registered: ${ALL_KEYS[0]}, ${ALL_KEYS[1]} `));
    assert.match(text, new RegExp(`inactive: ${ALL_KEYS[2].replace('.', '\\.')}`));
  });

  it('refuses anything but a single SELECT', () => {
    for (const sql of [
      'DELETE FROM x',
      'UPDATE x SET a = 1',
      'INSERT INTO x VALUES (1)',
      'DROP TABLE x',
      'SELECT 1 FROM dual; DELETE FROM x',
      'BEGIN NULL; END;',
    ]) {
      assert.throws(() => assertReadOnly(sql), /only single SELECT/, sql);
    }
    assert.equal(assertReadOnly('  SELECT 1 FROM dual '), 'SELECT 1 FROM dual');
  });
});
