// TrainingHub data access on the main server's Oracle pool (ported from the hub's OracleStore).
// Builds SQL from the table definitions; every value is a bind, and table/column names come only
// from `T` (never from input). Dates travel as 'YYYY-MM-DD', timestamps as UTC ISO strings, flags
// as 'Y'/'N'. The TH_* tables belong to the TrainingHub schema: the main server's database user
// reads them schema-qualified (TRAINING_HUB_DB_SCHEMA) through grants, never through a second pool.
import { AsyncLocalStorage } from 'node:async_hooks';
import oracledb from 'oracledb';

import {
  overrideExistsSql,
  roleGrantExistsSql,
} from '../../access-control/authorization.repository.js';
import { UniqueViolation } from '../trainingHub.errors.js';
import { T, toSnake } from './tables.js';

const isNil = (v) => v === null || v === undefined;

const TS_FMT = `'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'`;
const ORACLE_IDENTIFIER = /^[A-Z][A-Z0-9_$#]{0,127}$/;
/** Rows per fetch round trip for SELECTs (see `select`). */
const FETCH_BATCH = 1000;
/** Oracle allows at most 1000 items per IN list. */
const IN_CHUNK = 900;

function toDb(spec, v) {
  if (isNil(v)) return null;
  switch (spec.t) {
    case 'flag':
      return v ? 'Y' : 'N';
    case 'ts':
      return new Date(v).toISOString();
    case 'date':
      return String(v).slice(0, 10);
    case 'int':
    case 'num':
      return Number(v);
    default:
      return String(v);
  }
}

function fromDb(spec, v) {
  if (isNil(v)) return null;
  if (spec.t === 'flag') return v === 'Y';
  if (spec.t === 'int' || spec.t === 'num') return Number(v);
  return v;
}

/** SQL expression that turns a bind into the column's type. */
function bindExpr(spec, name) {
  if (spec.t === 'date') return `TO_DATE(:${name}, 'YYYY-MM-DD')`;
  if (spec.t === 'ts') return `TO_TIMESTAMP(:${name}, ${TS_FMT})`;
  return `:${name}`;
}

function selectExpr(col, spec) {
  const c = toSnake(col);
  if (spec.t === 'date') return `TO_CHAR(${c}, 'YYYY-MM-DD') AS ${c}`;
  if (spec.t === 'ts') return `TO_CHAR(${c}, ${TS_FMT}) AS ${c}`;
  return c;
}

function columnSpec(def, col) {
  const spec = Object.hasOwn(def.cols, col) ? def.cols[col] : undefined;
  if (!spec) throw new Error(`Unknown column ${def.name}.${col}`);
  return spec;
}

function tableDef(table) {
  const def = Object.hasOwn(T, table) ? T[table] : undefined;
  if (!def) throw new Error(`Unknown TrainingHub table ${table}`);
  return def;
}

/** Normalises and checks the owning schema name (configuration, but still never trusted raw). */
export function trainingHubTablePrefix(schema) {
  if (!schema) return 'TH_';
  const owner = String(schema).trim().toUpperCase();
  if (!ORACLE_IDENTIFIER.test(owner)) throw new Error('Invalid TRAINING_HUB_DB_SCHEMA');
  return `${owner}.TH_`;
}

/**
 * @param {object} deps
 * @param {Function} deps.withConnection main `withConnection(poolName, work)`
 * @param {Function} deps.withTransaction main `withTransaction(poolName, work)`
 * @param {string|null} [deps.schema] owner of the TH_* tables (null = the server's own schema)
 * @param {string} [deps.poolName]
 * @param {string|null} [deps.reportPoolName] pool for whole-table analytical reads
 *   (`store.reporting()`); null = the same pool
 */
export function createTrainingHubStore({
  withConnection,
  withTransaction,
  schema = null,
  poolName = 'LOW',
  reportPoolName = null,
}) {
  const prefix = trainingHubTablePrefix(schema);
  const als = new AsyncLocalStorage();
  const tableName = (table) => prefix + tableDef(table).name;

  /** Runs SQL on the open transaction's connection, or on a pooled one with autocommit. */
  async function exec(sql, binds = {}, pool = poolName, extra = {}) {
    const options = { outFormat: oracledb.OUT_FORMAT_OBJECT, ...extra };
    const txConnection = als.getStore();
    try {
      if (txConnection) return await txConnection.execute(sql, binds, options);
      return await withConnection(pool, (connection) =>
        connection.execute(sql, binds, { ...options, autoCommit: true }),
      );
    } catch (error) {
      if (error?.errorNum === 1) {
        throw new UniqueViolation(sql.match(/(?:INTO|UPDATE|MERGE INTO)\s+([\w.$#]+)/)?.[1] ?? '?');
      }
      throw error;
    }
  }

  function whereSql(table, where, binds) {
    const def = tableDef(table);
    const parts = [];
    let i = 0;
    const nextBind = (spec, value) => {
      const name = `w${i++}`;
      binds[name] = toDb(spec, value);
      return bindExpr(spec, name);
    };
    for (const [col, v] of Object.entries(where ?? {})) {
      if (v === undefined) continue;
      const spec = columnSpec(def, col);
      const c = toSnake(col);
      if (v === null) parts.push(`${c} IS NULL`);
      else if (Array.isArray(v)) {
        if (!v.length) parts.push('1 = 0');
        else {
          const names = v.map((x) => nextBind(spec, x));
          const chunks = [];
          for (let s = 0; s < names.length; s += IN_CHUNK) {
            chunks.push(`${c} IN (${names.slice(s, s + IN_CHUNK).join(', ')})`);
          }
          parts.push(`(${chunks.join(' OR ')})`);
        }
      } else parts.push(`${c} = ${nextBind(spec, v)}`);
    }
    return parts.length ? ` WHERE ${parts.join(' AND ')}` : '';
  }

  function mapRow(table, row) {
    const out = {};
    for (const [col, spec] of Object.entries(tableDef(table).cols)) {
      out[col] = fromDb(spec, row[toSnake(col)]);
    }
    return out;
  }

  /** SELECT for `find`; `pool` lets reporting reads run on the analytical pool. */
  async function select(table, where, opts, pool) {
    const def = tableDef(table);
    const binds = {};
    const cols = Object.entries(def.cols).map(([c, s]) => selectExpr(c, s));
    let sql = `SELECT ${cols.join(', ')} FROM ${tableName(table)}${whereSql(table, where, binds)}`;
    if (opts?.orderBy?.length) {
      const order = opts.orderBy.map((o) => {
        const desc = o.startsWith('-');
        const c = desc ? o.slice(1) : o;
        columnSpec(def, c);
        return `${toSnake(c)} ${desc ? 'DESC NULLS LAST' : 'ASC NULLS FIRST'}`;
      });
      sql += ` ORDER BY ${order.join(', ')}`;
    }
    if (opts?.limit) {
      const limit = Math.trunc(Number(opts.limit));
      if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid limit');
      sql += ` FETCH FIRST ${limit} ROWS ONLY`;
    }
    // Rows come in batches of fetchArraySize, one round trip each (driver default 100): the
    // TH tables are small, so large batches turn a multi-trip read into one or two.
    const result = await exec(sql, binds, pool, {
      fetchArraySize: FETCH_BATCH,
      prefetchRows: FETCH_BATCH + 1,
    });
    return (result.rows ?? []).map((r) => mapRow(table, r));
  }

  const reportingView = Object.freeze({
    find: (table, where, opts) => select(table, where, opts, reportPoolName ?? poolName),
  });

  const store = {
    kind: 'oracle',

    find: (table, where, opts) => select(table, where, opts, poolName),

    /**
     * Read-only view for reports and exports that scan whole tables: their SELECTs run on the
     * analytical pool so they cannot starve the pool that serves every API and write. Inside a
     * transaction they stay on its connection (exec prefers it), so reads stay consistent.
     */
    reporting: () => reportingView,

    async one(table, where) {
      return (await store.find(table, where, { limit: 1 }))[0];
    },

    async count(table, where) {
      const binds = {};
      const result = await exec(
        `SELECT COUNT(*) AS N FROM ${tableName(table)}${whereSql(table, where, binds)}`,
        binds,
      );
      return Number(result.rows?.[0]?.N ?? 0);
    },

    /** Inserts and returns the stored row (with its generated id). */
    async insert(table, row) {
      const def = tableDef(table);
      const binds = {};
      const cols = [];
      const vals = [];
      for (const [col, spec] of Object.entries(def.cols)) {
        const v = row[col];
        if (def.identity && col === def.pk && isNil(v)) continue;
        if (v === undefined) continue; // column default applies
        cols.push(toSnake(col));
        binds[col] = toDb(spec, v);
        vals.push(bindExpr(spec, col));
      }
      let sql = `INSERT INTO ${tableName(table)} (${cols.join(', ')}) VALUES (${vals.join(', ')})`;
      if (def.identity) {
        sql += ` RETURNING ${toSnake(def.pk)} INTO :outId`;
        binds.outId = { dir: oracledb.BIND_OUT, type: oracledb.NUMBER };
      }
      const result = await exec(sql, binds);
      const pk = def.identity ? result.outBinds.outId[0] : row[def.pk];
      const stored = await store.one(table, { [def.pk]: pk });
      if (!stored) throw new Error(`Inserted ${def.name} row not found`);
      return stored;
    },

    async update(table, where, patch) {
      const def = tableDef(table);
      const binds = {};
      const sets = [];
      for (const [col, v] of Object.entries(patch)) {
        if (v === undefined || col === def.pk) continue;
        const spec = columnSpec(def, col);
        binds[`s_${col}`] = toDb(spec, v);
        sets.push(`${toSnake(col)} = ${bindExpr(spec, `s_${col}`)}`);
      }
      if (!sets.length) return 0;
      const result = await exec(
        `UPDATE ${tableName(table)} SET ${sets.join(', ')}${whereSql(table, where, binds)}`,
        binds,
      );
      return result.rowsAffected ?? 0;
    },

    async remove(table, where) {
      const binds = {};
      const w = whereSql(table, where, binds);
      if (!w) throw new Error('Refusing to delete a whole table');
      const result = await exec(`DELETE FROM ${tableName(table)}${w}`, binds);
      return result.rowsAffected ?? 0;
    },

    /** Insert or update the row matched on `keys`. */
    async upsert(table, keys, row) {
      const def = tableDef(table);
      const binds = {};
      const keySet = new Set(keys);
      for (const k of keySet) columnSpec(def, k);
      const present = Object.keys(row).filter(
        (c) => row[c] !== undefined && Object.hasOwn(def.cols, c),
      );
      for (const c of present) binds[c] = toDb(def.cols[c], row[c]);
      const on = [...keySet]
        .map((c) => `t.${toSnake(c)} = ${bindExpr(def.cols[c], c)}`)
        .join(' AND ');
      const upd = present.filter((c) => !keySet.has(c) && c !== def.pk);
      const ins = present.filter((c) => !(def.identity && c === def.pk));
      let sql = `MERGE INTO ${tableName(table)} t USING dual ON (${on})`;
      if (upd.length) {
        sql += ` WHEN MATCHED THEN UPDATE SET ${upd
          .map((c) => `t.${toSnake(c)} = ${bindExpr(def.cols[c], c)}`)
          .join(', ')}`;
      }
      sql += ` WHEN NOT MATCHED THEN INSERT (${ins.map(toSnake).join(', ')}) VALUES (${ins
        .map((c) => bindExpr(def.cols[c], c))
        .join(', ')})`;
      await exec(sql, binds);
    },

    /**
     * Locks the matching rows until the open transaction ends (SELECT … FOR UPDATE WAIT 5), so
     * concurrent decisions on the same request, or seat changes in the same session, run one
     * after the other and each re-reads what the previous one committed.
     */
    async lock(table, where) {
      if (!als.getStore()) throw new Error('store.lock needs an open transaction');
      const def = tableDef(table);
      const binds = {};
      const w = whereSql(table, where, binds);
      if (!w) throw new Error('Refusing to lock a whole table');
      await exec(`SELECT ${toSnake(def.pk)} FROM ${tableName(table)}${w} FOR UPDATE WAIT 5`, binds);
    },

    /** Runs fn atomically: every store call inside commits together or not at all. */
    async tx(fn) {
      if (als.getStore()) return fn();
      return withTransaction(poolName, (connection) => als.run(connection, fn));
    },

    /**
     * Training Hub employees who effectively hold each permission in Security Administration, by
     * the same rules as every access check (an active DENY override wins; otherwise an active role
     * grant or ALLOW override allows; module, resource and permission must be active). Routes
     * legacy approval steps and notifications only; access itself is checked per request.
     * Fail closed: if those tables cannot be read, nobody holds anything.
     * @param {string[]} keys `TRAINING_HUB.RESOURCE:ACTION`
     * @returns {Promise<{ personId: number, permission: string }[]>}
     */
    async permissionHolders(keys) {
      if (!keys.length) return [];
      const binds = {};
      const list = keys
        .map((k, i) => {
          binds[`k${i}`] = k;
          return `:k${i}`;
        })
        .join(', ');
      try {
        const result = await exec(
          `SELECT DISTINCT t.person_id,
                  m.module_code || '.' || res.resource_code || ':' || p.action_code AS permission_key
             FROM ${tableName('employees')} t
             JOIN xx_zrv_users u ON u.employee_number = t.person_number AND u.account_status = 'ACTIVE'
            CROSS JOIN xx_zrv_permissions p
             JOIN xx_zrv_resources res ON res.resource_id = p.resource_id
             JOIN xx_zrv_app_modules m ON m.module_id = res.module_id
            WHERE t.active_flag = 'Y'
              AND p.is_active = 1 AND res.is_active = 1 AND m.is_active = 1
              AND m.module_code || '.' || res.resource_code || ':' || p.action_code IN (${list})
              AND NOT ${overrideExistsSql('DENY', 'u.user_id')}
              AND (${roleGrantExistsSql('u.user_id')} OR ${overrideExistsSql('ALLOW', 'u.user_id')})`,
          binds,
        );
        return (result.rows ?? []).map((r) => ({
          personId: Number(r.PERSON_ID),
          permission: r.PERMISSION_KEY,
        }));
      } catch (error) {
        if (error?.errorNum === 942) return [];
        throw error;
      }
    },

    /** True when Workflow Manager V2 runs training-request approvals. */
    async trainingRequestV2IsLive(lock = false) {
      try {
        const result = await exec(
          `SELECT is_active, runtime_enabled FROM xx_zrv_wf2_forms
            WHERE form_code = :formCode ${lock ? 'FOR UPDATE WAIT 5' : ''}`,
          { formCode: 'TRAINING_REQUEST' },
        );
        return (
          result.rows?.some((row) => row.IS_ACTIVE === 'Y' && row.RUNTIME_ENABLED === 'Y') ?? false
        );
      } catch (error) {
        if (error?.errorNum === 942) return false;
        throw error;
      }
    },
  };

  return Object.freeze(store);
}
