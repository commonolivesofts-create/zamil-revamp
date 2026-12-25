// Statements on one EH_* table inside one read() or transaction, and the generic repositories.
import oracledb from 'oracledb';
import { EhError } from '../../expenseHub.errors.js';
import { assertWritable } from '../memory/table.js';
import { mapOracleError } from './errors.js';
import {
  Query,
  canReturnRow,
  columnName,
  decodeRow,
  fetchInfoOf,
  mergeStatement,
  returningRow,
  selectList,
} from './query.js';

/** Longer than any ExpenseHub transaction, shorter than the pool's call timeout (30 s). */
export const LOCK_WAIT_SECONDS = 15;
/** Rows per executeMany round trip and keys per IN list (Oracle allows 1000). */
const CHUNK = 500;

const AUDIT_KEYS = ['createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'version'];

const definedOf = (row) => Object.entries(row).filter(([, v]) => v !== undefined);

function* chunks(items) {
  for (let i = 0; i < items.length; i += CHUNK) yield items.slice(i, i + CHUNK);
}

/** One connection's work: a transaction (writable) or a read. Closed when its function returns. */
export class OracleContext {
  closed = false;
  /** Read results by table and lookup; see OracleTable.lookup(). */
  cache = new Map();
  /** Version of each row when this transaction first read it. */
  seen = new Map();
  /**
   * Rows this transaction locked, as they are now, by table and key. Nobody else can change them
   * until it ends, so asking for one again needs no round trip.
   */
  locked = new Map();

  constructor({ connection, writable, prefix, now }) {
    this.connection = connection;
    this.writable = writable;
    this.prefix = prefix;
    this.now = now;
  }

  assertOpen() {
    if (this.closed) throw new Error('ExpenseHub repository used after its transaction ended');
  }

  async run(sql, binds, options = {}, method = 'execute') {
    this.assertOpen();
    try {
      return await this.connection[method](
        sql,
        binds,
        method === 'execute' ? { outFormat: oracledb.OUT_FORMAT_OBJECT, ...options } : options,
      );
    } catch (error) {
      throw mapOracleError(error);
    }
  }
}

export class OracleTable {
  constructor(ctx, def) {
    this.ctx = ctx;
    this.def = def;
    this.name = ctx.prefix + def.table;
  }

  column(prop) {
    return columnName(this.def, prop);
  }

  keyOf(key) {
    const { key: props } = this.def;
    return key !== null && typeof key === 'object' ? props.map((p) => key[p]) : [key];
  }

  whereKey(q, key) {
    const values = this.keyOf(key);
    return this.def.key.map((prop, i) => q.eq(prop, values[i])).join(' AND ');
  }

  orderBy(order) {
    return order
      .map((o) => (o.startsWith('-') ? `${this.column(o.slice(1))} DESC` : this.column(o)))
      .join(', ');
  }

  /**
   * @param {(q: Query) => string} [where]
   * @param {{ order?: string[], limit?: number, lock?: boolean }} [options] order: properties, '-'
   *   prefix for descending; lock: SELECT … FOR UPDATE until the transaction ends
   */
  async select(where, { order = this.def.key, limit, lock = false } = {}) {
    if (lock) this.assertWritable({ changed: null });
    const q = new Query(this.def);
    const condition = where?.(q);
    const sql =
      `SELECT ${selectList(this.def)} FROM ${this.name}` +
      (condition ? ` WHERE ${condition}` : '') +
      ` ORDER BY ${this.orderBy(order)}` +
      (limit === undefined ? '' : q.limit(limit)) +
      (lock ? ` FOR UPDATE WAIT ${LOCK_WAIT_SECONDS}` : '');
    const { rows } = await this.ctx.run(sql, q.binds, { fetchInfo: fetchInfoOf(this.def) });
    const out = rows.map((raw) => decodeRow(this.def, raw));
    if (this.ctx.writable && this.def.versioned) for (const row of out) this.see(row, lock);
    return out;
  }

  async one(where, options) {
    return (await this.select(where, { ...options, limit: options?.lock ? undefined : 1 }))[0];
  }

  /**
   * Rows whose `props` equal `values`, ordered by primary key. Calls made together become one IN
   * query, so mapping a list of rows does not cost a round trip per row. Outside a transaction (and
   * for reference tables always) repeated calls also reuse its result.
   */
  async lookup(props, values) {
    const { cache } = this.ctx;
    if (this.ctx.writable && !this.def.reference) {
      const scope = `${this.def.table}:${props.join()}`;
      const id = JSON.stringify(values.map(String));
      if (!cache.has(scope)) cache.set(scope, { waiting: null });
      const entry = cache.get(scope);
      entry.waiting ??= this.batch(entry, props);
      entry.waiting.keys.set(id, values);
      return structuredClone((await entry.waiting.rows).get(id) ?? []);
    }
    const scope = `${this.def.table}:${props.join()}`;
    if (!cache.has(scope)) cache.set(scope, { found: new Map(), waiting: null });
    const entry = cache.get(scope);
    const id = JSON.stringify(values.map(String));
    if (!entry.found.has(id)) {
      entry.waiting ??= this.batch(entry, props);
      entry.waiting.keys.set(id, values);
      const { rows } = entry.waiting;
      entry.found.set(
        id,
        rows.then((byKey) => byKey.get(id) ?? []),
      );
    }
    return structuredClone(await entry.found.get(id));
  }

  /** Collects the keys asked for in this turn of the event loop, then reads them together. */
  batch(entry, props) {
    const keys = new Map();
    const rows = new Promise((resolve) => {
      setImmediate(resolve);
    }).then(async () => {
      entry.waiting = null;
      const byKey = new Map();
      for (const part of chunks([...keys.values()])) {
        for (const row of await this.select((q) => q.inKeys(props, part))) {
          const id = JSON.stringify(props.map((p) => String(row[p])));
          byKey.set(id, [...(byKey.get(id) ?? []), row]);
        }
      }
      return byKey;
    });
    return { keys, rows };
  }

  /** The row with this primary key. */
  async find(key) {
    const values = this.keyOf(key);
    if (values.some((v) => v === null || v === undefined)) return undefined;
    const locked = this.ctx.locked.get(this.idOf(key));
    if (locked) return structuredClone(locked);
    return (await this.lookup(this.def.key, values))[0];
  }

  /** The row, locked until the transaction ends. */
  async lock(key) {
    const id = this.idOf(key);
    if (this.ctx.writable && this.ctx.locked.has(id)) {
      this.ctx.assertOpen();
      return structuredClone(this.ctx.locked.get(id));
    }
    const row = await this.one((q) => this.whereKey(q, key), { lock: true });
    if (row) this.ctx.locked.set(id, structuredClone(row));
    return row;
  }

  idOf(key) {
    return `${this.def.table}:${this.keyOf(key).join('|')}`;
  }

  all() {
    return this.select();
  }

  async count() {
    const { rows } = await this.ctx.run(`SELECT COUNT(*) AS "total" FROM ${this.name}`, {});
    return rows[0].total;
  }

  /** Inserts the given columns (others take their default) and returns the identity, if any. */
  async insert(row) {
    const { sql, binds, identity } = this.insertStatement(row);
    if (!identity) {
      await this.ctx.run(sql, binds);
      return undefined;
    }
    const { outBinds } = await this.ctx.run(
      `${sql} RETURNING ${this.column(identity)} INTO :newId`,
      {
        ...binds,
        newId: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      },
    );
    return outBinds.newId[0];
  }

  /** Inserts the row and returns it as the database has it. */
  async insertAndRead(row) {
    if (!canReturnRow(this.def, row)) {
      const id = await this.insert(row);
      return this.one((q) => this.whereKey(q, id ?? row));
    }
    const { sql, binds } = this.insertStatement(row);
    const returned = returningRow(this.def, row);
    const { outBinds } = await this.ctx.run(sql + returned.sql, { ...binds, ...returned.binds });
    const inserted = returned.row(outBinds);
    if (this.def.versioned) this.see(inserted, false);
    return inserted;
  }

  insertStatement(row) {
    this.assertWritable({ changed: null });
    const { identity } = this.def;
    const q = new Query(this.def);
    const fields = definedOf(row).filter(([prop, v]) => prop !== identity || v !== null);
    const names = fields.map(([prop]) => this.column(prop));
    const values = fields.map(([prop, v]) => q.value(prop, v));
    const sql = `INSERT INTO ${this.name} (${names.join(', ')}) VALUES (${values.join(', ')})`;
    return { sql, binds: q.binds, identity };
  }

  /** Writes the given columns; returns whether a row matched. `extra` adds a condition. */
  async set(key, patch, options = {}) {
    const statement = this.updateStatement(key, patch, options);
    if (!statement) return Boolean(await this.one((q) => this.whereKey(q, key)));
    return (await this.ctx.run(statement.sql, statement.binds)).rowsAffected > 0;
  }

  /** Writes the given columns and returns the row as it is now, or undefined if none matched. */
  async setAndRead(key, patch, options = {}) {
    if (!canReturnRow(this.def, patch)) {
      return (await this.set(key, patch, options))
        ? this.one((q) => this.whereKey(q, key))
        : undefined;
    }
    const { sql, binds } = this.updateStatement(key, patch, options);
    const returned = returningRow(this.def, patch);
    const { rowsAffected, outBinds } = await this.ctx.run(sql + returned.sql, {
      ...binds,
      ...returned.binds,
    });
    return rowsAffected > 0 ? returned.row(outBinds) : undefined;
  }

  /** Null when the patch changes nothing. */
  updateStatement(key, patch, { bump = false, extra } = {}) {
    this.assertWritable({ changed: this.idOf(key) });
    const q = new Query(this.def);
    const sets = definedOf(patch).map(([prop, v]) => `${this.column(prop)} = ${q.value(prop, v)}`);
    if (bump) sets.push(`${this.column('version')} = ${this.column('version')} + 1`);
    if (sets.length === 0) return null;
    const where = [this.whereKey(q, key), extra?.(q)].filter(Boolean).join(' AND ');
    return { sql: `UPDATE ${this.name} SET ${sets.join(', ')} WHERE ${where}`, binds: q.binds };
  }

  /** Refuses a primary key change and drops the key from the patch. */
  withoutKey(key, patch) {
    const values = this.keyOf(key).map(String);
    const rest = { ...patch };
    this.def.key.forEach((prop, i) => {
      if (rest[prop] !== undefined && String(rest[prop]) !== values[i]) {
        throw new EhError('INVALID_STATE', 'The primary key cannot change', {
          constraint: `${this.def.table.toLowerCase()}_pk`,
        });
      }
      delete rest[prop];
    });
    return rest;
  }

  async deleteWhere(where) {
    this.assertWritable();
    const q = new Query(this.def);
    const sql = `DELETE FROM ${this.name} WHERE ${where(q)}`;
    return (await this.ctx.run(sql, q.binds)).rowsAffected;
  }

  async remove(key, label) {
    if ((await this.deleteWhere((q) => this.whereKey(q, key))) === 0) {
      throw new EhError('NOT_FOUND', `${label} not found`, { key });
    }
  }

  /** Insert or replace by primary key, in bulk. */
  async merge(rows) {
    this.assertWritable();
    for (const part of chunks(rows)) {
      const { sql, binds, bindDefs } = mergeStatement(this.name, this.def, part);
      await this.ctx.run(sql, binds, { bindDefs }, 'executeMany');
    }
  }

  see(row, replace) {
    const id = this.idOf(Object.fromEntries(this.def.key.map((p) => [p, row[p]])));
    if (replace || !this.ctx.seen.has(id)) this.ctx.seen.set(id, row.version);
  }

  seenVersion(key) {
    return this.ctx.seen.get(this.idOf(key));
  }

  /**
   * Every write goes through here, so remembered reads of the table are dropped first. `changed`:
   * the one locked row it changes (null: none); by default any row of the table.
   */
  assertWritable({ changed } = {}) {
    assertWritable(this.ctx, this.def.table);
    const ofTable = (id) => id.startsWith(`${this.def.table}:`);
    const { cache, locked } = this.ctx;
    for (const id of [...cache.keys()].filter(ofTable)) cache.delete(id);
    if (changed) locked.delete(changed);
    else if (changed === undefined) {
      for (const id of [...locked.keys()].filter(ofTable)) locked.delete(id);
    }
  }
}

/** ExpenseHub-owned tables: audit columns and an optimistic lock. */
export class OracleEntityRepo {
  constructor(ctx, def, label) {
    this.ctx = ctx;
    this.label = label;
    this.table = new OracleTable(ctx, def);
  }

  async get(key) {
    return this.table.find(key);
  }

  async getForUpdate(key) {
    return this.table.lock(key);
  }

  async getOrThrow(key) {
    const row = await this.get(key);
    if (!row) throw this.notFound(key);
    return row;
  }

  async list() {
    return this.table.all();
  }

  async insert(row, { actorId }) {
    const now = this.ctx.now();
    return this.table.insertAndRead({
      ...row,
      createdAt: now,
      createdBy: actorId,
      updatedAt: now,
      updatedBy: actorId,
      version: 1,
    });
  }

  /**
   * Partial update. Without `expectedVersion` the row must still be as this transaction read it:
   * the memory store runs transactions one after the other, so services may rely on that.
   */
  async update(key, patch, opts) {
    const { table } = this;
    const fields = table.withoutKey(key, patch);
    for (const prop of AUDIT_KEYS) delete fields[prop];
    const expected = opts.expectedVersion ?? table.seenVersion(key);
    const wasLocked = this.ctx.locked.has(table.idOf(key));
    const updated = await table.setAndRead(
      key,
      { ...fields, updatedAt: this.ctx.now(), updatedBy: opts.actorId },
      { bump: true, extra: expected === undefined ? undefined : (q) => q.eq('version', expected) },
    );
    if (!updated) {
      const row = await table.one((q) => table.whereKey(q, key));
      if (!row) throw this.notFound(key);
      throw new EhError(
        'VERSION_CONFLICT',
        `${this.label} was changed by someone else. Reload and try again.`,
        { expected, actual: row.version },
      );
    }
    table.see(updated, true);
    if (wasLocked) this.ctx.locked.set(table.idOf(key), structuredClone(updated));
    return updated;
  }

  notFound(key) {
    return new EhError('NOT_FOUND', `${this.label} not found`, { key });
  }
}

/** Fusion mirrors: replaced by primary key, no history. */
export class OracleMirrorRepo {
  constructor(ctx, def) {
    this.table = new OracleTable(ctx, def);
  }

  async get(key) {
    return this.table.find(key);
  }

  async list() {
    return this.table.all();
  }

  async count() {
    return this.table.count();
  }

  async upsert(row) {
    await this.table.merge([row]);
    return structuredClone(row);
  }

  async upsertMany(rows) {
    await this.table.merge(rows);
  }
}

/** Tables without audit columns: the inserted row is returned as given, with its identity. */
export class OracleLogRepo {
  constructor(ctx, def, label) {
    this.ctx = ctx;
    this.label = label;
    this.table = new OracleTable(ctx, def);
  }

  async add(row) {
    const id = await this.table.insert(row);
    return { ...structuredClone(row), [this.table.def.identity]: id };
  }

  async patch(id, patch) {
    if (!(await this.table.set(id, this.table.withoutKey(id, patch)))) {
      throw new EhError('NOT_FOUND', `${this.label} not found`);
    }
    return this.table.one((q) => this.table.whereKey(q, id));
  }
}
