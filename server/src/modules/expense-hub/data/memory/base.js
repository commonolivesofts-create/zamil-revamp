// Generic memory repositories for ExpenseHub-owned (audit columns + version) and mirror tables.
import { EhError } from '../../expenseHub.errors.js';
import { MemoryTable } from './table.js';

function withoutUndefined(patch) {
  return Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
}

export class MemoryEntityRepo {
  ctx;
  toKey;
  label;
  table;

  constructor(ctx, def, toKey, label) {
    this.ctx = ctx;
    this.toKey = toKey;
    this.label = label;
    this.table = new MemoryTable(ctx, def);
  }

  async get(key) {
    return this.table.get(this.toKey(key));
  }

  /** Oracle: SELECT … FOR UPDATE. Transactions already run one after the other here. */
  async getForUpdate(key) {
    this.table.assertWritable();
    return this.get(key);
  }

  async getOrThrow(key) {
    const row = await this.get(key);
    if (!row) throw new EhError('NOT_FOUND', `${this.label} not found`, { key });
    return row;
  }

  async list() {
    return this.table.all();
  }

  async insert(row, { actorId }) {
    const now = this.ctx.now();
    return this.table.insert({
      ...row,
      createdAt: now,
      createdBy: actorId,
      updatedAt: now,
      updatedBy: actorId,
      version: 1,
    });
  }

  async update(key, patch, opts) {
    const rowKey = this.toKey(key);
    const current = this.table.get(rowKey);
    if (!current) throw new EhError('NOT_FOUND', `${this.label} not found`, { key });
    if (opts.expectedVersion !== undefined && current.version !== opts.expectedVersion) {
      throw new EhError(
        'VERSION_CONFLICT',
        `${this.label} was changed by someone else. Reload and try again.`,
        { expected: opts.expectedVersion, actual: current.version },
      );
    }
    const next = {
      ...current,
      ...withoutUndefined(patch),
      createdAt: current.createdAt,
      createdBy: current.createdBy,
      updatedAt: this.ctx.now(),
      updatedBy: opts.actorId,
      version: current.version + 1,
    };
    return this.table.replace(rowKey, next);
  }
}

export class MemoryMirrorRepo {
  ctx;
  def;
  toKey;
  table;

  constructor(ctx, def, toKey) {
    this.ctx = ctx;
    this.def = def;
    this.toKey = toKey;
    this.table = new MemoryTable(ctx, def);
  }

  async get(key) {
    return this.table.get(this.toKey(key));
  }

  async list() {
    return this.table.all();
  }

  async count() {
    return this.table.count();
  }

  async upsert(row) {
    const rowKey = this.def.key(row);
    return this.table.has(rowKey) ? this.table.replace(rowKey, row) : this.table.insert(row);
  }

  async upsertMany(rows) {
    for (const row of rows) await this.upsert(row);
  }
}

export { withoutUndefined };
