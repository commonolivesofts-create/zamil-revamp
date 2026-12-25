import oracledb from 'oracledb';

/*
 * Workflow Manager V2 form registry SQL (XX_ZRV_WF2_FORMS), plus read-only lookups of the RBAC
 * module catalogue (XX_ZRV_APP_MODULES) and user display names. Values are always bound; sort
 * columns come only from FORM_SORT. IDs travel as strings; timestamps are written in UTC;
 * ROW_VERSION is the optimistic lock. Repositories never commit or roll back.
 */
const ID = { type: oracledb.STRING };
const OBJECT = { outFormat: oracledb.OUT_FORMAT_OBJECT };
export const UTC_NOW = "(SYSTIMESTAMP AT TIME ZONE 'UTC')";
export const idOut = () => ({ dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 40 });

export const rows = async (connection, sql, binds = {}, fetchInfo = undefined) =>
  (await connection.execute(sql, binds, { ...OBJECT, fetchInfo })).rows;

/*
 * Reading a CLOB costs an extra round trip per query (about 0.2 s to the cloud database). Up to
 * 32,000 characters therefore travel as ordinary text columns; a longer text, or one whose parts
 * would split a character, is read as the CLOB it is.
 */
const PART_CHARS = 8000;
const PARTS = [0, 1, 2, 3];
const lobParts = (column, name) =>
  [
    `DBMS_LOB.GETLENGTH(${column}) AS ${name}_len`,
    ...PARTS.map(
      (i) => `DBMS_LOB.SUBSTR(${column}, ${PART_CHARS}, ${i * PART_CHARS + 1}) AS ${name}_${i}`,
    ),
  ].join(', ');

/**
 * rows() for a query with CLOB columns. `sqlOf(select)` builds the query, where `select.NAME` is
 * the select-list text of the CLOB column registered in `lobs` as `{ NAME: 'alias.column' }`.
 */
export async function rowsWithText(connection, sqlOf, binds, fetchInfo, lobs) {
  const names = Object.keys(lobs);
  const select = (expression) =>
    sqlOf(Object.fromEntries(names.map((name) => [name, expression(lobs[name], name)])));
  const found = await rows(connection, select(lobParts), binds, fetchInfo);
  const whole = found.every((row) =>
    names.every((name) => {
      const parts = PARTS.map((i) => row[`${name}_${i}`] ?? '');
      const length = row[`${name}_LEN`] ?? 0;
      row[name] = length ? parts.join('') : null;
      return !length || (row[name].length === length && !row[name].includes('\uFFFD'));
    }),
  );
  if (whole) return found;
  return rows(
    connection,
    select((column, name) => `${column} AS ${name}`),
    binds,
    { ...fetchInfo, ...Object.fromEntries(names.map((name) => [name, { type: oracledb.STRING }])) },
  );
}

export const iso = (value) => (value instanceof Date ? value.toISOString() : (value ?? null));
export const flag = (value) => value === 'Y';
export const yn = (value) => (value ? 'Y' : 'N');

// Display name of an application user (XX_ZRV_USERS → employee master).
export const userName = (column) =>
  `(SELECT MAX(e.full_name) FROM xx_zrv_users u
      JOIN xx_digi_emp_master e ON e.employee_number = u.employee_number
     WHERE u.user_id = ${column})`;

const parseEvents = (text) => {
  try {
    const value = JSON.parse(text);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

const FORM_SORT = Object.freeze({
  FORM_CODE: 'f.form_code',
  FORM_NAME: 'UPPER(f.form_name)',
  MODULE_CODE: 'f.module_code',
  UPDATED_AT: 'f.updated_at',
});

const FORM_COLUMNS = `f.form_id, f.form_code, f.form_name, f.module_code, f.business_owner,
       f.detail_route, f.description, f.trigger_events, f.is_active, f.runtime_enabled,
       f.runtime_changed_at, f.runtime_changed_by, f.runtime_note,
       f.created_at, f.created_by, f.updated_at, f.updated_by, f.row_version,
       (SELECT m.module_name FROM xx_zrv_app_modules m WHERE m.module_code = f.module_code)
         AS module_name,
       (SELECT MAX(p.version_no) FROM xx_zrv_wf2_form_mappings p
         WHERE p.form_id = f.form_id AND p.lifecycle_state = 'PUBLISHED') AS published_mapping_no,
       (SELECT MAX(p.lifecycle_state) KEEP (DENSE_RANK LAST ORDER BY p.version_no)
          FROM xx_zrv_wf2_form_mappings p WHERE p.form_id = f.form_id) AS latest_mapping_state,
       (SELECT COUNT(DISTINCT v.workflow_id)
          FROM xx_zrv_wf2_bindings b
          JOIN xx_zrv_wf2_workflow_versions v ON v.workflow_version_id = b.workflow_version_id
         WHERE b.form_id = f.form_id AND v.lifecycle_state = 'PUBLISHED') AS published_workflow_count`;

const FORM_FETCH = { FORM_ID: ID, CREATED_BY: ID, UPDATED_BY: ID, RUNTIME_CHANGED_BY: ID };

const mapForm = (row) => ({
  formId: row.FORM_ID,
  formCode: row.FORM_CODE,
  formName: row.FORM_NAME,
  moduleCode: row.MODULE_CODE,
  moduleName: row.MODULE_NAME ?? null,
  businessOwner: row.BUSINESS_OWNER ?? null,
  detailRoute: row.DETAIL_ROUTE ?? null,
  description: row.DESCRIPTION ?? null,
  triggerEvents: parseEvents(row.TRIGGER_EVENTS),
  isActive: flag(row.IS_ACTIVE),
  runtimeEnabled: flag(row.RUNTIME_ENABLED),
  runtimeChangedAt: iso(row.RUNTIME_CHANGED_AT),
  runtimeChangedBy: row.RUNTIME_CHANGED_BY ?? null,
  runtimeNote: row.RUNTIME_NOTE ?? null,
  publishedMappingNo: row.PUBLISHED_MAPPING_NO ?? null,
  latestMappingState: row.LATEST_MAPPING_STATE ?? null,
  publishedWorkflowCount: row.PUBLISHED_WORKFLOW_COUNT ?? 0,
  rowVersion: row.ROW_VERSION,
  createdAt: iso(row.CREATED_AT),
  createdBy: row.CREATED_BY,
  createdByName: row.CREATED_BY_NAME ?? null,
  updatedAt: iso(row.UPDATED_AT),
  updatedBy: row.UPDATED_BY ?? null,
  updatedByName: row.UPDATED_BY_NAME ?? null,
});

function formFilters({ search, moduleCode, status }) {
  const where = [];
  const binds = {};
  if (search) {
    where.push(`(f.form_code LIKE :search ESCAPE '\\' OR UPPER(f.form_name) LIKE :search ESCAPE '\\'
                 OR f.module_code LIKE :search ESCAPE '\\')`);
    binds.search = search;
  }
  if (moduleCode) {
    where.push('f.module_code = :moduleCode');
    binds.moduleCode = moduleCode;
  }
  if (status) {
    where.push('f.is_active = :isActive');
    binds.isActive = status === 'ACTIVE' ? 'Y' : 'N';
  }
  return { clause: where.length ? `WHERE ${where.join(' AND ')}` : '', binds };
}

export async function listForms(connection, { limit, offset, filters, sortBy, sortDir }) {
  const { clause, binds } = formFilters(filters);
  const [{ TOTAL: total }] = await rows(
    connection,
    `SELECT COUNT(*) AS total FROM xx_zrv_wf2_forms f ${clause}`,
    binds,
  );
  const order = `${FORM_SORT[sortBy] ?? FORM_SORT.FORM_CODE} ${sortDir === 'desc' ? 'DESC' : 'ASC'}, f.form_id`;
  const items = await rows(
    connection,
    `SELECT ${FORM_COLUMNS}
       FROM xx_zrv_wf2_forms f ${clause}
      ORDER BY ${order}
      OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
    { ...binds, offset, limit },
    FORM_FETCH,
  );
  return { total, items: items.map(mapForm) };
}

export async function findForm(connection, formId, { forUpdate = false } = {}) {
  if (forUpdate) await lockForm(connection, formId);
  const [row] = await rows(
    connection,
    `SELECT ${FORM_COLUMNS},
            ${userName('f.created_by')} AS created_by_name,
            ${userName('f.updated_by')} AS updated_by_name
       FROM xx_zrv_wf2_forms f
      WHERE f.form_id = :formId`,
    { formId },
    FORM_FETCH,
  );
  return row ? mapForm(row) : null;
}

/** Row lock on one form (serializes publication and runtime enablement of that form). */
export async function lockForm(connection, formId) {
  await connection.execute(
    'SELECT form_id FROM xx_zrv_wf2_forms WHERE form_id = :formId FOR UPDATE WAIT 5',
    { formId },
  );
}

export async function findFormByCode(connection, formCode) {
  const [row] = await rows(
    connection,
    `SELECT ${FORM_COLUMNS} FROM xx_zrv_wf2_forms f WHERE f.form_code = :formCode`,
    { formCode },
    FORM_FETCH,
  );
  return row ? mapForm(row) : null;
}

export async function insertForm(connection, form) {
  const result = await connection.execute(
    `INSERT INTO xx_zrv_wf2_forms
       (form_code, form_name, module_code, business_owner, detail_route, description,
        trigger_events, is_active, runtime_enabled, created_at, created_by, updated_at, updated_by,
        row_version)
     VALUES (:formCode, :formName, :moduleCode, :businessOwner, :detailRoute, :description,
             :triggerEvents, 'Y', 'N', ${UTC_NOW}, :actorUserId, ${UTC_NOW}, :actorUserId, 1)
     RETURNING form_id INTO :formId`,
    {
      formCode: form.formCode,
      formName: form.formName,
      moduleCode: form.moduleCode,
      businessOwner: form.businessOwner,
      detailRoute: form.detailRoute,
      description: form.description,
      triggerEvents: JSON.stringify(form.triggerEvents),
      actorUserId: form.actorUserId,
      formId: idOut(),
    },
  );
  return result.outBinds.formId[0];
}

export async function updateForm(connection, formId, form) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_forms
        SET form_name = :formName, module_code = :moduleCode, business_owner = :businessOwner,
            detail_route = :detailRoute, description = :description,
            trigger_events = :triggerEvents,
            updated_at = ${UTC_NOW}, updated_by = :actorUserId, row_version = row_version + 1
      WHERE form_id = :formId AND row_version = :rowVersion`,
    {
      formName: form.formName,
      moduleCode: form.moduleCode,
      businessOwner: form.businessOwner,
      detailRoute: form.detailRoute,
      description: form.description,
      triggerEvents: JSON.stringify(form.triggerEvents),
      actorUserId: form.actorUserId,
      formId,
      rowVersion: form.rowVersion,
    },
  );
  return result.rowsAffected === 1;
}

export async function setFormActive(connection, formId, { isActive, rowVersion, actorUserId }) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_forms
        SET is_active = :isActive,
            runtime_enabled = CASE WHEN :isActive = 'N' THEN 'N' ELSE runtime_enabled END,
            updated_at = ${UTC_NOW}, updated_by = :actorUserId, row_version = row_version + 1
      WHERE form_id = :formId AND row_version = :rowVersion`,
    { isActive: yn(isActive), actorUserId, formId, rowVersion },
  );
  return result.rowsAffected === 1;
}

export async function setFormRuntime(
  connection,
  formId,
  { enabled, note, rowVersion, actorUserId },
) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_forms
        SET runtime_enabled = :enabled, runtime_note = :note,
            runtime_changed_at = ${UTC_NOW}, runtime_changed_by = :actorUserId,
            updated_at = ${UTC_NOW}, updated_by = :actorUserId, row_version = row_version + 1
      WHERE form_id = :formId AND row_version = :rowVersion`,
    { enabled: yn(enabled), note, actorUserId, formId, rowVersion },
  );
  return result.rowsAffected === 1;
}

export async function countForms(connection) {
  const [row] = await rows(
    connection,
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN is_active = 'Y' THEN 1 ELSE 0 END) AS active,
            SUM(CASE WHEN runtime_enabled = 'Y' THEN 1 ELSE 0 END) AS runtime_enabled
       FROM xx_zrv_wf2_forms`,
  );
  return {
    total: row.TOTAL ?? 0,
    active: row.ACTIVE ?? 0,
    runtimeEnabled: row.RUNTIME_ENABLED ?? 0,
  };
}

/** Active RBAC catalogue modules (forms belong to one); protected modules are filtered by the service. */
export async function listActiveModules(connection) {
  const result = await rows(
    connection,
    `SELECT module_code, module_name FROM xx_zrv_app_modules
      WHERE is_active = 1 ORDER BY display_order, module_name`,
  );
  return result.map((row) => ({ moduleCode: row.MODULE_CODE, moduleName: row.MODULE_NAME }));
}

/**
 * Form-code suggestions for "Register form": the active resources of the permission catalogue
 * (code and business name, with their module), and the V2 form already registered under the
 * same code, if any. Protected modules are filtered by the service.
 */
export async function listFormCodeCandidates(connection) {
  const result = await rows(
    connection,
    `SELECT m.module_code, m.module_name, res.resource_code, res.resource_name,
            (SELECT f.form_id FROM xx_zrv_wf2_forms f WHERE f.form_code = res.resource_code) AS form_id
       FROM xx_zrv_resources res
       JOIN xx_zrv_app_modules m ON m.module_id = res.module_id
      WHERE res.is_active = 1 AND m.is_active = 1
      ORDER BY m.display_order, m.module_name, res.resource_name, res.resource_code`,
    {},
    { FORM_ID: ID },
  );
  return result.map((row) => ({
    formCode: row.RESOURCE_CODE,
    formName: row.RESOURCE_NAME,
    moduleCode: row.MODULE_CODE,
    moduleName: row.MODULE_NAME,
    registeredFormId: row.FORM_ID ?? null,
  }));
}

/** Active RBAC actions of the resource MODULE.FORM_CODE (the form page's permission). */
export async function formPermissionActions(connection, moduleCode, formCode) {
  const result = await rows(
    connection,
    `SELECT p.action_code
       FROM xx_zrv_permissions p
       JOIN xx_zrv_resources res ON res.resource_id = p.resource_id
       JOIN xx_zrv_app_modules m ON m.module_id = res.module_id
      WHERE m.module_code = :moduleCode AND res.resource_code = :formCode
        AND p.is_active = 1 AND res.is_active = 1 AND m.is_active = 1`,
    { moduleCode, formCode },
  );
  return result.map((row) => row.ACTION_CODE);
}

export async function findActiveModule(connection, moduleCode) {
  const [row] = await rows(
    connection,
    `SELECT module_code, module_name FROM xx_zrv_app_modules
      WHERE module_code = :moduleCode AND is_active = 1`,
    { moduleCode },
  );
  return row ? { moduleCode: row.MODULE_CODE, moduleName: row.MODULE_NAME } : null;
}

/** How many approval requests (instances) this form has: a used form keeps its history. */
export async function countFormRequests(connection, formId) {
  const [row] = await rows(
    connection,
    'SELECT COUNT(*) AS n FROM xx_zrv_wf2_instances WHERE form_id = :formId',
    { formId },
  );
  return Number(row.N);
}

/**
 * Deletes a deactivated form that no request ever used, with its own set-up: data mapping
 * versions (and their review log), workflow bindings, form-scoped delegation rules and refused-
 * submission logs. The row is locked and checked in the same transaction. False when the form is
 * missing, active or live; the caller checks for requests first.
 */
export async function deleteForm(connection, formId) {
  const [form] = await rows(
    connection,
    `SELECT form_id FROM xx_zrv_wf2_forms
      WHERE form_id = :formId AND is_active = 'N' AND runtime_enabled = 'N' FOR UPDATE WAIT 5`,
    { formId },
  );
  if (!form) return false;
  const steps = [
    `DELETE FROM xx_zrv_wf2_reviews
      WHERE object_type = 'MAPPING'
        AND object_version_id IN (SELECT mapping_id FROM xx_zrv_wf2_form_mappings WHERE form_id = :formId)`,
    'DELETE FROM xx_zrv_wf2_bindings WHERE form_id = :formId',
    'DELETE FROM xx_zrv_wf2_delegations WHERE form_id = :formId',
    'DELETE FROM xx_zrv_wf2_exceptions WHERE form_id = :formId AND instance_id IS NULL',
    'DELETE FROM xx_zrv_wf2_form_mappings WHERE form_id = :formId',
  ];
  for (const sql of steps) await connection.execute(sql, { formId });
  const result = await connection.execute('DELETE FROM xx_zrv_wf2_forms WHERE form_id = :formId', {
    formId,
  });
  return result.rowsAffected === 1;
}
