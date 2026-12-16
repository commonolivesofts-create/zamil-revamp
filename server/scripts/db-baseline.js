// Read-only TEST baseline capture and comparison (`npm run db:baseline`, `npm run db:baseline:compare`).
//
// The security control "backup and restore" needs evidence that TEST returns to a known state after
// a live test or a restore. This script records row counts (and the highest identifier where one
// exists) for the tables the live HR checks touch. It never reads row contents, never writes, and
// refuses to run against anything but the TEST database.
//
// Usage:
//   npm run db:baseline                      capture to server/.db-baseline/<timestamp>.json
//   npm run db:baseline -- --out before.json capture to a chosen file
//   npm run db:baseline:compare -- before.json
//                                             capture again and compare with before.json
//
// Keep the files outside Git; they reveal only table names and counts.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import oracledb from 'oracledb';
import { config } from '../src/config/index.js';
import { closeDatabase, createPool, POOLS, withConnection } from '../src/database/oracle.js';

const TEST_DB_NAME = 'G480281AE328134_ZPADWTEST';
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DIR = path.join(SCRIPT_DIR, '..', '.db-baseline');

// Header and line tables written by the live HR checks (docs/testing/hrms-recruitment-audit.md).
// An identifier column is included only where the table has a stable one; otherwise count only.
const TABLES = [
  { name: 'XXZPI_PER_REQUISITIONS_ALL', id: 'REQUISITION_ID' },
  { name: 'XXZP_ALL_ATTACHMENTS', id: 'HEADER_ID' },
  { name: 'XXZP_INTERVW_ASSESMNT_HEADER_T', id: 'HEADER_ID' },
  { name: 'XXZP_INTERVIEW_EVAL_T' },
  { name: 'XXZP_PAF_PROBATION_HEADER', id: 'HEADER_ID' },
  { name: 'XXZP_PAF_PROBATION_LINES', id: 'LINE_ID' },
  { name: 'XXZP_NEW_HIRETRAINING_SS_HDR_T', id: 'HEADER_ID' },
  { name: 'XXZP_NEW_HIRETRAIN_PROD_HDR_T', id: 'HEADER_ID' },
  { name: 'XXZP_NEW_HIRETRAIN_SS_LINE_T', id: 'DEP_LINE_ID' },
  { name: 'XXZP_NEW_HIRETRA_PROD_LINES_T', id: 'DEP_LINE_ID' },
  { name: 'XXZP_EMPLOYMENT_OFFER_HEADER_T', id: 'HEADER_ID' },
  { name: 'XXZP_EMPLOYMENT_OFFER_LINES_T' },
];

function fail(message) {
  console.error(`Refusing to run: ${message}`);
  process.exit(2);
}

function parseArgs(argv) {
  const [first, ...tail] = argv;
  const mode = first === 'capture' || first === 'compare' ? first : 'capture';
  const rest = mode === first ? tail : argv;
  let before = null;
  let out = null;
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === '--out') {
      out = rest[index + 1];
      if (!out) fail('--out needs a file path.');
      index += 1;
    } else if (!arg.startsWith('--') && !before) before = arg;
  }
  if (mode === 'compare' && !before) fail('compare needs the baseline file to compare against.');
  return { mode, before, out };
}

function defaultOut() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return path.join(DEFAULT_DIR, `baseline-${stamp}.json`);
}

async function guardDatabase() {
  if (config.env === 'production') fail('NODE_ENV is production.');
  await createPool(POOLS.LOW);
  const identity = await withConnection(POOLS.LOW, async (connection) => {
    const { rows } = await connection.execute(
      `SELECT SYS_CONTEXT('USERENV', 'DB_NAME'), SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA') FROM DUAL`,
    );
    return { dbName: rows[0][0], schema: rows[0][1] };
  });
  if (identity.dbName !== TEST_DB_NAME)
    fail(`the database is not TEST (DB_NAME ${identity.dbName}).`);
  return identity;
}

async function capture(identity) {
  const tables = await withConnection(POOLS.LOW, async (connection) => {
    const results = [];
    for (const table of TABLES) {
      const projection = table.id
        ? `COUNT(*) AS ROWS, MAX(${table.id}) AS MAX_ID`
        : 'COUNT(*) AS ROWS';
      const { rows } = await connection.execute(
        `SELECT ${projection} FROM XXZP.${table.name}`,
        {},
        { outFormat: oracledb.OUT_FORMAT_OBJECT },
      );
      results.push({
        name: table.name,
        rows: Number(rows[0].ROWS),
        ...(table.id ? { maxId: rows[0].MAX_ID === null ? null : String(rows[0].MAX_ID) } : {}),
      });
    }
    return results;
  });
  return {
    capturedAt: new Date().toISOString(),
    database: { dbName: identity.dbName, schema: identity.schema },
    tables,
  };
}

function printCapture(snapshot, file) {
  console.log(`Database: ${snapshot.database.dbName} (schema ${snapshot.database.schema})`);
  console.log(`Captured: ${snapshot.capturedAt}`);
  for (const table of snapshot.tables) {
    console.log(
      `  ${table.name}: ${table.rows} rows${'maxId' in table ? `, max id ${table.maxId ?? 'none'}` : ''}`,
    );
  }
  console.log(`Saved: ${file}`);
}

function compare(before, after) {
  const rows = [];
  const beforeByName = new Map(before.tables.map((table) => [table.name, table]));
  for (const table of after.tables) {
    const previous = beforeByName.get(table.name);
    if (!previous) {
      rows.push({ name: table.name, before: 'missing', after: table.rows, same: false });
      continue;
    }
    const sameRows = previous.rows === table.rows;
    const sameMax = !('maxId' in table) || previous.maxId === table.maxId;
    rows.push({
      name: table.name,
      before: `${previous.rows}/${previous.maxId ?? '-'}`,
      after: `${table.rows}/${table.maxId ?? '-'}`,
      same: sameRows && sameMax,
    });
  }
  console.log(`Before: ${before.capturedAt}`);
  console.log(`After:  ${after.capturedAt}`);
  for (const row of rows) {
    console.log(
      `  [${row.same ? 'PASS' : 'FAIL'}] ${row.name}: before ${row.before}, after ${row.after}`,
    );
  }
  const failed = rows.filter((row) => !row.same);
  console.log(
    `\nResult: ${failed.length ? 'FAIL' : 'PASS'} (${rows.length - failed.length}/${rows.length} tables unchanged)`,
  );
  return failed.length === 0;
}

async function readBaseline(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    fail(`cannot read the baseline file ${file}: ${error.message.split('\n')[0]}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const identity = await guardDatabase();
  if (args.mode === 'capture') {
    const snapshot = await capture(identity);
    const file = path.resolve(args.out ?? defaultOut());
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `${JSON.stringify(snapshot, null, 2)}\n`);
    printCapture(snapshot, file);
    return;
  }

  const before = await readBaseline(path.resolve(args.before));
  if (before.database?.dbName !== identity.dbName) {
    fail(`the baseline was captured on ${before.database?.dbName}, not ${identity.dbName}.`);
  }
  const after = await capture(identity);
  const file = path.resolve(args.out ?? defaultOut());
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(after, null, 2)}\n`);
  console.log(`After snapshot saved: ${file}`);
  const passed = compare(before, after);
  process.exitCode = passed ? 0 : 1;
}

try {
  await main();
} finally {
  await closeDatabase();
}
