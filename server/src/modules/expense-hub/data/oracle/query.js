// SQL text and binds of one statement on one table. Values are always binds; column names always
// come from schema.js.
import oracledb from 'oracledb';

const TS_FORMAT = `'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'`;
/** Independent of the session's NLS settings. */
const NLS = `'NLS_NUMERIC_CHARACTERS=''.,'''`;

const TYPES = {
  num: { db: oracledb.NUMBER },
  str: { db: oracledb.STRING },
  text: { db: oracledb.STRING, decode: (v) => v ?? '' },
  date: {
    db: oracledb.STRING,
    select: (c) => `TO_CHAR(${c}, 'YYYY-MM-DD')`,
    bind: (p) => `TO_DATE(${p}, 'YYYY-MM-DD')`,
  },
  ts: {
    db: oracledb.STRING,
    select: (c) => `TO_CHAR(SYS_EXTRACT_UTC(${c}), ${TS_FORMAT})`,
    bind: (p) => `FROM_TZ(TO_TIMESTAMP(${p}, ${TS_FORMAT}), 'UTC')`,
    encode: (v) => new Date(v).toISOString(),
  },
  // Integers on the wire, so riyals never pass through a binary fraction.
  sar: { db: oracledb.NUMBER, select: (c) => `${c} * 100`, bind: (p) => `${p} / 100` },
  dec8: {
    db: oracledb.STRING,
    select: (c) => `TO_CHAR(${c}, 'FM9999999990D00000000', ${NLS})`,
    bind: (p) => `TO_NUMBER(${p}, '9999999990D99999999', ${NLS})`,
  },
  dec4: {
    db: oracledb.STRING,
    select: (c) => `TO_CHAR(${c}, 'FM9999999990D0000', ${NLS})`,
    bind: (p) => `TO_NUMBER(${p}, '9999999990D9999', ${NLS})`,
  },
  json: {
    db: oracledb.CLOB,
    lob: true,
    encode: (v) => JSON.stringify(v),
    decode: (v) => (v === null ? null : JSON.parse(v)),
  },
  clob: { db: oracledb.CLOB, lob: true },
};

/** Longer text needs a temporary LOB, which costs three more round trips. */
const MAX_TEXT_BYTES = 32767;
const isShortText = (val) =>
  val === null || (typeof val === 'string' && Buffer.byteLength(val, 'utf8') <= MAX_TEXT_BYTES);
/** Room for any VARCHAR2(4000 CHAR) column in RETURNING. */
const RETURNED_TEXT_BYTES = 16000;

function columnOf(def, prop) {
  if (!Object.hasOwn(def.columns, prop)) throw new Error(`Unknown column ${def.table}.${prop}`);
  return def.columns[prop];
}

export const columnName = (def, prop) => columnOf(def, prop).name;

const encode = (type, value) =>
  value === null || value === undefined ? null : (type.encode?.(value) ?? value);

/** Select list with the entity's property names as aliases, so rows need no renaming. */
export function selectList(def) {
  return Object.entries(def.columns)
    .map(([prop, { name, type }]) => `${TYPES[type].select?.(name) ?? name} AS "${prop}"`)
    .join(', ');
}

/** Driver options that fetch the LOB columns as strings, in the same round trip. */
export function fetchInfoOf(def) {
  const lobs = Object.entries(def.columns).filter(([, { type }]) => TYPES[type].lob);
  return Object.fromEntries(lobs.map(([prop]) => [prop, { type: oracledb.STRING }]));
}

/**
 * Whether a write can return the row it wrote. RETURNING cannot fetch a LOB as text, so the LOB
 * columns must be among the `written` values.
 */
export const canReturnRow = (def, written) =>
  Object.entries(def.columns).every(
    ([prop, { type }]) => !TYPES[type].lob || written[prop] !== undefined,
  );

/**
 * `RETURNING … INTO …` for the row a statement writes, as the select list reads it; row() decodes
 * the result. LOB columns come from the `written` values.
 */
export function returningRow(def, written) {
  const columns = Object.entries(def.columns).filter(([, { type }]) => !TYPES[type].lob);
  const lobs = Object.entries(def.columns)
    .filter(([, { type }]) => TYPES[type].lob)
    .map(([prop, { type }]) => [prop, encode(TYPES[type], written[prop])]);
  const nameOf = (i) => `r${i + 1}`;
  return {
    sql:
      ` RETURNING ${columns.map(([, { name, type }]) => TYPES[type].select?.(name) ?? name).join(', ')}` +
      ` INTO ${columns.map((_, i) => `:${nameOf(i)}`).join(', ')}`,
    binds: Object.fromEntries(
      columns.map(([, { type }], i) => [
        nameOf(i),
        TYPES[type].db === oracledb.NUMBER
          ? { dir: oracledb.BIND_OUT, type: oracledb.NUMBER }
          : { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: RETURNED_TEXT_BYTES },
      ]),
    ),
    row: (outBinds) =>
      decodeRow(
        def,
        Object.fromEntries([
          ...lobs,
          ...columns.map(([prop], i) => [prop, outBinds[nameOf(i)]?.[0]]),
        ]),
      ),
  };
}

export function decodeRow(def, raw) {
  const row = {};
  for (const [prop, { type }] of Object.entries(def.columns)) {
    const value = raw[prop] ?? null;
    row[prop] = TYPES[type].decode ? TYPES[type].decode(value) : value;
  }
  return row;
}

export class Query {
  binds = {};
  #def;
  #count = 0;

  constructor(def) {
    this.#def = def;
  }

  /** Placeholder expression for a value of this column's type. */
  value(prop, value) {
    const type = TYPES[columnOf(this.#def, prop).type];
    const name = `b${(this.#count += 1)}`;
    const val = encode(type, value);
    this.binds[name] = { val, type: type.lob && isShortText(val) ? oracledb.STRING : type.db };
    return type.bind ? type.bind(`:${name}`) : `:${name}`;
  }

  compare(prop, operator, value) {
    return `${columnName(this.#def, prop)} ${operator} ${this.value(prop, value)}`;
  }

  eq(prop, value) {
    return this.compare(prop, '=', value);
  }

  /** Never an empty list: `IN ()` is not valid SQL. */
  in(prop, values) {
    if (values.length === 0) return '1 = 0';
    const items = padded(values).map((v) => this.value(prop, v));
    return `${columnName(this.#def, prop)} IN (${items.join(', ')})`;
  }

  /** (a, b) IN ((:1, :2), …) for composite keys; plain IN for one column. */
  inKeys(props, keys) {
    if (props.length === 1) {
      return this.in(
        props[0],
        keys.map((k) => k[0]),
      );
    }
    const items = padded(keys).map(
      (k) => `(${props.map((prop, i) => this.value(prop, k[i])).join(', ')})`,
    );
    return `(${props.map((p) => columnName(this.#def, p)).join(', ')}) IN (${items.join(', ')})`;
  }

  limit(rows) {
    const name = `b${(this.#count += 1)}`;
    this.binds[name] = { val: rows, type: oracledb.NUMBER };
    return ` FETCH FIRST :${name} ROWS ONLY`;
  }
}

/** Repeats the last item up to a power of two, so list lengths share cached statements. */
function padded(items) {
  let size = 1;
  while (size < items.length) size *= 2;
  return [...items, ...Array(size - items.length).fill(items.at(-1))];
}

/** One MERGE by primary key, with the binds of each row, for executeMany. */
export function mergeStatement(tableName, def, rows) {
  const columns = Object.entries(def.columns);
  const bindName = (i) => `b${i + 1}`;
  const source = columns.map(([, { name, type }], i) => {
    const placeholder = `:${bindName(i)}`;
    return `${TYPES[type].bind?.(placeholder) ?? placeholder} AS ${name}`;
  });
  const names = columns.map(([, { name }]) => name);
  const keys = def.key.map((prop) => columnName(def, prop));
  const sql =
    `MERGE INTO ${tableName} t USING (SELECT ${source.join(', ')} FROM dual) s ` +
    `ON (${keys.map((k) => `t.${k} = s.${k}`).join(' AND ')}) ` +
    `WHEN MATCHED THEN UPDATE SET ${names
      .filter((n) => !keys.includes(n))
      .map((n) => `t.${n} = s.${n}`)
      .join(', ')} ` +
    `WHEN NOT MATCHED THEN INSERT (${names.join(', ')}) VALUES (${names.map((n) => `s.${n}`).join(', ')})`;
  return {
    sql,
    binds: rows.map((row) =>
      Object.fromEntries(
        columns.map(([prop, { type }], i) => [bindName(i), encode(TYPES[type], row[prop])]),
      ),
    ),
    bindDefs: Object.fromEntries(
      columns.map(([, { type }], i) => [
        bindName(i),
        TYPES[type].db === oracledb.NUMBER
          ? { type: oracledb.NUMBER }
          : { type: oracledb.STRING, maxSize: 4000 },
      ]),
    ),
  };
}
