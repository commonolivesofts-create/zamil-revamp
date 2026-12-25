import oracledb from 'oracledb';

/*
 * One round trip for writes that are issued together. The cloud database is far from the server
 * (about 0.2 s per statement), so a step that changes five rows used to wait five times.
 *
 *   const batched = batchWrites(connection);
 *   await Promise.all([updateTask(batched), updateStage(batched), insertNotice(batched)]);
 *
 * Writes started in the same turn of the event loop are sent as ONE anonymous PL/SQL block, in the
 * order they were issued; each caller gets its own result ({ rowsAffected, outBinds }) as if it had
 * run alone. A write that is awaited before the next one starts runs exactly as before. Anything
 * else (queries, PL/SQL, writes the block cannot carry) first sends what is waiting, so the order
 * of statements on the connection never changes.
 *
 * Oracle undoes a block that fails as a whole. When a single statement may be the caller's normal
 * case (a duplicate key it handles) or the block itself cannot be compiled, the statements are run
 * one by one, so every caller sees its own outcome. Any other error goes to every caller: the
 * transaction they share is rolled back.
 */
const WRITE = /^\s*(INSERT|UPDATE|DELETE|MERGE)\b/i;
const RETURNING = /\bRETURNING\b[\s\S]*\bINTO\b/i;
/** Text literals and quoted names are skipped; `:name` elsewhere is a bind. */
const TOKENS = /'(?:[^']|'')*'|"[^"]*"|--[^\n]*|\/\*[\s\S]*?\*\/|:([A-Za-z]\w*)/g;
/** PL/SQL holds at most 32,767 bytes in one text value. */
const MAX_TEXT_BYTES = 32767;
const MAX_STATEMENTS = 50;
/** ORA-00001 duplicate key, ORA-01422 several rows in RETURNING, ORA-06550 block not compiled. */
const RUN_ONE_BY_ONE = new Set([1, 1422, 6550]);
const LOB_TYPES = new Set([oracledb.CLOB, oracledb.NCLOB, oracledb.BLOB]);
const PLAIN_OPTIONS = new Set(['outFormat', 'fetchInfo']);

const isBind = (value) =>
  value !== null &&
  typeof value === 'object' &&
  !(value instanceof Date) &&
  !Buffer.isBuffer(value) &&
  ('val' in value || 'dir' in value || 'type' in value);

/** The bind as the block can carry it, or undefined. */
function carried(value) {
  const plain = isBind(value) ? value.val : value;
  if (isBind(value)) {
    if (value.dir === oracledb.BIND_OUT) return LOB_TYPES.has(value.type) ? undefined : value;
    if (value.dir !== undefined && value.dir !== oracledb.BIND_IN) return undefined;
  }
  if (typeof plain === 'string') {
    if (Buffer.byteLength(plain, 'utf8') > MAX_TEXT_BYTES) return undefined;
    return isBind(value) && LOB_TYPES.has(value.type)
      ? { val: plain, type: oracledb.STRING }
      : value;
  }
  const simple =
    plain === null ||
    plain === undefined ||
    typeof plain === 'number' ||
    typeof plain === 'boolean' ||
    plain instanceof Date;
  return simple ? value : undefined;
}

/** A write the block can carry: `{ sql, binds }` with `:name` binds, or null. */
function prepared(sql, binds, options) {
  if (!WRITE.test(sql) || /;\s*$/.test(sql)) return null;
  if (binds === null || typeof binds !== 'object' || Array.isArray(binds)) return null;
  if (Object.keys(options ?? {}).some((name) => !PLAIN_OPTIONS.has(name))) return null;
  const values = {};
  for (const [name, value] of Object.entries(binds)) {
    const bind = carried(value);
    if (bind === undefined && value !== undefined) return null;
    values[name] = bind ?? null;
  }
  for (const [, name] of sql.matchAll(TOKENS)) {
    if (name !== undefined && !Object.hasOwn(values, name)) return null;
  }
  return { sql, binds: values };
}

/** Rows of an executeMany as single statements with the types of its bindDefs, or null. */
function preparedRows(sql, rows, options) {
  const { bindDefs, ...others } = options ?? {};
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_STATEMENTS) return null;
  if (!bindDefs || Array.isArray(bindDefs) || Object.keys(others).length) return null;
  if (RETURNING.test(sql)) return null;
  const statements = rows.map((row) =>
    prepared(
      sql,
      Object.fromEntries(
        Object.entries(bindDefs).map(([name, { type }]) => [
          name,
          { val: row[name] ?? null, type },
        ]),
      ),
    ),
  );
  return statements.every(Boolean) ? statements : null;
}

function blockOf(statements) {
  const binds = {};
  const body = statements.map(({ sql, binds: values }, i) => {
    for (const [name, value] of Object.entries(values)) binds[`s${i}_${name}`] = value;
    binds[`n${i}`] = { dir: oracledb.BIND_OUT, type: oracledb.NUMBER };
    const text = sql.replace(TOKENS, (token, name) => (name ? `:s${i}_${name}` : token));
    return `${text};\n:n${i} := SQL%ROWCOUNT;`;
  });
  return { sql: `BEGIN\n${body.join('\n')}\nEND;`, binds };
}

/** The result of statement `i`, in the shape of a statement that ran alone. */
function resultOf({ binds }, i, outBinds) {
  const rowsAffected = outBinds[`n${i}`];
  const out = Object.entries(binds)
    .filter(([, value]) => isBind(value) && value.dir === oracledb.BIND_OUT)
    .map(([name]) => [name, rowsAffected ? [outBinds[`s${i}_${name}`]] : []]);
  return { rowsAffected, ...(out.length ? { outBinds: Object.fromEntries(out) } : {}) };
}

const alreadyBatched = new WeakSet();

/** @param {object} connection an open connection inside the caller's transaction */
export function batchWrites(connection) {
  if (typeof connection?.execute !== 'function' || alreadyBatched.has(connection)) {
    return connection;
  }
  let waiting = [];
  let sending = Promise.resolve();

  /** Sends the waiting writes; resolves (never rejects) when each caller has its outcome. */
  function flush() {
    if (!waiting.length) return sending;
    const jobs = waiting;
    waiting = [];
    sending = sending.then(() => send(jobs));
    return sending;
  }

  const alone = (job) => job.alone().then(job.resolve, job.reject);

  async function send(jobs) {
    if (jobs.length === 1) return alone(jobs[0]);
    const statements = jobs.flatMap((job) => job.statements);
    try {
      const { sql, binds } = blockOf(statements);
      const { outBinds } = await connection.execute(sql, binds);
      let at = 0;
      for (const job of jobs) {
        const results = job.statements.map((statement) => resultOf(statement, at++, outBinds));
        job.resolve(job.many ? { rowsAffected: sum(results) } : results[0]);
      }
    } catch (error) {
      if (!RUN_ONE_BY_ONE.has(error?.errorNum)) {
        for (const job of jobs) job.reject(error);
        return undefined;
      }
      for (const job of jobs) await alone(job);
    }
    return undefined;
  }

  const sum = (results) => results.reduce((total, r) => total + r.rowsAffected, 0);

  function wait(statements, many, run) {
    if (waiting.reduce((n, job) => n + job.statements.length, statements.length) > MAX_STATEMENTS) {
      flush();
    }
    return new Promise((resolve, reject) => {
      waiting.push({ statements, many, alone: run, resolve, reject });
      if (waiting.length === 1) setImmediate(flush);
    });
  }

  const afterWaiting = async (run) => {
    await flush();
    return run();
  };

  const own = {
    execute(sql, binds = {}, ...rest) {
      const run = async () => connection.execute(sql, binds, ...rest);
      const statement = prepared(sql, binds, rest[0]);
      return statement ? wait([statement], false, run) : afterWaiting(run);
    },
    executeMany(sql, rows, options) {
      const run = async () => connection.executeMany(sql, rows, options);
      const statements = preparedRows(sql, rows, options);
      return statements ? wait(statements, true, run) : afterWaiting(run);
    },
  };
  if (typeof connection.executeMany !== 'function') delete own.executeMany;

  const proxy = new Proxy(connection, {
    get(target, property) {
      if (Object.hasOwn(own, property)) return own[property];
      const value = target[property];
      if (typeof value !== 'function') return value;
      if (['commit', 'rollback', 'close'].includes(property)) {
        return (...args) => afterWaiting(async () => value.apply(target, args));
      }
      return value.bind(target);
    },
    set(target, property, value) {
      target[property] = value;
      return true;
    },
  });
  alreadyBatched.add(proxy);
  return proxy;
}
