import { rows } from '../forms/forms.repository.js';

/*
 * Read-only Oracle data dictionary and business-data reads for V2 form mappings.
 *
 * Dictionary queries (ALL_OBJECTS, ALL_TAB_COLUMNS, ALL_CONSTRAINTS, ALL_COL_COMMENTS) bind the
 * owner and object names as values. The only statements that read business tables are
 * fetchRows / sampleKeys / distinctValues; they place identifiers in SQL only after
 * `assertIdentifier` (strict pattern), and the service calls them only with identifiers that the
 * mapping validator found in the dictionary. Every value is bound.
 *
 * The one business-table write is updateStatus, used by the generic form connection
 * (integration/genericHandler.js): one status column of one record, by its full key, with
 * identifiers from the published mapping only.
 */
const IDENTIFIER = /^[A-Z][A-Z0-9_$#]{0,127}$/;

export function assertIdentifier(name) {
  if (typeof name !== 'string' || !IDENTIFIER.test(name)) {
    throw new Error('Unsafe Oracle identifier refused.');
  }
  return `"${name}"`;
}

const qualified = (owner, object) => `${assertIdentifier(owner)}.${assertIdentifier(object)}`;

export async function listObjects(connection, { owner, search, excludePrefixes, limit }) {
  const binds = { owner, limit };
  const where = [
    'o.owner = :owner',
    "o.object_type IN ('TABLE', 'VIEW')",
    "o.status = 'VALID'",
    "o.object_name NOT LIKE 'BIN$%'",
  ];
  excludePrefixes.forEach((prefix, index) => {
    where.push(`o.object_name NOT LIKE :exclude${index} ESCAPE '\\'`);
    binds[`exclude${index}`] = `${prefix.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  });
  if (search) {
    where.push(`o.object_name LIKE :search ESCAPE '\\'`);
    binds.search = search;
  }
  const result = await rows(
    connection,
    `SELECT o.object_name, o.object_type,
            (SELECT t.comments FROM all_tab_comments t
              WHERE t.owner = o.owner AND t.table_name = o.object_name) AS comments
       FROM all_objects o
      WHERE ${where.join(' AND ')}
      ORDER BY o.object_name
      FETCH FIRST :limit ROWS ONLY`,
    binds,
  );
  return result.map((row) => ({
    objectName: row.OBJECT_NAME,
    objectType: row.OBJECT_TYPE,
    comments: row.COMMENTS ?? null,
  }));
}

/** One object with its columns and PK/unique keys, or null when it does not exist. */
export async function describeObject(connection, { owner, objectName }) {
  const [object] = await rows(
    connection,
    `SELECT object_name, object_type, status FROM all_objects
      WHERE owner = :owner AND object_name = :objectName AND object_type IN ('TABLE', 'VIEW')`,
    { owner, objectName },
  );
  if (!object) return null;
  const columns = await rows(
    connection,
    `SELECT c.column_name, c.data_type, c.data_length, c.data_precision, c.data_scale,
            c.nullable, c.column_id, m.comments
       FROM all_tab_columns c
       LEFT JOIN all_col_comments m
         ON m.owner = c.owner AND m.table_name = c.table_name AND m.column_name = c.column_name
      WHERE c.owner = :owner AND c.table_name = :objectName
      ORDER BY c.column_id`,
    { owner, objectName },
  );
  const keys = await rows(
    connection,
    `SELECT k.constraint_name, k.constraint_type,
            LISTAGG(kc.column_name, ',') WITHIN GROUP (ORDER BY kc.position) AS columns
       FROM all_constraints k
       JOIN all_cons_columns kc ON kc.owner = k.owner AND kc.constraint_name = k.constraint_name
      WHERE k.owner = :owner AND k.table_name = :objectName
        AND k.constraint_type IN ('P', 'U') AND k.status = 'ENABLED'
      GROUP BY k.constraint_name, k.constraint_type`,
    { owner, objectName },
  );
  // Unique indexes enforce uniqueness too (some tables have a unique index but no constraint).
  const indexes = await rows(
    connection,
    `SELECT i.index_name, LISTAGG(ic.column_name, ',') WITHIN GROUP (ORDER BY ic.column_position) AS columns
       FROM all_indexes i
       JOIN all_ind_columns ic ON ic.index_owner = i.owner AND ic.index_name = i.index_name
      WHERE i.table_owner = :owner AND i.table_name = :objectName AND i.uniqueness = 'UNIQUE'
        AND i.status = 'VALID' AND i.index_type = 'NORMAL'
      GROUP BY i.index_name`,
    { owner, objectName },
  );
  const seen = new Set();
  const uniqueKeys = [];
  for (const key of [
    ...keys.map((k) => ({
      name: k.CONSTRAINT_NAME,
      kind: k.CONSTRAINT_TYPE === 'P' ? 'PRIMARY' : 'UNIQUE',
      columns: k.COLUMNS.split(','),
    })),
    ...indexes.map((i) => ({
      name: i.INDEX_NAME,
      kind: 'UNIQUE_INDEX',
      columns: i.COLUMNS.split(','),
    })),
  ]) {
    const signature = [...key.columns].sort().join(',');
    if (!seen.has(signature)) {
      seen.add(signature);
      uniqueKeys.push(key);
    }
  }
  return {
    objectName: object.OBJECT_NAME,
    objectType: object.OBJECT_TYPE,
    valid: object.STATUS === 'VALID',
    columns: columns.map((c) => ({
      name: c.COLUMN_NAME,
      dataType: c.DATA_TYPE,
      length: c.DATA_LENGTH ?? null,
      precision: c.DATA_PRECISION ?? null,
      scale: c.DATA_SCALE ?? null,
      nullable: c.NULLABLE === 'Y',
      comments: c.COMMENTS ?? null,
    })),
    uniqueKeys,
  };
}

/**
 * Rows of one object matching equality conditions, at most `limit` rows. `columns`, `where`
 * columns and `orderBy` columns must already be validated against the dictionary.
 */
export async function fetchRows(
  connection,
  { owner, object, columns, where, orderBy = [], limit },
) {
  const binds = { limit };
  const conditions = where.map((condition, index) => {
    binds[`v${index}`] = condition.value;
    return `${assertIdentifier(condition.column)} = :v${index}`;
  });
  const order = orderBy.length
    ? `ORDER BY ${orderBy.map((o) => `${assertIdentifier(o.column)} ${o.dir === 'DESC' ? 'DESC' : 'ASC'}`).join(', ')}`
    : '';
  const result = await rows(
    connection,
    `SELECT ${columns.map(assertIdentifier).join(', ')}
       FROM ${qualified(owner, object)}
      ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
      ${order}
      FETCH FIRST :limit ROWS ONLY`,
    binds,
  );
  return result;
}

/**
 * Sets the status column of the record with this full key; returns the number of rows changed
 * (the caller requires exactly one and otherwise rolls the step back).
 */
export async function updateStatus(connection, { owner, object, column, value, key }) {
  const columns = Object.keys(key);
  if (!columns.length) throw new Error('A record key is required.');
  const binds = { value };
  const conditions = columns.map((name, index) => {
    binds[`k${index}`] = key[name];
    return `${assertIdentifier(name)} = :k${index}`;
  });
  const result = await connection.execute(
    `UPDATE ${qualified(owner, object)} SET ${assertIdentifier(column)} = :value
      WHERE ${conditions.join(' AND ')}`,
    binds,
  );
  return result.rowsAffected ?? 0;
}

/** Most recent key values of an object (for choosing a preview record). */
export async function sampleKeys(connection, { owner, object, keyColumns, labelColumns, limit }) {
  const select = [...new Set([...keyColumns, ...labelColumns])];
  return fetchRows(connection, {
    owner,
    object,
    columns: select,
    where: [],
    orderBy: keyColumns.map((column) => ({ column, dir: 'DESC' })),
    limit,
  });
}

/** The most frequent stored values of a column (for mapping status values). */
export async function distinctValues(connection, { owner, object, column, limit }) {
  const col = assertIdentifier(column);
  const result = await rows(
    connection,
    `SELECT ${col} AS val, COUNT(*) AS n
       FROM ${qualified(owner, object)}
      GROUP BY ${col}
      ORDER BY n DESC, val
      FETCH FIRST :limit ROWS ONLY`,
    { limit },
  );
  return result.map((row) => ({ value: row.VAL ?? null, count: row.N }));
}
