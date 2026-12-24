import oracledb from 'oracledb';
import {
  ORACLE_ID_COLUMN as ID,
  executeRows as rows,
  searchPattern,
} from '../../database/queryHelpers.js';
import { DIVISION_ALIASES, fieldsOf } from './quality.forms.js';

/*
 * SQL of the three Quality & Technical forms, built from quality.forms.js. Table and column names
 * come only from that definition; every value is bound. Numbers are bound as text because the CI3
 * tables keep them in VARCHAR2 columns. Never commits: the service owns the transaction.
 */
const YES = ['YES', 'Y', 'CHECKED', '1'];
const COLUMN_KINDS = ['text', 'decimal', 'integer', 'date', 'pick', 'codes'];
const NUMBERS = ['decimal', 'integer'];
const FETCH = Object.freeze({ HEADER_ID: ID, VERSION_NO: ID, CREATED_BY: ID });

const upper = (value) =>
  String(value ?? '')
    .trim()
    .toUpperCase();
const textOf = (value) => (value === null || value === undefined ? '' : String(value).trim());

// --- stored value → API value ------------------------------------------------------------------
const MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
/** The ISO date of a text date (10-SEP-2025, 10-SEP-25 or ISO); '' when it is not one. */
export function parseTextDate(value) {
  const text = upper(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const match = /^(\d{1,2})-([A-Z]{3})-(\d{2}|\d{4})$/.exec(text);
  const month = match ? MONTHS.indexOf(match[2]) + 1 : 0;
  if (!month) return '';
  const year = match[3].length === 2 ? `20${match[3]}` : match[3];
  return `${year}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}`;
}
const numberText = (value) => {
  const text = textOf(value);
  return text !== '' && Number.isFinite(Number(text)) ? String(Number(text)) : text;
};
export function readDivision(value) {
  const text = upper(value);
  return Object.keys(DIVISION_ALIASES).find((code) => DIVISION_ALIASES[code].includes(text)) ?? '';
}
function readPick(field, value) {
  const text = textOf(value);
  if (field.column === 'DIVISION') return readDivision(text);
  const alias = field.aliases?.[text.toLowerCase()];
  if (alias) return alias;
  return field.values.find((item) => item.toLowerCase() === text.toLowerCase()) ?? '';
}
function readField(field, row) {
  if (field.kind === 'codes')
    return Object.keys(field.columns).filter((code) =>
      YES.includes(upper(row[field.columns[code]])),
    );
  const value = row[field.column];
  if (field.kind === 'date') return field.stored === 'text' ? parseTextDate(value) : textOf(value);
  if (NUMBERS.includes(field.kind)) return numberText(value);
  return field.kind === 'pick' ? readPick(field, value) : textOf(value);
}

// --- select lists ------------------------------------------------------------------------------
const columnsOf = (field) =>
  ['codes', 'evidence'].includes(field.kind)
    ? Object.values(field.columns)
    : field.column
      ? [field.column]
      : [];
const isNativeDate = (field) => field.kind === 'date' && field.stored !== 'text';

function selectList(form, { evidence }) {
  return Object.values(fieldsOf(form))
    .filter((field) => evidence || field.kind !== 'evidence')
    .flatMap((field) =>
      columnsOf(field).map((column) =>
        isNativeDate(field)
          ? `TO_CHAR(t.${column}, 'YYYY-MM-DD') AS ${column}`
          : `t.${column} AS ${column}`,
      ),
    )
    .join(', ');
}
const isOurs = (form, alias = 't') => `${alias}.${form.origin.column} = '${form.origin.value}'`;
const statusSql = `CASE UPPER(REPLACE(REPLACE(t.STATUS, ' '), '_'))
         WHEN 'APPROVED' THEN 'APPROVED' WHEN 'REJECTED' THEN 'REJECTED'
         WHEN 'INPROCESS' THEN 'INPROCESS' ELSE 'DRAFT' END`;
const latestSql = (form) =>
  form.version
    ? `CASE WHEN EXISTS (SELECT 1 FROM ${form.table} n
                         WHERE n.${form.number.column} = t.${form.number.column}
                           AND NVL(n.${form.version}, 1) > NVL(t.${form.version}, 1))
            THEN 'N' ELSE 'Y' END`
    : `'Y'`;

/** What an in-process record waits for: its first empty section, otherwise the approval. */
function waitingSql(form) {
  const empty = (section) =>
    Object.values(section.fields)
      .flatMap((field) => {
        if (field.kind === 'files')
          return `NOT EXISTS (SELECT 1 FROM XXZP_ALL_ATTACHMENTS a
                               WHERE a.FORM_HEADER_ID = t.HEADER_ID AND a.FORM_NAME = '${field.code}')`;
        if (field.kind === 'answers')
          return `NOT EXISTS (SELECT 1 FROM ${field.table} a
                               WHERE a.VAL_HEADER_ID = t.HEADER_ID AND a.STATUS IS NOT NULL)`;
        return columnsOf(field).map((column) => `t.${column} IS NULL`);
      })
      .join(' AND ');
  const cases = form.sections
    .filter((section) => section.phase !== 'request')
    .map((section) => `WHEN ${empty(section)} THEN '${section.owner ?? 'RESULTS'}'`)
    .join(' ');
  return `CASE WHEN ${statusSql} <> 'INPROCESS' THEN NULL ${cases} ELSE 'APPROVAL' END`;
}

const metaList = (
  form,
) => `t.HEADER_ID, t.UUID AS RECORD_UUID, t.${form.number.column} AS RECORD_NO,
       ${form.version ? `NVL(t.${form.version}, 1)` : '1'} AS VERSION_NO,
       ${statusSql} AS RECORD_STATUS, t.CREATED_BY, ${latestSql(form)} AS IS_LATEST,
       TO_CHAR(t.${form.audit.at}, 'YYYY-MM-DD') AS RECORD_CREATED,
       TO_CHAR(NVL(t.${form.audit.updatedAt}, t.${form.audit.at}), 'YYYY-MM-DD') AS RECORD_UPDATED,
       CASE WHEN ${isOurs(form)} THEN 'N' ELSE 'Y' END AS IS_LEGACY`;
// CI3 copied some rows, so a HEADER_ID can occur more than once: one row of each is shown.
const onePerId = (form) =>
  `t.ROWID IN (SELECT MAX(d.ROWID) FROM ${form.table} d GROUP BY d.HEADER_ID)`;
// This application stores the employee number in CREATED_BY, CI3 its own user id.
const withName = (inner) => `SELECT r.*,
       CASE WHEN r.IS_LEGACY = 'N'
            THEN (SELECT MAX(e.FULL_NAME) FROM XX_DIGI_EMP_MASTER e
                   WHERE e.EMPLOYEE_NUMBER = TO_CHAR(r.CREATED_BY))
            ELSE (SELECT MAX(e.FULL_NAME) FROM XX_DIGI_EMP_MASTER e WHERE e.USER_ID = r.CREATED_BY)
       END AS CREATED_NAME
  FROM (${inner}) r`;

function mapRecord(form, row) {
  const fields = fieldsOf(form);
  const values = Object.fromEntries(
    Object.entries(fields)
      .filter(([, field]) => COLUMN_KINDS.includes(field.kind))
      .map(([name, field]) => [name, readField(field, row)]),
  );
  return {
    id: String(row.HEADER_ID),
    number: textOf(row.RECORD_NO) || String(row.HEADER_ID),
    version: Number(row.VERSION_NO) || 1,
    latest: row.IS_LATEST === 'Y',
    status: row.RECORD_STATUS,
    createdBy: textOf(row.CREATED_NAME) || (form.owner ? values[form.owner] : ''),
    createdAt: row.RECORD_CREATED ?? '',
    updatedAt: row.RECORD_UPDATED ?? '',
    waitingOn: row.WAITING_ON ?? '',
    legacy: row.IS_LEGACY === 'Y',
    creatorId: textOf(row.CREATED_BY),
    uuid: textOf(row.RECORD_UUID),
    fields: values,
  };
}

// --- reads -------------------------------------------------------------------------------------
export async function findRecord(connection, form, id) {
  const [row] = await rows(
    connection,
    withName(`SELECT ${metaList(form)}, ${waitingSql(form)} AS WAITING_ON,
       ${selectList(form, { evidence: true })}
  FROM ${form.table} t WHERE t.HEADER_ID = :id AND ${onePerId(form)}`),
    { id },
    FETCH,
  );
  if (!row) return null;
  const record = mapRecord(form, row);
  for (const [name, field] of Object.entries(fieldsOf(form))) {
    if (field.kind === 'evidence')
      record.fields[name] = Object.fromEntries(
        Object.entries(field.columns)
          .filter(([, column]) => textOf(row[column]))
          .map(([code, column]) => [code, { remarks: textOf(row[column]), files: [] }]),
      );
  }
  return record;
}

export async function listRecords(connection, form, { filters, page, pageSize }) {
  const fields = fieldsOf(form);
  const where = [onePerId(form)];
  const binds = {};
  if (filters.status) {
    where.push(`${statusSql} = :status`);
    binds.status = filters.status;
  }
  for (const name of form.filters) {
    const value = filters[name];
    if (!value) continue;
    const field = fields[name];
    const accepted =
      name === 'division'
        ? DIVISION_ALIASES[value]
        : [
            value,
            ...Object.keys(field.aliases ?? {}).filter((key) => field.aliases[key] === value),
          ].map((item) => item.toUpperCase());
    where.push(
      `UPPER(TRIM(t.${field.column})) IN (${accepted.map((_, i) => `:${name}${i}`).join(', ')})`,
    );
    accepted.forEach((item, i) => (binds[`${name}${i}`] = item));
  }
  if (filters.q) {
    const columns = [form.number.column, ...form.search];
    where.push(
      `(${columns.map((column) => `UPPER(t.${column}) LIKE :q ESCAPE '\\'`).join(' OR ')})`,
    );
    binds.q = searchPattern(filters.q);
  }
  if (filters.from) {
    where.push(`t.${form.audit.at} >= TO_DATE(:fromDate, 'YYYY-MM-DD')`);
    binds.fromDate = filters.from;
  }
  if (filters.to) {
    where.push(`t.${form.audit.at} < TO_DATE(:toDate, 'YYYY-MM-DD') + 1`);
    binds.toDate = filters.to;
  }
  if (filters.waitingOn) {
    where.push(`${waitingSql(form)} = :waitingOn`);
    binds.waitingOn = filters.waitingOn;
  }
  const condition = where.join('\n   AND ');
  const result = await rows(
    connection,
    withName(`SELECT ${metaList(form)}, ${waitingSql(form)} AS WAITING_ON,
       ${selectList(form, { evidence: false })}, COUNT(*) OVER () AS TOTAL_ROWS
  FROM ${form.table} t WHERE ${condition}
 ORDER BY t.${form.audit.at} DESC NULLS LAST, t.HEADER_ID DESC
OFFSET :skip ROWS FETCH NEXT :take ROWS ONLY`) +
      ' ORDER BY r.RECORD_CREATED DESC NULLS LAST, r.HEADER_ID DESC',
    { ...binds, skip: (page - 1) * pageSize, take: pageSize },
    // Sorted by number inside; the outer sort must stay numeric too.
    { VERSION_NO: ID, CREATED_BY: ID, HEADER_ID: ID },
  );
  let total = result[0]?.TOTAL_ROWS ?? 0;
  // A page past the end has no row to carry the total.
  if (!result.length && page > 1) {
    const [count] = await rows(
      connection,
      `SELECT COUNT(*) AS TOTAL_ROWS FROM ${form.table} t WHERE ${condition}`,
      binds,
    );
    total = count.TOTAL_ROWS;
  }
  return { items: result.map((row) => mapRecord(form, row)), total };
}

const LINE_SELECT = `SELECT LINE_NO, TYPE, ITEM, DESCRIPTION, DOSAGE, KG, ACTUAL_KG, COMMENTS`;
export async function listLines(connection, field, id) {
  const result = await rows(
    connection,
    `${LINE_SELECT} FROM ${field.table} WHERE FORM_HEADER_ID = :id`,
    { id },
  );
  const rank = (row) => {
    const type = field.types.indexOf(textOf(row.TYPE));
    return (
      (type < 0 ? field.types.length : type) * 1000 + Number(/\d+$/.exec(row.LINE_NO)?.[0] ?? 0)
    );
  };
  return result
    .sort((a, b) => rank(a) - rank(b))
    .map((row) => ({
      type: textOf(row.TYPE),
      item: textOf(row.ITEM),
      description: textOf(row.DESCRIPTION),
      dosage: numberText(row.DOSAGE),
      kg: numberText(row.KG),
      actualKg: numberText(row.ACTUAL_KG),
      comments: textOf(row.COMMENTS),
    }));
}

/** { '<stage>.<equipment>': { index: answer } } of one checklist stage. */
export async function listAnswers(connection, field, id) {
  const result = await rows(
    connection,
    `SELECT VAL_TYPE, STATUS FROM ${field.table} WHERE VAL_HEADER_ID = :id
      ORDER BY VAL_TYPE, HEADER_ID`,
    { id },
  );
  const answers = {};
  const position = {};
  for (const row of result) {
    const key = `${field.stage}.${textOf(row.VAL_TYPE)}`;
    const index = position[key] ?? 0;
    position[key] = index + 1;
    const value = upper(row.STATUS);
    if (field.values.includes(value)) (answers[key] ??= {})[index] = value;
  }
  return answers;
}

const consumptionSource = (form) =>
  form.consumption.table === 'CONSUMPTION_REP'
    ? {
        columns: ['MAT_CODE', 'MAT_DESC', 'MAT_QTY', 'MAT_REMARK'],
        // One CI3 row per request under the request's own id; ours belong by the record's UUID.
        where: (record) =>
          record.legacy
            ? `c.HEADER_ID = :id AND NOT EXISTS (SELECT 1 FROM ${form.table} v
                 WHERE v.UUID = c.UUID AND ${isOurs(form, 'v')})`
            : 'c.UUID = :id',
        key: (record) => (record.legacy ? record.id : record.uuid),
      }
    : {
        columns: ['MATERIAL_CODE', 'DESCRIPTION', 'QTY', 'REMARKS'],
        where: () => 'c.TRIAL_HEADER_ID = :id',
        key: (record) => record.id,
      };
export async function listConsumption(connection, form, record) {
  if (form.consumption.kind !== 'rows') return [];
  const source = consumptionSource(form);
  const [code, description, quantity, remarks] = source.columns;
  const result = await rows(
    connection,
    `SELECT c.${code} AS CODE, c.${description} AS DESCRIPTION, c.${quantity} AS QUANTITY,
            c.${remarks} AS REMARKS
       FROM ${form.consumption.table} c WHERE ${source.where(record)} ORDER BY c.HEADER_ID`,
    { id: source.key(record) },
  );
  return result.map((row) => ({
    code: textOf(row.CODE),
    description: textOf(row.DESCRIPTION),
    quantity: textOf(row.QUANTITY),
    remarks: textOf(row.REMARKS),
  }));
}

/** Every FORM_NAME of a form's files: { code: { field, evidence? } }. */
export function fileCodes(form) {
  const codes = {};
  for (const [name, field] of Object.entries(fieldsOf(form))) {
    if (field.kind === 'files') codes[field.code] = { field: name };
    if (field.kind === 'evidence')
      for (const code of Object.keys(field.columns))
        codes[`${field.prefix}${code}`] = { field: name, evidence: code };
  }
  return codes;
}
const inCodes = (codes) => ({
  sql: codes.map((_, i) => `:code${i}`).join(', '),
  binds: Object.fromEntries(codes.map((code, i) => [`code${i}`, code])),
});
export async function listFiles(connection, form, id) {
  const { sql, binds } = inCodes(Object.keys(fileCodes(form)));
  const result = await rows(
    connection,
    `SELECT DISTINCT HEADER_ID, UUID, FORM_NAME, FILE_NAME FROM XXZP_ALL_ATTACHMENTS
      WHERE FORM_HEADER_ID = :id AND FORM_NAME IN (${sql}) ORDER BY HEADER_ID`,
    { id, ...binds },
  );
  return result.map((row) => ({
    uuid: textOf(row.UUID),
    code: row.FORM_NAME,
    fileName: textOf(row.FILE_NAME),
  }));
}
export async function findFile(connection, form, { id, fileId }) {
  const { sql, binds } = inCodes(Object.keys(fileCodes(form)));
  const [row] = await rows(
    connection,
    `SELECT UUID, FORM_NAME, FILE_NAME FROM XXZP_ALL_ATTACHMENTS
      WHERE FORM_HEADER_ID = :id AND UUID = :fileId AND FORM_NAME IN (${sql})`,
    { id, fileId, ...binds },
  );
  return row ? { uuid: row.UUID, code: row.FORM_NAME, fileName: textOf(row.FILE_NAME) } : null;
}

// --- writes ------------------------------------------------------------------------------------
/** Locks one record of this application; false when there is none (unknown, or a CI3 row). */
export async function lockRecord(connection, form, id) {
  const result = await rows(
    connection,
    `SELECT t.HEADER_ID FROM ${form.table} t WHERE t.HEADER_ID = :id AND ${isOurs(form)} FOR UPDATE`,
    { id },
    { HEADER_ID: ID },
  );
  return result.length === 1;
}

const DATE_IN = (bind) => `TO_DATE(:${bind}, 'YYYY-MM-DD')`;
const storedNumber = (value) => (value === null || value === undefined ? null : String(value));
const legacyDate = (iso) =>
  iso ? `${iso.slice(8, 10)}-${MONTHS[Number(iso.slice(5, 7)) - 1]}-${iso.slice(0, 4)}` : null;

/** [{ column, value, sql? }] of the given field values (lines, answers and files excluded). */
export function columnValues(form, values) {
  const fields = fieldsOf(form);
  return Object.entries(values).flatMap(([name, value]) => {
    const field = fields[name];
    if (field.kind === 'codes')
      return Object.entries(field.columns).map(([code, column]) => ({
        column,
        value: value.includes(code) ? 'yes' : null,
      }));
    if (field.kind === 'evidence')
      return Object.entries(field.columns).map(([code, column]) => ({
        column,
        value: value[code]?.remarks || null,
      }));
    if (!field.column) return [];
    if (NUMBERS.includes(field.kind)) return [{ column: field.column, value: storedNumber(value) }];
    if (field.kind === 'date' && field.stored === 'text')
      return [{ column: field.column, value: legacyDate(value) }];
    return [{ column: field.column, value: value || null, isDate: isNativeDate(field) }];
  });
}
const bindsOf = (columns) => Object.fromEntries(columns.map(({ value }, i) => [`v${i}`, value]));
const bindSql = ({ isDate }, i) => (isDate ? DATE_IN(`v${i}`) : `:v${i}`);

export async function insertRecord(
  connection,
  form,
  { uuid, values, version, creatorId, sourceId = null },
) {
  const columns = columnValues(form, values);
  const names = ['UUID', 'STATUS', form.origin.column, form.audit.by, form.audit.at];
  const inserted = [':uuid', "'DRAFT'", `'${form.origin.value}'`, ':creatorId', 'SYSDATE'];
  if (form.version) {
    names.push(form.version);
    inserted.push(':version');
  }
  if (form.source) {
    names.push(form.source);
    inserted.push(':sourceId');
  }
  const result = await connection.execute(
    `INSERT INTO ${form.table} (${[...names, ...columns.map((item) => item.column)].join(', ')})
     VALUES (${[...inserted, ...columns.map(bindSql)].join(', ')})
     RETURNING HEADER_ID INTO :id`,
    {
      uuid,
      creatorId,
      ...(form.version && { version }),
      ...(form.source && { sourceId }),
      ...bindsOf(columns),
      id: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 40 },
    },
  );
  return String(result.outBinds.id[0]);
}
export async function setNumber(connection, form, { id, number }) {
  await connection.execute(
    `UPDATE ${form.table} t SET ${form.number.column} = :recordNo
      WHERE t.HEADER_ID = :id AND ${isOurs(form)}`,
    { recordNo: number, id },
  );
}
/** Writes the given fields and the "last changed" columns. */
export async function updateRecord(connection, form, { id, values, actorId }) {
  const columns = columnValues(form, values);
  const sets = columns.map((item, i) => `${item.column} = ${bindSql(item, i)}`);
  const result = await connection.execute(
    `UPDATE ${form.table} t
        SET ${[...sets, `${form.audit.updatedBy} = :actorId`, `${form.audit.updatedAt} = SYSDATE`].join(', ')}
      WHERE t.HEADER_ID = :id AND ${isOurs(form)}`,
    { ...bindsOf(columns), actorId, id },
  );
  return result.rowsAffected === 1;
}
/** Workflow outcome → STATUS. */
export async function setStatus(connection, form, { id, status }) {
  const result = await connection.execute(
    `UPDATE ${form.table} t SET STATUS = :status WHERE t.HEADER_ID = :id AND ${isOurs(form)}`,
    { status, id },
  );
  return result.rowsAffected === 1;
}

export async function replaceLines(connection, field, { id, lines, actorId }) {
  await connection.execute(`DELETE FROM ${field.table} WHERE FORM_HEADER_ID = :id`, { id });
  if (!lines.length) return;
  const count = {};
  await connection.executeMany(
    `INSERT INTO ${field.table}
       (FORM_HEADER_ID, LINE_NO, TYPE, ITEM, DESCRIPTION, DOSAGE, KG, ACTUAL_KG, COMMENTS,
        CREATED_BY, CREATED_AT)
     VALUES (:id, :lineNo, :type, :item, :description, :dosage, :kg, :actualKg, :comments,
             :actorId, SYSDATE)`,
    lines.map((line) => ({
      id,
      lineNo: `${line.type}_${(count[line.type] = (count[line.type] ?? 0) + 1)}`,
      type: line.type,
      item: line.item || null,
      description: line.description || null,
      dosage: storedNumber(line.dosage),
      kg: storedNumber(line.kg),
      actualKg: storedNumber(line.actualKg),
      comments: line.comments || null,
      actorId,
    })),
    {
      bindDefs: {
        id: { type: oracledb.STRING, maxSize: 40 },
        lineNo: { type: oracledb.STRING, maxSize: 40 },
        type: { type: oracledb.STRING, maxSize: 40 },
        item: { type: oracledb.STRING, maxSize: 800 },
        description: { type: oracledb.STRING, maxSize: 4000 },
        dosage: { type: oracledb.STRING, maxSize: 40 },
        kg: { type: oracledb.STRING, maxSize: 40 },
        actualKg: { type: oracledb.STRING, maxSize: 40 },
        comments: { type: oracledb.STRING, maxSize: 2000 },
        actorId: { type: oracledb.STRING, maxSize: 40 },
      },
    },
  );
}

/** Replaces the answers of the equipment types present in `answers`. */
export async function replaceAnswers(connection, field, { id, uuid, answers, actorId }) {
  for (const [key, given] of Object.entries(answers)) {
    const equipment = key.slice(field.stage.length + 1);
    await connection.execute(
      `DELETE FROM ${field.table} WHERE VAL_HEADER_ID = :id AND VAL_TYPE = :equipment`,
      { id, equipment },
    );
    const numbers = Object.keys(given).map(Number);
    if (!numbers.length) continue;
    // Every question up to the last answered one gets a row, so the row's place is the question.
    const last = Math.max(...numbers);
    await connection.executeMany(
      `INSERT INTO ${field.table}
         (HEADER_ID, UUID, VAL_HEADER_ID, VAL_TYPE, STATUS, UPDATED_BY, UPDATED_AT)
       VALUES (:question, :uuid, :id, :equipment, :answer, :actorId, SYSDATE)`,
      Array.from({ length: last + 1 }, (_, index) => ({
        question: index + 1,
        uuid,
        id,
        equipment,
        answer: given[index] ?? null,
        actorId,
      })),
      {
        bindDefs: {
          question: { type: oracledb.NUMBER },
          uuid: { type: oracledb.STRING, maxSize: 36 },
          id: { type: oracledb.STRING, maxSize: 40 },
          equipment: { type: oracledb.STRING, maxSize: 20 },
          answer: { type: oracledb.STRING, maxSize: 5 },
          actorId: { type: oracledb.STRING, maxSize: 40 },
        },
      },
    );
  }
}

/** Replaces the consumption rows of a record of this application. */
export async function replaceConsumption(connection, form, { record, rows: given, actorId }) {
  const { table } = form.consumption;
  const byUuid = table === 'CONSUMPTION_REP';
  const owner = byUuid ? 'UUID' : 'TRIAL_HEADER_ID';
  const key = byUuid ? record.uuid : record.id;
  await connection.execute(`DELETE FROM ${table} WHERE ${owner} = :key`, { key });
  if (!given.length) return;
  const { columns } = consumptionSource(form);
  await connection.executeMany(
    `INSERT INTO ${table} (${owner}, ${columns.join(', ')}, CREATED_BY, CREATED_AT)
     VALUES (:key, :code, :description, :quantity, :remarks, :actorId, SYSDATE)`,
    given.map((row) => ({
      key,
      code: row.code || null,
      description: row.description || null,
      quantity: storedNumber(row.quantity),
      remarks: row.remarks || null,
      actorId,
    })),
    {
      bindDefs: {
        key: { type: oracledb.STRING, maxSize: 40 },
        code: { type: oracledb.STRING, maxSize: 800 },
        description: { type: oracledb.STRING, maxSize: 800 },
        quantity: { type: oracledb.STRING, maxSize: 40 },
        remarks: { type: oracledb.STRING, maxSize: 2000 },
        actorId: { type: oracledb.STRING, maxSize: 40 },
      },
    },
  );
}

/**
 * Copies the saved answers of `from` into the new draft `to`: columns, material lines (without
 * the quantities used), checklists and attachment rows. The copied attachment rows keep their
 * UUID, so both versions share the stored file.
 */
export async function copyRecord(connection, form, { from, to, uuid, actorId }) {
  const fields = fieldsOf(form);
  const cleared = (form.clearOnRevise ?? []).map((name) => fields[name].column);
  const columns = Object.values(fields)
    .flatMap(columnsOf)
    .filter((column) => !cleared.includes(column));
  const list = columns.join(', ');
  await connection.execute(
    `UPDATE ${form.table} t SET (${list}) = (SELECT ${list} FROM ${form.table} s
                                              WHERE s.HEADER_ID = :fromId AND ${isOurs(form, 's')})
      WHERE t.HEADER_ID = :toId AND ${isOurs(form)}`,
    { fromId: from, toId: to },
  );
  for (const field of Object.values(fields)) {
    if (field.kind === 'lines')
      await connection.execute(
        `INSERT INTO ${field.table}
           (FORM_HEADER_ID, LINE_NO, TYPE, ITEM, DESCRIPTION, DOSAGE, KG, CREATED_BY, CREATED_AT)
         SELECT :toId, LINE_NO, TYPE, ITEM, DESCRIPTION, DOSAGE, KG, :actorId, SYSDATE
           FROM ${field.table} WHERE FORM_HEADER_ID = :fromId`,
        { toId: to, actorId, fromId: from },
      );
    if (field.kind === 'answers')
      await connection.execute(
        `INSERT INTO ${field.table}
           (HEADER_ID, UUID, VAL_HEADER_ID, VAL_TYPE, STATUS, UPDATED_BY, UPDATED_AT)
         SELECT HEADER_ID, :uuid, :toId, VAL_TYPE, STATUS, :actorId, SYSDATE
           FROM ${field.table} WHERE VAL_HEADER_ID = :fromId`,
        { uuid, toId: to, actorId, fromId: from },
      );
  }
  const { sql, binds } = inCodes(Object.keys(fileCodes(form)));
  await connection.execute(
    `INSERT INTO XXZP_ALL_ATTACHMENTS (UUID, FORM_HEADER_ID, FORM_NAME, FILE_NAME, ATTACHED_ON)
     SELECT UUID, :toId, FORM_NAME, FILE_NAME, ATTACHED_ON
       FROM XXZP_ALL_ATTACHMENTS WHERE FORM_HEADER_ID = :fromId AND FORM_NAME IN (${sql})`,
    { toId: to, fromId: from, ...binds },
  );
}

export async function insertFile(connection, { uuid, id, code, fileName }) {
  await connection.execute(
    `INSERT INTO XXZP_ALL_ATTACHMENTS (UUID, FORM_HEADER_ID, FORM_NAME, FILE_NAME, ATTACHED_ON)
     VALUES (:uuid, :id, :code, :fileName, SYSDATE)`,
    { uuid, id, code, fileName },
  );
}
/** Deletes one attachment row; `shared` tells whether another version still uses the file. */
export async function deleteFile(connection, { id, fileId, code }) {
  const result = await connection.execute(
    `DELETE FROM XXZP_ALL_ATTACHMENTS
      WHERE FORM_HEADER_ID = :id AND UUID = :fileId AND FORM_NAME = :code`,
    { id, fileId, code },
  );
  const [left] = await rows(
    connection,
    'SELECT COUNT(*) AS USED FROM XXZP_ALL_ATTACHMENTS WHERE UUID = :fileId',
    { fileId },
  );
  return { deleted: result.rowsAffected > 0, shared: left.USED > 0 };
}

// --- option lists ------------------------------------------------------------------------------
/** Fusion organisations of the two business units. */
const INVENTORY = Object.freeze({ 300000003595398: 'AAP', 300000003595383: 'PKG' });
const WORK_ORDERS = Object.freeze({ 300000002769975: 'AAP', 300000002769963: 'PKG' });
const quoted = (map) =>
  Object.keys(map)
    .map((id) => `'${id}'`)
    .join(', ');
const unitOf = (map, row) =>
  Number(row.ORGS) > 1 ? {} : { unit: map[String(row.ORG)] ?? readDivision(row.ORG) };
const labelled = (value, description) =>
  textOf(description) ? `${value} - ${textOf(description)}` : value;

/** Items whose code starts with one of the two-letter prefixes, one entry per code. */
export async function listItems(connection, prefixes) {
  const { sql, binds } = inCodes(prefixes);
  const result = await rows(
    connection,
    `SELECT i.SEGMENT1 AS CODE, MAX(i.DESCRIPTION) AS DESCRIPTION, MIN(i.ORGANIZATION_ID) AS ORG,
            COUNT(DISTINCT i.ORGANIZATION_ID) AS ORGS
       FROM XX_DIGI_ITEM_MASTER i
      WHERE i.ORGANIZATION_ID IN (${quoted(INVENTORY)}) AND SUBSTR(i.SEGMENT1, 1, 2) IN (${sql})
      GROUP BY i.SEGMENT1 ORDER BY i.SEGMENT1`,
    binds,
  );
  return result.map((row) => ({
    value: row.CODE,
    label: labelled(row.CODE, row.DESCRIPTION),
    description: textOf(row.DESCRIPTION),
    ...unitOf(INVENTORY, row),
  }));
}
/** As listItems, with the standard weight in grams and the latest actual cost. */
export async function listProducts(connection, prefixes) {
  const { sql, binds } = inCodes(prefixes);
  const result = await rows(
    connection,
    `SELECT p.*, w.STD_WEIGHT, c.PRICE
       FROM (SELECT i.SEGMENT1 AS CODE, MAX(i.DESCRIPTION) AS DESCRIPTION,
                    MIN(i.ORGANIZATION_ID) AS ORG, COUNT(DISTINCT i.ORGANIZATION_ID) AS ORGS,
                    MAX(i.INVENTORY_ITEM_ID) AS ITEM_ID,
                    MAX(CASE WHEN i.WEIGHT_UOM_CODE = 'Gms' THEN i.UNIT_WEIGHT END) AS GRAMS,
                    MAX(CASE WHEN i.WEIGHT_UOM_CODE = 'Kgs' THEN i.UNIT_WEIGHT END) AS KILOS
               FROM XX_DIGI_ITEM_MASTER i
              WHERE i.ORGANIZATION_ID IN (${quoted(INVENTORY)})
                AND SUBSTR(i.SEGMENT1, 1, 2) IN (${sql})
              GROUP BY i.SEGMENT1) p
       LEFT JOIN (SELECT ITEM, MAX(STD_WEIGHT) KEEP (DENSE_RANK LAST ORDER BY TRANSACTION_DATE)
                         AS STD_WEIGHT
                    FROM XX_DIGI_WO_OPR_TRANSACTION WHERE STD_WEIGHT IS NOT NULL GROUP BY ITEM) w
              ON w.ITEM = p.CODE
       LEFT JOIN (SELECT INVENTORY_ITEM_ID,
                         MAX(ACTUAL_COST) KEEP (DENSE_RANK LAST ORDER BY CREATION_DATE) AS PRICE
                    FROM XX_DIGI_ITEM_ACT_COST GROUP BY INVENTORY_ITEM_ID) c
              ON c.INVENTORY_ITEM_ID = p.ITEM_ID
      ORDER BY p.CODE`,
    binds,
  );
  const amount = (value) => (value !== null && Number.isFinite(Number(value)) ? Number(value) : 0);
  return result.map((row) => ({
    value: row.CODE,
    label: labelled(row.CODE, row.DESCRIPTION),
    description: textOf(row.DESCRIPTION),
    weight: amount(row.STD_WEIGHT) || amount(row.GRAMS) || amount(row.KILOS) * 1000,
    // Left out when no cost was recorded, so a page never shows a cost of zero.
    ...(amount(row.PRICE) > 0 && { price: amount(row.PRICE) }),
    ...unitOf(INVENTORY, row),
  }));
}
export async function listMachines(connection) {
  const result = await rows(
    connection,
    `SELECT RESOURCE_CODE AS CODE, TO_CHAR(MIN(ORGANIZATION_ID)) AS ORG,
            COUNT(DISTINCT ORGANIZATION_ID) AS ORGS
       FROM XX_DIGI_RESOURCE_MASTER
      WHERE RESOURCE_CLASS_CODE = 'MACHINE' AND TO_CHAR(ORGANIZATION_ID) IN (${quoted(INVENTORY)})
        AND (INACTIVE_DATE IS NULL OR INACTIVE_DATE > SYSDATE)
      GROUP BY RESOURCE_CODE ORDER BY RESOURCE_CODE`,
  );
  return result.map((row) => ({ value: row.CODE, label: row.CODE, ...unitOf(INVENTORY, row) }));
}
export async function listJobOrders(connection) {
  const result = await rows(
    connection,
    `SELECT WIP_ENTITY_NAME AS CODE, MIN(ORGANIZATION_ID) AS ORG,
            COUNT(DISTINCT ORGANIZATION_ID) AS ORGS
       FROM XX_DIGI_WIP_MASTER
      WHERE WIP_ENTITY_NAME IS NOT NULL AND ORGANIZATION_ID IN (${quoted(WORK_ORDERS)})
      GROUP BY WIP_ENTITY_NAME ORDER BY WIP_ENTITY_NAME DESC`,
  );
  return result.map((row) => ({ value: row.CODE, label: row.CODE, ...unitOf(WORK_ORDERS, row) }));
}
/** Stored as "number - description", the text CI3 keeps in ASSET_NO. */
export async function listAssets(connection) {
  const result = await rows(
    connection,
    `SELECT ASSET_NUMBER AS CODE, MAX(ASSET_DESCRIPTION) AS DESCRIPTION,
            MIN(CURRENT_ORGANIZATION_ID) AS ORG, COUNT(DISTINCT CURRENT_ORGANIZATION_ID) AS ORGS
       FROM XX_DIGI_ASSETS_MASTER WHERE ASSET_NUMBER IS NOT NULL
      GROUP BY ASSET_NUMBER ORDER BY ASSET_NUMBER`,
  );
  return result.map((row) => {
    const label = labelled(row.CODE, row.DESCRIPTION);
    return { value: label, label, ...unitOf({}, row) };
  });
}
export async function listCustomers(connection) {
  const result = await rows(
    connection,
    `SELECT DISTINCT TRIM(CUSTOMER_NAME) AS NAME FROM XX_DIGI_CUSTOMER_MASTER
      WHERE TRIM(CUSTOMER_NAME) IS NOT NULL ORDER BY 1`,
  );
  return result.map((row) => ({ value: row.NAME, label: row.NAME }));
}
