// The ExpenseHub migration, parsed just enough to compare names, types and value lists.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const DIR = path.resolve(
  import.meta.dirname,
  '../../../database-changes/20261224_expensehub_tables',
);
const read = (file) =>
  readFileSync(path.join(DIR, file), 'utf8')
    .replaceAll('\r\n', '\n')
    // Comments, but not a '--' inside a string (there is none in these files).
    .replace(/--[^\n]*/g, '');

export const migrationSql = read('01-migration.sql');
export const rollbackSql = read('02-rollback.sql');

/** Table name → { columns: Map(name → { type, notNull, identity, hasDefault }), body }. Upper-case names. */
export const ddlTables = new Map(
  [...migrationSql.matchAll(/^CREATE TABLE (\w+) \(\s*\n([\s\S]*?)^\);/gm)].map(
    ([, name, body]) => {
      const columns = new Map();
      for (const line of body.split('\n')) {
        const match = /^ {2}([a-z]\w*)\s+((?:VARCHAR2|NUMBER|CHAR|DATE|TIMESTAMP|CLOB)\b.*)$/.exec(
          line,
        );
        if (!match) continue;
        const [, column, rest] = match;
        columns.set(column.toUpperCase(), {
          type: /^[A-Z0-9]+/.exec(rest)[0],
          precision: /^NUMBER\((\d+)(?:,(\d+))?\)/.exec(rest)?.slice(1).map(Number),
          notNull: /NOT NULL|AS IDENTITY/.test(rest),
          identity: /AS IDENTITY/.test(rest),
          hasDefault: /\bDEFAULT\b/.test(rest),
        });
      }
      return [name.toUpperCase(), { columns, body }];
    },
  ),
);

const listOf = (text) => text.split(',').map((c) => c.trim().toUpperCase());

/** Leading columns served by an index of the table: plain indexes, primary and unique keys. */
export function indexedColumns(table) {
  const { body } = ddlTables.get(table);
  const keys = [...body.matchAll(/(?:PRIMARY KEY|UNIQUE) \(([^)]*)\)/g)].map((m) => listOf(m[1]));
  const indexes = [...migrationSql.matchAll(/CREATE INDEX \w+ ON (\w+) \(([^)]*)\)/g)]
    .filter((m) => m[1].toUpperCase() === table)
    .map((m) => listOf(m[2]));
  return [...keys, ...indexes];
}

export const foreignKeys = [...ddlTables].flatMap(([table, { body }]) =>
  [...body.matchAll(/FOREIGN KEY \((\w+)\) REFERENCES (\w+) \((\w+)\)/g)].map((m) => ({
    table,
    column: m[1].toUpperCase(),
    parent: m[2].toUpperCase(),
    parentColumn: m[3].toUpperCase(),
  })),
);

/** The values of a `CHECK (column IN (…))` constraint. */
export function checkList(constraint) {
  const match = new RegExp(`CONSTRAINT ${constraint} CHECK \\(\\w+ IN \\(([^)]*)\\)\\)`, 'i').exec(
    migrationSql,
  );
  if (!match) throw new Error(`CHECK constraint ${constraint} not found in 01-migration.sql`);
  return match[1].split(',').map((v) => v.trim().replace(/^'|'$/g, ''));
}
