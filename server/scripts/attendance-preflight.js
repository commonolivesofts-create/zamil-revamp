// Attendance merge preflight (`npm run db:attendance-preflight`): read-only checks that the
// database the server points at (ORACLE_LOW_ALIAS) is ready for ATTENDANCE_MODULE_ENABLED.
// It runs only SELECT statements (every statement is checked before it is sent):
//   1. the XX_DIGI_* attendance tables (data/tables.js) exist and can be read, with the
//      ATTENDANCE_DB_SCHEMA prefix the module uses (SELECT 1 FROM <table> WHERE 1=0);
//   2. the write privileges the module needs on them (when another schema owns them);
//   3. the ADW tables of data/ebsSource.js: the XX_EBS_* mirror tables are WARN when missing (the
//      mirror is not built yet, decision D4-B), the ADW-owned contractor tables are FAIL;
//   4. every ATTENDANCE permission key (attendance.constants.js) in Security Administration.
// Exit code 0 when nothing fails; 1 when a check fails. Warnings never fail the run.
import { pathToFileURL } from 'node:url';
import oracledb from 'oracledb';
import { oracleErrorCode } from './lib/safeErrors.js';
import { attendanceTables } from '../src/modules/attendance/data/tables.js';
import { ebsSource } from '../src/modules/attendance/data/ebsSource.js';
import { MODULE_CODE, PERMISSIONS } from '../src/modules/attendance/attendance.constants.js';

/** ebsSource keys of tables ADW owns (written by the Contractors pages), not mirrored from EBS. */
export const ADW_OWNED = Object.freeze(['contractorInfo', 'conEmployeeInfo']);

/** XX_DIGI_* tables the module writes (cards, processing, payroll adjustments, setup CRUD). */
export const WRITTEN = Object.freeze([
  'attCard',
  'attSheet',
  'occasions',
  'timetable',
  'shift',
  'shiftDetail',
  'pyrlFileAdj',
]);
const WRITE_PRIVILEGES = Object.freeze(['INSERT', 'UPDATE', 'DELETE']);

/** Refuses anything but a single SELECT: this script must never change the database. */
export function assertReadOnly(sql) {
  const text = String(sql).trim();
  if (!/^SELECT\s/i.test(text) || text.includes(';')) {
    throw new Error('attendance preflight: only single SELECT statements are allowed');
  }
  return text;
}

function createReport(log) {
  const report = { failed: 0, warned: 0, passed: 0 };
  return Object.assign(report, {
    ok: (message) => {
      report.passed++;
      log(`  PASS  ${message}`);
    },
    warn: (message) => {
      report.warned++;
      log(`  WARN  ${message}`);
    },
    fail: (message) => {
      report.failed++;
      log(`  FAIL  ${message}`);
    },
    section: (title) => log(`\n${title}`),
    info: (message) => log(`        ${message}`),
  });
}

/** Error text without values: the Oracle code, else the error name. */
const reason = (error) => oracleErrorCode(error) ?? error?.name ?? 'Error';

/**
 * @param {{ execute: Function }} connection an open connection (LOW pool)
 * @param {{ schema?: string|null, log?: (line: string) => void }} [options]
 * @returns {Promise<{ failed: number, warned: number, passed: number }>}
 */
export async function runAttendancePreflight(
  connection,
  { schema = null, log = console.log } = {},
) {
  const report = createReport(log);
  const query = async (sql, binds = {}) => {
    const result = await connection.execute(assertReadOnly(sql), binds, {
      outFormat: oracledb.OUT_FORMAT_OBJECT,
    });
    return result?.rows ?? [];
  };
  /** Whether the table can be read; names come only from the module's own table maps. */
  const readable = async (table) => {
    try {
      await query(`SELECT 1 FROM ${table} WHERE 1=0`);
      return null;
    } catch (error) {
      return reason(error);
    }
  };

  const [{ U: user } = {}] = await query('SELECT USER AS u FROM dual');
  const owner = schema ? String(schema).trim().toUpperCase() : null;
  report.info(`connected as ${user}; ATTENDANCE_DB_SCHEMA=${owner ?? '(empty: own schema)'}`);

  report.section('1. Attendance tables (XX_DIGI_*)');
  const tables = attendanceTables(owner);
  let readableCount = 0;
  for (const [key, table] of Object.entries(tables)) {
    const problem = await readable(table);
    if (problem) report.fail(`${table} (${key}): not readable (${problem})`);
    else readableCount++;
  }
  if (readableCount) {
    report.ok(`${readableCount} of ${Object.keys(tables).length} tables readable`);
  }

  report.section('2. Write privileges on the XX_DIGI_* tables');
  if (!owner || owner === user) {
    report.ok('the tables are the server user\u2019s own: every privilege is implicit');
  } else {
    const names = WRITTEN.map((key) => tables[key].slice(owner.length + 1));
    const binds = Object.fromEntries(names.map((name, i) => [`t${i}`, name]));
    const list = names.map((_, i) => `:t${i}`).join(', ');
    const rows = await query(
      `SELECT table_name, privilege FROM all_tab_privs
        WHERE table_schema = :owner AND table_name IN (${list}) AND grantee IN (USER, 'PUBLIC')
       UNION
       SELECT table_name, privilege FROM role_tab_privs
        WHERE owner = :owner AND table_name IN (${list}) AND column_name IS NULL`,
      { owner, ...binds },
    );
    const held = new Map();
    for (const r of rows) {
      held.set(r.TABLE_NAME, (held.get(r.TABLE_NAME) ?? new Set()).add(r.PRIVILEGE));
    }
    let complete = 0;
    for (const name of names) {
      const missing = WRITE_PRIVILEGES.filter((p) => !held.get(name)?.has(p));
      if (missing.length) report.warn(`${name}: missing ${missing.join(', ')} (writes will fail)`);
      else complete++;
    }
    if (complete) report.ok(`${complete} of ${names.length} written tables fully granted`);
  }

  report.section('3. ADW tables for EBS data (ATTENDANCE_EBS_SOURCE=adw)');
  const { tables: mirror } = ebsSource('adw', owner);
  let mirrored = 0;
  let mirrorMissing = 0;
  for (const [key, table] of Object.entries(mirror)) {
    const problem = await readable(table);
    if (ADW_OWNED.includes(key)) {
      if (problem) report.fail(`${table} (${key}, ADW-owned contractor table): ${problem}`);
      else report.ok(`${table} readable (ADW-owned)`);
    } else if (problem) {
      mirrorMissing++;
      report.warn(`${table} (${key}, EBS mirror): ${problem}; mirror not built yet`);
    } else mirrored++;
  }
  if (mirrored) report.ok(`${mirrored} EBS mirror table(s) readable`);
  if (mirrorMissing) {
    report.info(
      `${mirrorMissing} mirror table(s) missing: Daily Attendance, the Manager View team and the EBS lookups stay on the standalone app`,
    );
  }

  report.section('4. Security Administration (ATTENDANCE permissions)');
  const rows = await query(
    `SELECT m.module_code || '.' || res.resource_code || ':' || p.action_code AS perm_key,
            CASE WHEN p.is_active = 1 AND res.is_active = 1 AND m.is_active = 1 THEN 1 ELSE 0 END AS active
       FROM xx_zrv_permissions p
       JOIN xx_zrv_resources res ON res.resource_id = p.resource_id
       JOIN xx_zrv_app_modules m ON m.module_id = res.module_id
      WHERE m.module_code = :moduleCode`,
    { moduleCode: MODULE_CODE },
  );
  const registered = new Map(rows.map((r) => [r.PERM_KEY, Number(r.ACTIVE) === 1]));
  const expected = Object.values(PERMISSIONS).map((p) => p.key);
  const missing = expected.filter((k) => !registered.has(k));
  const inactive = expected.filter((k) => registered.get(k) === false);
  if (missing.length) {
    report.fail(
      `permissions not registered: ${missing.join(', ')} (npm run db:rbac-register -- --target=TEST --module=ATTENDANCE)`,
    );
  }
  if (inactive.length) report.warn(`permissions inactive: ${inactive.join(', ')}`);
  if (!missing.length && !inactive.length) {
    report.ok(`${expected.length} ATTENDANCE permissions registered and active`);
  }

  return { failed: report.failed, warned: report.warned, passed: report.passed };
}

/** Summary line and exit code. */
export function summarize({ failed, warned, passed }) {
  return {
    line: `${failed ? 'NOT READY' : 'READY'}: ${passed} pass, ${warned} warning(s), ${failed} failure(s)`,
    exitCode: failed ? 1 : 0,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { config } = await import('../src/config/index.js');
  const { closeDatabase, createPool, POOLS, withConnection } =
    await import('../src/database/oracle.js');
  console.log(`Attendance preflight (read-only) on ${config.database.pools.LOW.alias}`);
  let result = { failed: 1, warned: 0, passed: 0 };
  try {
    await createPool(POOLS.LOW);
    result = await withConnection(POOLS.LOW, (connection) =>
      runAttendancePreflight(connection, { schema: config.attendance?.dbSchema ?? null }),
    );
  } catch (error) {
    console.log(`\n  FAIL  ${reason(error)}`);
  } finally {
    await closeDatabase();
  }
  const { line, exitCode } = summarize(result);
  console.log(`\n${line}`);
  process.exitCode = exitCode;
}
