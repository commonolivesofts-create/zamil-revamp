// SQL building blocks for filtered, paginated lists (ported from the standalone db/sql.ts, which
// replaced the hand-built WHERE clauses of every CI3 model). Values are always bind variables;
// only the fixed SQL fragments written in repositories (column allow-lists) reach the statement.

export class Binder {
  constructor() {
    /** @type {Record<string, string|number|null>} */
    this.binds = {};
    this.n = 0;
  }

  /** Adds a value and returns its placeholder, e.g. ":b0". */
  add(value) {
    const name = `b${this.n++}`;
    this.binds[name] = value;
    return `:${name}`;
  }
}

/** Escapes LIKE wildcards so user input matches literally (CI3 let % and _ act as wildcards). */
export const escapeLike = (value) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Case-insensitive "contains": UPPER(expr) LIKE %VALUE%. */
export const containsCi = (expr) => (value, b) =>
  `UPPER(${expr}) LIKE ${b.add(`%${escapeLike(value.toUpperCase())}%`)} ESCAPE '\\'`;

/** Case-sensitive "contains": expr LIKE %value%. */
export const contains = (expr) => (value, b) =>
  `${expr} LIKE ${b.add(`%${escapeLike(value)}%`)} ESCAPE '\\'`;

/** A DATE column on a calendar day (index friendly, same result as TO_CHAR(col) = day). */
export const onDay = (column) => (isoDay, b) => {
  const day = b.add(isoDay);
  return `(${column} >= TO_DATE(${day}, 'YYYY-MM-DD') AND ${column} < TO_DATE(${day}, 'YYYY-MM-DD') + 1)`;
};

/** Exact match: expr = value (optionally upper-casing the value, for UPPER(expr) = ...). */
export const equals =
  (expr, { upper = false } = {}) =>
  (value, b) =>
    `${expr} = ${b.add(upper ? value.toUpperCase() : value)}`;

/** Shift-ID lists stored as "1,2,3": the list contains the value. */
export const csvContains = (column) => (value, b) =>
  `INSTR(',' || ${column} || ',', ',' || ${b.add(value)} || ',') > 0`;

/** A DATE column on or after a calendar day. */
export const fromDay = (column) => (isoDay, b) =>
  `${column} >= TO_DATE(${b.add(isoDay)}, 'YYYY-MM-DD')`;

/** A DATE column on or before a calendar day (any time that day). */
export const toDay = (column) => (isoDay, b) =>
  `${column} < TO_DATE(${b.add(isoDay)}, 'YYYY-MM-DD') + 1`;

/**
 * @typedef {(value: string, b: Binder) => string} FilterRule
 * @typedef {object} ListSpec
 * @property {string} from e.g. "XX_DIGI_EMP_MASTER d"
 * @property {string} select select list (aliases become the row keys)
 * @property {string[]} [where] conditions always applied (fixed SQL, no user input)
 * @property {Record<string, FilterRule>} filters one rule per supported filter key (allow-list)
 * @property {string[]} search columns matched by the free-text search (OR, case-insensitive)
 * @property {string} orderBy
 * @property {string} [groupBy] for aggregated lists; counting then counts groups
 *
 * @typedef {{ search: string, filters: Record<string, string|undefined> }} ListQuery
 */

/** WHERE clause for the query: only keys present in `spec.filters` are ever used. */
export function buildWhere(spec, query, b) {
  const parts = [...(spec.where ?? [])];
  const filters = query.filters ?? {};
  for (const key of Object.keys(spec.filters)) {
    const value = Object.hasOwn(filters, key) ? filters[key] : undefined;
    if (typeof value === 'string' && value !== '') parts.push(spec.filters[key](value, b));
  }
  if (query.search) {
    const ors = spec.search.map((column) => containsCi(column)(query.search, b));
    parts.push(`(${ors.join(' OR ')})`);
  }
  return parts.length ? ` WHERE ${parts.join(' AND ')}` : '';
}

/**
 * COUNT and page statements for one list request.
 * @param {ListSpec} spec
 * @param {ListQuery & { page: number, limit: number }} query
 */
export function buildListSql(spec, query) {
  const b = new Binder();
  const where = buildWhere(spec, query, b);
  const group = spec.groupBy ? ` GROUP BY ${spec.groupBy}` : '';
  const countSql = spec.groupBy
    ? `SELECT COUNT(1) AS TOTAL FROM (SELECT 1 FROM ${spec.from}${where}${group})`
    : `SELECT COUNT(1) AS TOTAL FROM ${spec.from}${where}`;
  const countBinds = { ...b.binds };
  const offset = b.add((query.page - 1) * query.limit);
  const limit = b.add(query.limit);
  const listSql = `SELECT ${spec.select} FROM ${spec.from}${where}${group} ORDER BY ${spec.orderBy} OFFSET ${offset} ROWS FETCH NEXT ${limit} ROWS ONLY`;
  return { countSql, countBinds, listSql, listBinds: b.binds };
}

/**
 * All matching rows (exports; CI3 exports had no limit).
 * @param {ListSpec} spec
 * @param {ListQuery} query
 */
export function buildExportSql(spec, query) {
  const b = new Binder();
  const where = buildWhere(spec, query, b);
  const group = spec.groupBy ? ` GROUP BY ${spec.groupBy}` : '';
  return {
    sql: `SELECT ${spec.select} FROM ${spec.from}${where}${group} ORDER BY ${spec.orderBy}`,
    binds: b.binds,
  };
}

/**
 * One page of `sql` with ROWNUM, the paging CI3 used on EBS (works on every Oracle version).
 * Adds :rnTo / :rnFrom binds; the ROWNUM column is named RN_.
 */
export function rownumPage(sql, page, limit) {
  return {
    sql: `SELECT * FROM (SELECT q.*, ROWNUM RN_ FROM (${sql}) q WHERE ROWNUM <= :rnTo) WHERE RN_ > :rnFrom`,
    binds: { rnTo: page * limit, rnFrom: (page - 1) * limit },
  };
}

/** :p0, :p1, ... placeholders and binds for an IN list (CI3 pasted the values into the SQL). */
export function inBinds(prefix, values) {
  return {
    sql: values.map((_, i) => `:${prefix}${i}`).join(', '),
    binds: Object.fromEntries(values.map((value, i) => [`${prefix}${i}`, value])),
  };
}

/** { page, limit, total, totalPages } as the standalone app's pageMeta. */
export function pageMeta(page, limit, total) {
  return { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}
