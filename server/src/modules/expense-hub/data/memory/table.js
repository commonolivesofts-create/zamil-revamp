// One memory table: primary key, identity column, unique keys and CHECK rules emulated the
// way Oracle would enforce them, so the services behave the same on both stores.
import { EhError } from '../../expenseHub.errors.js';

/** Composite key helper: key(a, b) → "a|b". */
export const key = (...parts) => parts.map((p) => String(p)).join('|');

export function assertWritable(ctx, what) {
  if (!ctx.writable) throw new Error(`Write to ${what} outside withTransaction()`);
}

/** Counter stored in the transaction's state, so it rolls back with it. */
export function nextSequence(ctx, name) {
  assertWritable(ctx, `sequence ${name}`);
  const next = (ctx.state.sequences[name] ?? 0) + 1;
  ctx.state.sequences[name] = next;
  return next;
}

export class MemoryTable {
  ctx;
  def;
  constructor(ctx, def) {
    this.ctx = ctx;
    this.def = def;
  }

  get rows() {
    return this.ctx.state.tables[this.def.name];
  }

  get(rowKey) {
    const row = Object.hasOwn(this.rows, rowKey) ? this.rows[rowKey] : undefined;
    return row === undefined ? undefined : structuredClone(row);
  }

  has(rowKey) {
    return Object.hasOwn(this.rows, rowKey);
  }

  all() {
    return Object.values(this.rows).map((row) => structuredClone(row));
  }

  filter(predicate) {
    return Object.values(this.rows)
      .filter(predicate)
      .map((row) => structuredClone(row));
  }

  find(predicate) {
    const row = Object.values(this.rows).find(predicate);
    return row === undefined ? undefined : structuredClone(row);
  }

  count() {
    return Object.keys(this.rows).length;
  }

  insert(input) {
    this.assertWritable();
    const row = structuredClone(input);
    const fields = row;
    const identity = this.def.identity;
    if (identity && (fields[identity] === undefined || fields[identity] === null)) {
      fields[identity] = nextSequence(this.ctx, `identity:${this.def.name}`);
    }
    const rowKey = this.def.key(row);
    if (this.has(rowKey)) {
      throw this.constraintError(`${this.def.name}_pk`, `Duplicate key ${rowKey}`);
    }
    this.checkConstraints(row, undefined);
    this.rows[rowKey] = row;
    return structuredClone(row);
  }

  replace(rowKey, next) {
    this.assertWritable();
    if (!this.has(rowKey)) throw new EhError('NOT_FOUND', `${this.def.name} ${rowKey} not found`);
    if (this.def.key(next) !== rowKey) {
      throw this.constraintError(`${this.def.name}_pk`, 'The primary key cannot change');
    }
    this.checkConstraints(next, rowKey);
    this.rows[rowKey] = structuredClone(next);
    return structuredClone(next);
  }

  remove(rowKey) {
    this.assertWritable();
    if (!this.has(rowKey)) throw new EhError('NOT_FOUND', `${this.def.name} ${rowKey} not found`);
    delete this.rows[rowKey];
  }

  checkConstraints(row, selfKey) {
    for (const check of this.def.checks ?? []) {
      if (!check.test(row)) throw this.constraintError(check.name, `Check ${check.name} failed`);
    }
    for (const unique of this.def.unique ?? []) {
      const value = unique.key(row);
      if (value === null) continue;
      for (const [otherKey, other] of Object.entries(this.rows)) {
        if (otherKey !== selfKey && unique.key(other) === value) {
          throw this.constraintError(unique.name, `Duplicate value for ${unique.name}`);
        }
      }
    }
  }

  constraintError(constraint, message) {
    return new EhError('INVALID_STATE', message, { constraint: constraint.toLowerCase() });
  }

  assertWritable() {
    assertWritable(this.ctx, this.def.name);
  }
}
