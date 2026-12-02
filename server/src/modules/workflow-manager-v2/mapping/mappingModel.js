/*
 * Workflow Manager V2 form mapping — pure rules (no I/O).
 *
 * A mapping (XX_ZRV_WF2_FORM_MAPPINGS.CONFIG_JSON) connects one registered form to its Oracle
 * records:
 *   main     the business record: one table/view and its record key (composite allowed)
 *   lookups  single related records, joined from the main record or from another lookup
 *            (multi-hop, e.g. requester → employee → department head)
 *   lines    repeating detail rows joined from the main record (row-capped)
 *   fields   business values with labels and types, optionally with a business role
 *            (REQUESTER, RECORD_REFERENCE, DEPARTMENT, ...) used by conditions, resolvers and email
 *   status   the stored status column and the exact stored values for each workflow outcome
 *   scope    organization scope: none, a mapped field, or a fixed value
 *
 * `validateMapping` checks a structurally valid config (Joi, mapping.validation.js) against
 * dictionary snapshots and returns findings; ERROR findings block review/publication (drafts may
 * be saved with them). `assembleRecord` reads one record through an injected `fetchRows` and
 * never guesses: a missing required lookup or an ambiguous (multi-row) lookup is an issue.
 */

export const OWNER = 'XXZP';
export const FIELD_TYPES = Object.freeze(['STRING', 'NUMBER', 'DATE']);
export const FIELD_ROLES = Object.freeze([
  'REQUESTER',
  'RECORD_REFERENCE',
  'REQUEST_DATE',
  'TITLE',
  'DEPARTMENT',
  'DIVISION',
  'ORGANIZATION',
  'AMOUNT',
]);
export const ROLE_LABELS = Object.freeze({
  REQUESTER: 'Requester (employee number)',
  RECORD_REFERENCE: 'Record reference',
  REQUEST_DATE: 'Request date',
  TITLE: 'Request title',
  DEPARTMENT: 'Department',
  DIVISION: 'Division',
  ORGANIZATION: 'Organization',
  AMOUNT: 'Amount',
});
export const STATUS_OUTCOMES = Object.freeze([
  'DRAFT',
  'IN_PROCESS',
  'APPROVED',
  'REJECTED',
  'RETURNED',
  'CANCELLED',
]);
export const REQUIRED_STATUS_OUTCOMES = Object.freeze(['IN_PROCESS', 'APPROVED', 'REJECTED']);
export const MAX_LINE_ROWS = 200;

/** Workflow field type of an Oracle column type, or null when the type cannot be mapped. */
export function columnType(dataType) {
  if (/^(N?VARCHAR2|N?CHAR)$/.test(dataType)) return 'STRING';
  if (/^(NUMBER|FLOAT|BINARY_FLOAT|BINARY_DOUBLE|INTEGER)$/.test(dataType)) return 'NUMBER';
  if (dataType === 'DATE' || dataType.startsWith('TIMESTAMP')) return 'DATE';
  return null; // LOB, RAW, LONG, XMLTYPE, ...: not mappable
}

/** "REQUESTER_NAME" → "Requester name" (used when the dictionary has no column comment). */
export function defaultLabel(columnName) {
  const text = columnName.toLowerCase().replace(/_+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Every Oracle object a mapping references (main, lookups, lines). */
export function referencedObjects(config) {
  return [
    ...new Set([
      config.main.object,
      ...config.lookups.map((l) => l.object),
      ...config.lines.map((l) => l.object),
    ]),
  ];
}

const finding = (severity, path, code, message) => ({ severity, path, code, message });

/**
 * @param {object} config structurally valid mapping config
 * @param {Map<string, object|null>} dictionary objectName → describeObject() result (or null)
 * @param {object} [options]
 * @param {(name: string) => boolean} [options.isAllowedObject] owner/prefix allowlist check
 * @returns {object[]} findings
 */
export function validateMapping(config, dictionary, { isAllowedObject = () => true } = {}) {
  const findings = [];
  const error = (path, code, message) => findings.push(finding('ERROR', path, code, message));
  const warn = (path, code, message) => findings.push(finding('WARNING', path, code, message));
  const advanced = config.mode === 'ADVANCED';

  const objectOf = (name, path) => {
    if (!isAllowedObject(name)) {
      error(path, 'OBJECT_NOT_ALLOWED', `${name} cannot be used as a workflow data source.`);
      return null;
    }
    const object = dictionary.get(name);
    if (!object) {
      error(path, 'OBJECT_NOT_FOUND', `${name} does not exist (or is not readable) in ${OWNER}.`);
      return null;
    }
    if (!object.valid)
      warn(path, 'OBJECT_INVALID', `${name} is currently INVALID in the database.`);
    return object;
  };
  const columnOf = (object, column, path) => {
    if (!object) return null;
    const found = object.columns.find((c) => c.name === column);
    if (!found) {
      error(path, 'COLUMN_NOT_FOUND', `${object.objectName} has no column ${column}.`);
      return null;
    }
    if (!columnType(found.dataType)) {
      error(
        path,
        'COLUMN_TYPE_UNSUPPORTED',
        `${object.objectName}.${column} (${found.dataType}) cannot be used.`,
      );
      return null;
    }
    return found;
  };
  const isUniqueOn = (object, columns) =>
    Boolean(
      object?.uniqueKeys.some(
        (key) => key.columns.length && key.columns.every((c) => columns.includes(c)),
      ),
    );

  // --- main record and key -----------------------------------------------------------------------
  const main = objectOf(config.main.object, 'main.object');
  const keyColumns = config.main.key.map((column, i) => columnOf(main, column, `main.key[${i}]`));
  if (new Set(config.main.key).size !== config.main.key.length) {
    error('main.key', 'KEY_DUPLICATE_COLUMN', 'A key column is listed twice.');
  }
  if (main && keyColumns.every(Boolean)) {
    if (keyColumns.some((c) => c.nullable)) {
      warn('main.key', 'KEY_NULLABLE', 'A record key column allows empty values.');
    }
    if (!isUniqueOn(main, config.main.key)) {
      if (config.main.keyAttested) {
        warn(
          'main.key',
          'KEY_ATTESTED',
          'The database does not enforce this key; the form owner has confirmed it identifies one record.',
        );
      } else {
        error(
          'main.key',
          'KEY_NOT_ENFORCED',
          'The database does not enforce these key columns as unique. Choose an enforced key, or confirm with the form owner that it identifies exactly one record.',
        );
      }
    }
  }

  // --- lookups (single related records) ----------------------------------------------------------
  const sources = new Map([['main', { kind: 'main', object: main }]]);
  const ids = new Set(['main']);
  for (const [i, lookup] of config.lookups.entries()) {
    const path = `lookups[${i}]`;
    if (ids.has(lookup.id))
      error(`${path}.id`, 'DUPLICATE_ID', `The name "${lookup.id}" is used twice.`);
    ids.add(lookup.id);
    if (!advanced && lookup.parent !== 'main') {
      error(
        `${path}.parent`,
        'ADVANCED_REQUIRED',
        'Linking from another related record needs Advanced mode.',
      );
    }
    const parent = sources.get(lookup.parent);
    if (!parent || parent.kind === 'line') {
      // Lookups are declared after the source they link from, so the graph cannot contain a cycle.
      error(
        `${path}.parent`,
        'PARENT_UNKNOWN',
        `"${lookup.parent}" must be the main record or an earlier related record.`,
      );
    }
    const target = objectOf(lookup.object, `${path}.object`);
    validateJoin(lookup.join, parent?.object, target, path);
    if (
      target &&
      lookup.join.length &&
      !isUniqueOn(
        target,
        lookup.join.map((j) => j.column),
      )
    ) {
      warn(
        `${path}.join`,
        'LOOKUP_NOT_ENFORCED_UNIQUE',
        `${lookup.object} does not enforce one row per ${lookup.join.map((j) => j.column).join(' + ')}; a record that matches several rows is reported as an error, never guessed.`,
      );
    }
    sources.set(lookup.id, { kind: 'lookup', object: target });
  }

  // --- lines (repeating detail rows) -------------------------------------------------------------
  if (!advanced && config.lines.length) {
    error('lines', 'ADVANCED_REQUIRED', 'Detail lines need Advanced mode.');
  }
  for (const [i, line] of config.lines.entries()) {
    const path = `lines[${i}]`;
    if (ids.has(line.id))
      error(`${path}.id`, 'DUPLICATE_ID', `The name "${line.id}" is used twice.`);
    ids.add(line.id);
    const target = objectOf(line.object, `${path}.object`);
    validateJoin(line.join, main, target, path);
    for (const [j, order] of line.orderBy.entries())
      columnOf(target, order.column, `${path}.orderBy[${j}]`);
    sources.set(line.id, { kind: 'line', object: target });
  }

  function validateJoin(join, parentObject, target, path) {
    for (const [j, pair] of join.entries()) {
      const from = columnOf(parentObject, pair.parentColumn, `${path}.join[${j}].parentColumn`);
      const to = columnOf(target, pair.column, `${path}.join[${j}].column`);
      if (!from || !to) continue;
      const kinds = [columnType(from.dataType), columnType(to.dataType)];
      if (kinds[0] === kinds[1]) continue;
      if (kinds.includes('DATE')) {
        error(
          `${path}.join[${j}]`,
          'JOIN_TYPE_MISMATCH',
          `${pair.parentColumn} (${from.dataType}) and ${pair.column} (${to.dataType}) are different kinds of value.`,
        );
      } else {
        warn(
          `${path}.join[${j}]`,
          'JOIN_CONVERTS',
          `${pair.parentColumn} (${from.dataType}) is matched to ${pair.column} (${to.dataType}) as text; values such as "02280" and "2280" do not match.`,
        );
      }
    }
  }

  // --- fields ------------------------------------------------------------------------------------
  const keys = new Set();
  const roles = new Map();
  for (const [i, field] of config.fields.entries()) {
    const path = `fields[${i}]`;
    if (keys.has(field.key))
      error(`${path}.key`, 'DUPLICATE_FIELD', `The field name "${field.key}" is used twice.`);
    keys.add(field.key);
    const source = sources.get(field.source);
    if (!source) {
      error(`${path}.source`, 'SOURCE_UNKNOWN', `"${field.source}" is not part of this mapping.`);
      continue;
    }
    const column = columnOf(source.object, field.column, `${path}.column`);
    if (column && columnType(column.dataType) !== field.type) {
      error(
        `${path}.type`,
        'FIELD_TYPE_MISMATCH',
        `${field.column} holds ${columnType(column.dataType)} values, not ${field.type}.`,
      );
    }
    if (field.role) {
      if (source.kind === 'line') {
        error(
          `${path}.role`,
          'ROLE_ON_LINE',
          'A business role must come from the main record or a related record, not from detail lines.',
        );
      }
      if (roles.has(field.role)) {
        error(
          `${path}.role`,
          'ROLE_DUPLICATE',
          `${ROLE_LABELS[field.role]} is assigned to two fields.`,
        );
      }
      roles.set(field.role, field);
    }
  }
  if (!config.fields.length)
    error('fields', 'FIELDS_MISSING', 'Choose at least one business field.');
  if (!roles.has('REQUESTER')) {
    error(
      'fields',
      'ROLE_MISSING_REQUESTER',
      'Mark the field holding the requester employee number with the Requester role.',
    );
  }
  if (!roles.has('RECORD_REFERENCE')) {
    warn(
      'fields',
      'ROLE_MISSING_REFERENCE',
      'No Record reference field: emails and lists will show the record key instead.',
    );
  }

  // --- status ------------------------------------------------------------------------------------
  const statusColumn = columnOf(main, config.status.column, 'status.column');
  if (statusColumn && columnType(statusColumn.dataType) !== 'STRING') {
    error('status.column', 'STATUS_NOT_TEXT', 'The status column must hold text values.');
  }
  for (const outcome of REQUIRED_STATUS_OUTCOMES) {
    if (!config.status.values[outcome]) {
      error(
        `status.values.${outcome}`,
        'STATUS_VALUE_MISSING',
        `Map the stored value for ${outcome.replace('_', ' ').toLowerCase()}.`,
      );
    }
  }
  const stored = Object.entries(config.status.values).filter(([, value]) => value);
  const byValue = new Map();
  for (const [outcome, value] of stored) {
    if (byValue.has(value)) {
      error(
        `status.values.${outcome}`,
        'STATUS_VALUE_DUPLICATE',
        `"${value}" is mapped to both ${byValue.get(value)} and ${outcome}.`,
      );
    }
    byValue.set(value, outcome);
  }

  // --- scope -------------------------------------------------------------------------------------
  if (config.scope.type === 'FIELD') {
    const field = config.fields.find((f) => f.key === config.scope.field);
    if (!field)
      error(
        'scope.field',
        'SCOPE_FIELD_UNKNOWN',
        'The organization scope must be one of the mapped fields.',
      );
    else if (sources.get(field.source)?.kind === 'line') {
      error(
        'scope.field',
        'SCOPE_ON_LINE',
        'The organization scope cannot come from detail lines.',
      );
    }
  }
  return findings;
}

export const hasErrors = (findings) => findings.some((f) => f.severity === 'ERROR');

/** Columns each source must read: fields, join parents, key and status. */
export function columnsBySource(config) {
  const need = new Map();
  const add = (source, column) => {
    if (!need.has(source)) need.set(source, new Set());
    need.get(source).add(column);
  };
  config.main.key.forEach((c) => add('main', c));
  add('main', config.status.column);
  for (const lookup of config.lookups)
    lookup.join.forEach((j) => add(lookup.parent, j.parentColumn));
  for (const line of config.lines) line.join.forEach((j) => add('main', j.parentColumn));
  for (const field of config.fields) add(field.source, field.column);
  return need;
}

const pad = (n) => String(n).padStart(2, '0');
/**
 * Business value as JSON. Oracle DATE has no time zone and the driver builds a JS Date in the
 * server's local zone, so its calendar fields are read locally: "2026-11-23" (midnight) or
 * "2026-11-23 14:05:00" — never shifted to UTC.
 */
export function plain(value) {
  if (!(value instanceof Date)) return value ?? null;
  const day = `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  const time = `${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
  return time === '00:00:00' ? day : `${day} ${time}`;
}
// Linking values are bound as text (numbers) so a NUMBER/VARCHAR2 join never converts the column:
// Oracle converts a text bind to NUMBER for a number column and compares text columns exactly.
const bindable = (value) => (typeof value === 'number' ? String(value) : value);

/**
 * Reads one business record through `fetchRows(spec)` where spec is
 * `{ owner, object, columns, where: [{column, value}], orderBy, limit }` and returns
 * `{ found, key, status, values, lines, truncated, issues }`. `values` maps header field keys to
 * values; `lines` maps line ids to arrays of `{ fieldKey: value }`. Issues are
 * `{ severity, code, source, message }`; an ERROR issue means the record cannot be routed.
 */
export async function assembleRecord(fetchRows, config, keyValues) {
  const need = columnsBySource(config);
  const issues = [];
  const rowsBySource = new Map();
  const issue = (severity, code, source, message) =>
    issues.push({ severity, code, source, message });

  const mainRows = await fetchRows({
    owner: OWNER,
    object: config.main.object,
    columns: [...need.get('main')],
    where: config.main.key.map((column) => ({ column, value: bindable(keyValues[column]) })),
    limit: 2,
  });
  if (!mainRows.length)
    return {
      found: false,
      key: keyValues,
      status: null,
      values: {},
      lines: {},
      truncated: {},
      issues,
    };
  if (mainRows.length > 1) {
    issue('ERROR', 'RECORD_AMBIGUOUS', 'main', 'More than one record matches this key.');
    return {
      found: true,
      key: keyValues,
      status: null,
      values: {},
      lines: {},
      truncated: {},
      issues,
    };
  }
  rowsBySource.set('main', mainRows[0]);

  const requesterCreatorLookup = (source) =>
    config.lookups.find(
      (lookup) =>
        lookup.id === source &&
        lookup.parent === 'main' &&
        lookup.join.length === 1 &&
        lookup.join[0].parentColumn.trim().toUpperCase() === 'CREATED_BY' &&
        config.fields.some((field) => field.role === 'REQUESTER' && field.source === lookup.id),
    );

  for (const lookup of config.lookups) {
    const parent = rowsBySource.get(lookup.parent);
    const values = lookup.join.map((j) => parent?.[j.parentColumn] ?? null);
    const label = lookup.label || lookup.id;
    if (!parent || values.some((v) => v === null)) {
      rowsBySource.set(lookup.id, null);
      if (lookup.required)
        issue('ERROR', 'LOOKUP_MISSING', lookup.id, `${label}: the linking value is empty.`);
      continue;
    }
    const found = await fetchRows({
      owner: OWNER,
      object: lookup.object,
      columns: [...(need.get(lookup.id) ?? new Set([lookup.join[0].column]))],
      where: lookup.join.map((j, i) => ({ column: j.column, value: bindable(values[i]) })),
      limit: 2,
    });
    if (found.length > 1) {
      if (requesterCreatorLookup(lookup.id)) {
        issue(
          'WARNING',
          'REQUESTER_IDENTITY_FALLBACK',
          lookup.id,
          `${label}: this creator ID does not resolve through one lookup row; V2 will check it against current employee identities.`,
        );
      } else {
        issue(
          'ERROR',
          'LOOKUP_AMBIGUOUS',
          lookup.id,
          `${label}: several rows match, so the right one cannot be chosen.`,
        );
      }
      rowsBySource.set(lookup.id, null);
    } else if (!found.length) {
      rowsBySource.set(lookup.id, null);
      if (requesterCreatorLookup(lookup.id)) {
        issue(
          'WARNING',
          'REQUESTER_IDENTITY_FALLBACK',
          lookup.id,
          `${label}: no row matches this creator ID; V2 will check it against current employee identities.`,
        );
      } else {
        issue(
          lookup.required ? 'ERROR' : 'WARNING',
          'LOOKUP_NOT_FOUND',
          lookup.id,
          `${label}: no matching row.`,
        );
      }
    } else {
      rowsBySource.set(lookup.id, found[0]);
    }
  }

  const values = {};
  for (const field of config.fields) {
    if (config.lines.some((l) => l.id === field.source)) continue;
    const creatorLookup = field.role === 'REQUESTER' ? requesterCreatorLookup(field.source) : null;
    const sourceValue = creatorLookup
      ? rowsBySource.get(creatorLookup.parent)?.[creatorLookup.join[0].parentColumn]
      : rowsBySource.get(field.source)?.[field.column];
    values[field.key] = plain(sourceValue);
  }

  const lines = {};
  const truncated = {};
  for (const line of config.lines) {
    const main = rowsBySource.get('main');
    const lineFields = config.fields.filter((f) => f.source === line.id);
    const columns = [...new Set([...lineFields.map((f) => f.column), line.join[0].column])];
    const found = await fetchRows({
      owner: OWNER,
      object: line.object,
      columns,
      where: line.join.map((j) => ({ column: j.column, value: bindable(main[j.parentColumn]) })),
      orderBy: line.orderBy,
      limit: line.maxRows + 1,
    });
    truncated[line.id] = found.length > line.maxRows;
    if (truncated[line.id]) {
      issue(
        'WARNING',
        'LINES_TRUNCATED',
        line.id,
        `${line.label || line.id}: only the first ${line.maxRows} rows are used.`,
      );
    }
    lines[line.id] = found
      .slice(0, line.maxRows)
      .map((row) => Object.fromEntries(lineFields.map((f) => [f.key, plain(row[f.column])])));
  }

  const storedStatus = rowsBySource.get('main')[config.status.column] ?? null;
  const outcome =
    Object.entries(config.status.values).find(([, value]) => value === storedStatus)?.[0] ?? null;
  if (storedStatus !== null && !outcome) {
    issue(
      'WARNING',
      'STATUS_UNMAPPED',
      'main',
      `The stored status "${storedStatus}" is not mapped.`,
    );
  }
  return {
    found: true,
    key: keyValues,
    status: { stored: storedStatus, outcome },
    values,
    lines,
    truncated,
    issues,
  };
}
