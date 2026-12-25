// The Oracle data layer on SQLite, so its repositories run against a real SQL engine without a
// database server. The tables come from 01-migration.sql and the statements are the ones Oracle
// would get, translated here: only the constructs data/oracle/query.js and table.js generate are
// known, anything else fails.
//
// What this does not show: Oracle's own parser and optimizer, NLS and time zones, row locks (the
// transactions run one after the other), and the PL/SQL of the triggers (DB-02…DB-06 are rewritten
// below). scripts/expense-hub-contract.js covers those on TEST.
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { createOracleDataLayer } from '../../../src/modules/expense-hub/data/oracle/store.js';
import { ddlTables, migrationSql } from './ddl.js';

const oracleError = (errorNum, text) =>
  Object.assign(new Error(`ORA-${String(errorNum).padStart(5, '0')}: ${text}`), { errorNum });

// ─── DDL ────────────────────────────────────────────────────────────────────

function translateTable(name, { columns, body }) {
  let sql = body
    .replace(/GENERATED ALWAYS AS IDENTITY/, 'INTEGER PRIMARY KEY AUTOINCREMENT')
    .replace(/NUMBER(\([\d,]+\))?\s+INTEGER PRIMARY KEY/, 'INTEGER PRIMARY KEY')
    .replace(
      /VARCHAR2\((\d+) CHAR\)|CHAR\(1\)|CLOB|TIMESTAMP WITH TIME ZONE|\bDATE\b(?!,)/g,
      'TEXT',
    )
    .replace(/(?<!')NUMBER(\([\d,]+\))?/g, 'NUMERIC')
    .replace(/SYSTIMESTAMP/g, 'CURRENT_TIMESTAMP')
    .replace(/CHECK \((\w+) IS JSON\)/g, 'CHECK ($1 IS NULL OR json_valid($1))');
  if ([...columns.values()].some((c) => c.identity)) {
    sql = sql.replace(/\s*CONSTRAINT \w+ PRIMARY KEY \([^)]*\),?/, '');
  }
  return `CREATE TABLE ${name} (${sql.trim().replace(/,$/, '')})`;
}

const claimantOf = 'SELECT person_id FROM eh_reports WHERE report_id = new.report_id';
const statusOf = (row) =>
  `(SELECT status FROM eh_reports WHERE report_id = ${row}.report_id) <> 'DRAFT'`;
const TRIGGERS = [
  [20002, 'BEFORE INSERT ON eh_audit', `new.auditor_id = (${claimantOf})`],
  [20002, 'BEFORE UPDATE OF auditor_id, outcome ON eh_audit', `new.auditor_id = (${claimantOf})`],
  [
    20003,
    'BEFORE UPDATE OF approved_amount_sar ON eh_expenses',
    `new.approved_amount_sar <> old.approved_amount_sar AND old.report_id IS NOT NULL
     AND ${statusOf('old')} AND (new.updated_by IS NULL OR new.updated_by = new.person_id)`,
  ],
  ...['INSERT', 'UPDATE OF approver_id, disbursed_by'].map((event) => [
    20004,
    `BEFORE ${event} ON eh_advances`,
    'new.approver_id = new.person_id OR new.disbursed_by = new.person_id',
  ]),
  [20005, 'BEFORE UPDATE ON eh_report_history', '1'],
  [20005, 'BEFORE DELETE ON eh_report_history', '1'],
  [20005, 'BEFORE UPDATE ON eh_setup_history', '1'],
  [20005, 'BEFORE DELETE ON eh_setup_history', '1'],
  [
    20006,
    'BEFORE UPDATE ON eh_expenses',
    `(new.amount <> old.amount OR new.amount_sar <> old.amount_sar OR new.currency <> old.currency
      OR new.fx_rate <> old.fx_rate OR new.quantity IS NOT old.quantity
      OR new.type_id <> old.type_id OR new.expense_date <> old.expense_date
      OR new.report_id IS NOT old.report_id)
     AND (${statusOf('old')} OR (new.report_id IS NOT old.report_id AND ${statusOf('new')}))`,
  ],
];

function createSchema(db) {
  db.exec('PRAGMA foreign_keys = ON');
  db.function('REGEXP_LIKE', (value, pattern) => Number(new RegExp(pattern).test(value)));
  for (const [name, table] of ddlTables) db.exec(translateTable(name, table));
  for (const [statement] of migrationSql.matchAll(/^CREATE INDEX [^;]+/gm)) db.exec(statement);
  TRIGGERS.forEach(([code, event, when], i) =>
    db.exec(
      `CREATE TRIGGER t${i} ${event} FOR EACH ROW WHEN ${when}
       BEGIN SELECT RAISE(ABORT, 'ORA-${code}'); END`,
    ),
  );
}

// ─── Statements ─────────────────────────────────────────────────────────────

/** Money stays in halalas and dates stay text: SQLite has no exact decimals and no DATE type. */
const expressions = (sql) =>
  sql
    .replace(/TO_CHAR\(SYS_EXTRACT_UTC\((\w+)\), '[^']+'\)/g, '$1')
    .replace(/TO_CHAR\((\w+), 'YYYY-MM-DD'\)/g, '$1')
    .replace(/TO_DATE\((:\w+), 'YYYY-MM-DD'\)/g, '$1')
    .replace(/FROM_TZ\(TO_TIMESTAMP\((:\w+), '[^']+'\), 'UTC'\)/g, '$1')
    .replace(
      /TO_CHAR\((\w+), 'FM9+0D(0+)', '(?:[^']|'')+'\)/g,
      (_, column, zeros) =>
        `CASE WHEN ${column} IS NOT NULL THEN printf('%.${zeros.length}f', ${column}) END`,
    )
    .replace(/TO_NUMBER\((:\w+), '[^']+', '(?:[^']|'')+'\)/g, 'CAST($1 AS NUMERIC)')
    .replace(/(:\w+) \/ 100\b/g, '$1')
    .replace(/\b(\w+) \* 100\b/g, '$1');

function translate(sql) {
  const merge =
    /^MERGE INTO (\w+) t USING \(SELECT (.+) FROM dual\) s ON \((.+)\) WHEN MATCHED THEN UPDATE SET (.+) WHEN NOT MATCHED THEN INSERT \((.+)\) VALUES \((.+)\)$/.exec(
      sql,
    );
  if (merge) {
    const [, table, source, on, set, columns] = merge;
    const values = expressions(source).replace(/ AS \w+(?=, |$)/g, '');
    const keys = on.split(' AND ').map((c) => /^t\.(\w+) = s\.\1$/.exec(c)[1]);
    return (
      `INSERT INTO ${table} (${columns}) VALUES (${values}) ON CONFLICT (${keys.join(', ')}) ` +
      `DO UPDATE SET ${set.replace(/t\.(\w+) = s\.\1/g, '$1 = excluded.$1')}`
    );
  }
  return expressions(sql)
    .replace(/ FOR UPDATE WAIT \d+$/, '')
    .replace(/ FETCH FIRST (:\w+) ROWS ONLY$/, ' LIMIT $1')
    .replace(/ RETURNING (.+) INTO ([:\w, ]+)$/, (_, columns, names) => {
      const binds = names.split(', ');
      const list = columns.split(/, (?![^(]*\))/);
      return ` RETURNING ${list.map((c, i) => `${c} AS ${binds[i].slice(1)}`).join(', ')}`;
    })
    .replace(/ FROM dual$/i, '');
}

function toOracleError(error) {
  const { message } = error;
  const raised = /ORA-(\d+)/.exec(message);
  if (raised) return oracleError(Number(raised[1]), 'trigger');
  const check = /CHECK constraint failed: (\w+)/.exec(message);
  if (check) return oracleError(2290, `check constraint (ZR.${check[1].toUpperCase()}) violated`);
  const unique = /UNIQUE constraint failed: (.+)/.exec(message);
  if (unique) {
    const columns = unique[1].split(', ').map((c) => c.split('.'));
    const { body } = ddlTables.get(columns[0][0].toUpperCase());
    const list = columns.map((c) => c[1]).join(', ');
    const name = new RegExp(`CONSTRAINT (\\w+) (?:UNIQUE|PRIMARY KEY) \\(${list}\\)`).exec(body)[1];
    return oracleError(1, `unique constraint (ZR.${name.toUpperCase()}) violated`);
  }
  if (message.includes('FOREIGN KEY constraint failed')) {
    return oracleError(2291, 'integrity constraint (ZR.FK) violated - parent key not found');
  }
  if (message.includes('NOT NULL constraint failed')) return oracleError(1400, message);
  return error;
}

function bindsFor(sql, binds) {
  const out = {};
  for (const [name, bind] of Object.entries(binds)) {
    const isObject = bind !== null && typeof bind === 'object';
    if (isObject && 'dir' in bind) continue;
    const value = isObject ? bind.val : bind;
    assert.ok(value !== undefined && !Number.isNaN(value), `bind ${name}`);
    out[name] = value === '' ? null : value; // as Oracle stores it
  }
  const text = sql.replace(/ RETURNING .+$/, '');
  const used = new Set([...text.matchAll(/:(\w+)/g)].map((m) => m[1]));
  assert.deepEqual([...used].sort(), Object.keys(out).sort(), `binds of ${sql}`);
  return out;
}

/** `statements`: every Oracle statement as sent, with its binds. */
export function createSqliteOracle({ clock, schema = null } = {}) {
  const db = new DatabaseSync(':memory:');
  createSchema(db);
  const statements = [];
  const send = (oracleSql, bindSets) => {
    const text = schema ? oracleSql.replaceAll(`${schema}.EH_`, 'EH_') : oracleSql;
    const sql = translate(text);
    try {
      const statement = db.prepare(sql);
      if (/^SELECT/.test(sql)) return { rows: statement.all(bindsFor(sql, bindSets[0])) };
      if (/ RETURNING /.test(sql)) {
        const rows = statement.all(bindsFor(sql, bindSets[0]));
        const names = Object.keys(bindSets[0]).filter((n) => bindSets[0][n]?.dir !== undefined);
        const outBinds = Object.fromEntries(names.map((n) => [n, rows.map((row) => row[n])]));
        return { rowsAffected: rows.length, outBinds };
      }
      let rowsAffected = 0;
      for (const binds of bindSets)
        rowsAffected += Number(statement.run(bindsFor(sql, binds)).changes);
      return { rowsAffected };
    } catch (error) {
      if (error.code !== 'ERR_SQLITE_ERROR') throw error;
      throw toOracleError(error);
    }
  };
  /** Several writes sent as one PL/SQL block (database/writeBatch.js): all of them or none. */
  const block = (text, binds) => {
    const outBinds = {};
    db.exec('SAVEPOINT block');
    try {
      const body = text.slice('BEGIN\n'.length, -'\nEND;'.length);
      for (const [, sql, i] of body.matchAll(/([\s\S]+?);\n:n(\d+) := SQL%ROWCOUNT;(?:\n|$)/g)) {
        const prefix = `s${i}_`;
        const own = Object.entries(binds).filter(([name]) => name.startsWith(prefix));
        const statement = {
          sql: sql.replaceAll(`:${prefix}`, ':'),
          binds: Object.fromEntries(own.map(([name, bind]) => [name.slice(prefix.length), bind])),
        };
        statements.push({ ...statement, options: {} });
        const result = send(statement.sql, [statement.binds]);
        outBinds[`n${i}`] = result.rowsAffected;
        for (const [name, [value]] of Object.entries(result.outBinds ?? {})) {
          outBinds[prefix + name] = value ?? null;
        }
      }
      return { outBinds };
    } catch (error) {
      db.exec('ROLLBACK TO block');
      throw error;
    } finally {
      db.exec('RELEASE block');
    }
  };
  const connection = {
    async execute(sql, binds = {}, options = {}) {
      if (/^BEGIN\n/.test(sql)) return block(sql, binds);
      statements.push({ sql, binds, options });
      return send(sql, [binds]);
    },
    async executeMany(sql, rows, options = {}) {
      statements.push({ sql, binds: rows, options });
      return send(sql, rows);
    },
  };

  // One transaction at a time; reads wait for it, so they never see uncommitted rows.
  let queue = Promise.resolve();
  const inside = new AsyncLocalStorage();
  const exclusive = (fn) => {
    assert.ok(!inside.getStore(), 'a second connection was asked for inside a transaction or read');
    const next = queue.then(() => inside.run(true, fn));
    queue = next.catch(() => undefined);
    return next;
  };
  const calls = [];
  const pool = {
    withConnection: (name, fn) => exclusive(() => fn(connection)),
    withTransaction: (name, fn, options) =>
      exclusive(async () => {
        calls.push({ name, options });
        db.exec('BEGIN');
        try {
          const result = await fn(connection);
          db.exec('COMMIT');
          return result;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      }),
  };
  const data = createOracleDataLayer({ db: pool, schema, clock });
  return {
    data,
    statements,
    transactions: calls,
    db,
    connection,
    inTransaction: () => Boolean(inside.getStore()),
  };
}
