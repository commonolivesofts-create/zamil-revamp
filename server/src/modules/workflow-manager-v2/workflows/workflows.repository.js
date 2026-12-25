import oracledb from 'oracledb';
import {
  flag,
  idOut,
  iso,
  rows,
  rowsWithText,
  userName,
  UTC_NOW,
  yn,
} from '../forms/forms.repository.js';
import { sha256 } from '../mapping/mapping.service.js';

/*
 * XX_ZRV_WF2_WORKFLOWS, XX_ZRV_WF2_WORKFLOW_VERSIONS and XX_ZRV_WF2_BINDINGS. Only DRAFT versions
 * (and their bindings) are changed or deleted here; lifecycle transitions are in
 * publication/versions.repository.js. Version numbers are allocated under the workflow's row
 * lock (taken by the service); ZWF2_UX_WFV_OPEN allows one open version per workflow.
 */
const ID = { type: oracledb.STRING };
const CLOB = { type: oracledb.STRING };
const CLOB_IN = (val) => ({ val, type: oracledb.DB_TYPE_CLOB });
const tsIn = (value) => (value ? new Date(value) : null);

const SORT = Object.freeze({
  WORKFLOW_CODE: 'w.workflow_code',
  WORKFLOW_NAME: 'UPPER(w.workflow_name)',
  UPDATED_AT: 'w.updated_at',
});

const WORKFLOW_COLUMNS = `w.workflow_id, w.workflow_code, w.workflow_name, w.description, w.is_active,
       w.created_at, w.created_by, w.updated_at, w.updated_by, w.row_version,
       (SELECT MAX(v.version_no) FROM xx_zrv_wf2_workflow_versions v
         WHERE v.workflow_id = w.workflow_id AND v.lifecycle_state = 'PUBLISHED') AS published_version_no,
       (SELECT MAX(v.lifecycle_state) KEEP (DENSE_RANK LAST ORDER BY v.version_no)
          FROM xx_zrv_wf2_workflow_versions v WHERE v.workflow_id = w.workflow_id) AS latest_state,
       (SELECT MAX(v.version_no) FROM xx_zrv_wf2_workflow_versions v
         WHERE v.workflow_id = w.workflow_id) AS latest_version_no,
       (SELECT COUNT(DISTINCT b.form_id) FROM xx_zrv_wf2_bindings b
          JOIN xx_zrv_wf2_workflow_versions v ON v.workflow_version_id = b.workflow_version_id
         WHERE v.workflow_id = w.workflow_id AND v.lifecycle_state = 'PUBLISHED') AS published_form_count`;
const WORKFLOW_FETCH = { WORKFLOW_ID: ID, CREATED_BY: ID, UPDATED_BY: ID };

const mapWorkflow = (row) => ({
  workflowId: row.WORKFLOW_ID,
  workflowCode: row.WORKFLOW_CODE,
  workflowName: row.WORKFLOW_NAME,
  description: row.DESCRIPTION ?? null,
  isActive: flag(row.IS_ACTIVE),
  publishedVersionNo: row.PUBLISHED_VERSION_NO ?? null,
  latestVersionNo: row.LATEST_VERSION_NO ?? null,
  latestState: row.LATEST_STATE ?? null,
  publishedFormCount: row.PUBLISHED_FORM_COUNT ?? 0,
  rowVersion: row.ROW_VERSION,
  createdAt: iso(row.CREATED_AT),
  createdBy: row.CREATED_BY,
  createdByName: row.CREATED_BY_NAME ?? null,
  updatedAt: iso(row.UPDATED_AT),
  updatedBy: row.UPDATED_BY ?? null,
  updatedByName: row.UPDATED_BY_NAME ?? null,
});

function filters({ search, status, formId }) {
  const where = [];
  const binds = {};
  if (search) {
    where.push(
      `(w.workflow_code LIKE :search ESCAPE '\\' OR UPPER(w.workflow_name) LIKE :search ESCAPE '\\')`,
    );
    binds.search = search;
  }
  if (status) {
    where.push('w.is_active = :isActive');
    binds.isActive = status === 'ACTIVE' ? 'Y' : 'N';
  }
  if (formId) {
    // Workflows with any version (draft or published) linked to this form.
    where.push(
      `EXISTS (SELECT 1 FROM xx_zrv_wf2_bindings b
                 JOIN xx_zrv_wf2_workflow_versions v ON v.workflow_version_id = b.workflow_version_id
                WHERE v.workflow_id = w.workflow_id AND b.form_id = :formId)`,
    );
    binds.formId = formId;
  }
  return { clause: where.length ? `WHERE ${where.join(' AND ')}` : '', binds };
}

export async function listWorkflows(connection, { limit, offset, filters: f, sortBy, sortDir }) {
  const { clause, binds } = filters(f);
  const [{ TOTAL: total }] = await rows(
    connection,
    `SELECT COUNT(*) AS total FROM xx_zrv_wf2_workflows w ${clause}`,
    binds,
  );
  const order = `${SORT[sortBy] ?? SORT.WORKFLOW_NAME} ${sortDir === 'desc' ? 'DESC' : 'ASC'}, w.workflow_id`;
  const items = await rows(
    connection,
    `SELECT ${WORKFLOW_COLUMNS} FROM xx_zrv_wf2_workflows w ${clause}
      ORDER BY ${order} OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
    { ...binds, offset, limit },
    WORKFLOW_FETCH,
  );
  return { total, items: items.map(mapWorkflow) };
}

export async function lockWorkflow(connection, workflowId) {
  await connection.execute(
    'SELECT workflow_id FROM xx_zrv_wf2_workflows WHERE workflow_id = :workflowId FOR UPDATE WAIT 5',
    { workflowId },
  );
}

export async function findWorkflow(connection, workflowId, { forUpdate = false } = {}) {
  if (forUpdate) await lockWorkflow(connection, workflowId);
  const [row] = await rows(
    connection,
    `SELECT ${WORKFLOW_COLUMNS}, ${userName('w.created_by')} AS created_by_name,
            ${userName('w.updated_by')} AS updated_by_name
       FROM xx_zrv_wf2_workflows w WHERE w.workflow_id = :workflowId`,
    { workflowId },
    WORKFLOW_FETCH,
  );
  return row ? mapWorkflow(row) : null;
}

export async function findWorkflowIdByCode(connection, workflowCode) {
  const [row] = await rows(
    connection,
    'SELECT workflow_id FROM xx_zrv_wf2_workflows WHERE workflow_code = :workflowCode',
    { workflowCode },
    { WORKFLOW_ID: ID },
  );
  return row?.WORKFLOW_ID ?? null;
}

export async function insertWorkflow(
  connection,
  { workflowCode, workflowName, description, actorUserId },
) {
  const result = await connection.execute(
    `INSERT INTO xx_zrv_wf2_workflows
       (workflow_code, workflow_name, description, is_active, created_at, created_by, updated_at, updated_by, row_version)
     VALUES (:workflowCode, :workflowName, :description, 'Y', ${UTC_NOW}, :actorUserId, ${UTC_NOW}, :actorUserId, 1)
     RETURNING workflow_id INTO :workflowId`,
    { workflowCode, workflowName, description, actorUserId, workflowId: idOut() },
  );
  return result.outBinds.workflowId[0];
}

export async function updateWorkflow(
  connection,
  workflowId,
  { workflowName, description, rowVersion, actorUserId },
) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_workflows
        SET workflow_name = :workflowName, description = :description,
            updated_at = ${UTC_NOW}, updated_by = :actorUserId, row_version = row_version + 1
      WHERE workflow_id = :workflowId AND row_version = :rowVersion`,
    { workflowName, description, actorUserId, workflowId, rowVersion },
  );
  return result.rowsAffected === 1;
}

export async function setWorkflowActive(
  connection,
  workflowId,
  { isActive, rowVersion, actorUserId },
) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_workflows
        SET is_active = :isActive, updated_at = ${UTC_NOW}, updated_by = :actorUserId,
            row_version = row_version + 1
      WHERE workflow_id = :workflowId AND row_version = :rowVersion`,
    { isActive: yn(isActive), actorUserId, workflowId, rowVersion },
  );
  return result.rowsAffected === 1;
}

// --- versions ---------------------------------------------------------------------------------------
const VERSION_COLUMNS = `v.workflow_version_id, v.workflow_id, v.version_no, v.lifecycle_state, v.design_mode,
       v.effective_from, v.effective_to, v.config_sha256, v.cloned_from_id,
       v.submitted_at, v.submitted_by, v.published_at, v.published_by, v.retired_at,
       v.created_at, v.created_by, v.updated_at, v.updated_by, v.row_version,
       ${userName('v.created_by')} AS created_by_name, ${userName('v.updated_by')} AS updated_by_name,
       ${userName('v.submitted_by')} AS submitted_by_name, ${userName('v.published_by')} AS published_by_name,
       (SELECT COUNT(*) FROM xx_zrv_wf2_bindings b WHERE b.workflow_version_id = v.workflow_version_id) AS binding_count`;
const VERSION_FETCH = {
  WORKFLOW_VERSION_ID: ID,
  WORKFLOW_ID: ID,
  CLONED_FROM_ID: ID,
  SUBMITTED_BY: ID,
  PUBLISHED_BY: ID,
  CREATED_BY: ID,
  UPDATED_BY: ID,
  CONFIG_JSON: CLOB,
};

const mapVersion = (row) => ({
  workflowVersionId: row.WORKFLOW_VERSION_ID,
  workflowId: row.WORKFLOW_ID,
  versionNo: row.VERSION_NO,
  lifecycleState: row.LIFECYCLE_STATE,
  designMode: row.DESIGN_MODE,
  effectiveFrom: iso(row.EFFECTIVE_FROM),
  effectiveTo: iso(row.EFFECTIVE_TO),
  configSha256: row.CONFIG_SHA256,
  clonedFromId: row.CLONED_FROM_ID ?? null,
  bindingCount: row.BINDING_COUNT ?? 0,
  submittedAt: iso(row.SUBMITTED_AT),
  submittedBy: row.SUBMITTED_BY ?? null,
  submittedByName: row.SUBMITTED_BY_NAME ?? null,
  publishedAt: iso(row.PUBLISHED_AT),
  publishedByName: row.PUBLISHED_BY_NAME ?? null,
  retiredAt: iso(row.RETIRED_AT),
  createdAt: iso(row.CREATED_AT),
  createdBy: row.CREATED_BY,
  createdByName: row.CREATED_BY_NAME ?? null,
  updatedAt: iso(row.UPDATED_AT),
  updatedByName: row.UPDATED_BY_NAME ?? null,
  rowVersion: row.ROW_VERSION,
});

export async function listVersions(connection, workflowId) {
  const result = await rows(
    connection,
    `SELECT ${VERSION_COLUMNS} FROM xx_zrv_wf2_workflow_versions v
      WHERE v.workflow_id = :workflowId ORDER BY v.version_no DESC`,
    { workflowId },
    VERSION_FETCH,
  );
  return result.map(mapVersion);
}

export async function findVersion(connection, versionId) {
  const [row] = await rows(
    connection,
    `SELECT ${VERSION_COLUMNS}, v.config_json FROM xx_zrv_wf2_workflow_versions v
      WHERE v.workflow_version_id = :versionId`,
    { versionId },
    VERSION_FETCH,
  );
  if (!row) return null;
  return {
    ...mapVersion(row),
    config: JSON.parse(row.CONFIG_JSON),
    bindings: await listBindings(connection, versionId),
  };
}

/**
 * Field keys available to a form's workflow. Prefer its current DRAFT over a previously
 * PUBLISHED version so template checks in the setup flow use fields just added to the draft.
 * Otherwise prefer the latest published contract, then the newest remaining version.
 */
export async function findFieldKeysByFormId(connection, formId) {
  const result = await rows(
    connection,
    `SELECT v.config_json
       FROM xx_zrv_wf2_bindings b
       JOIN xx_zrv_wf2_workflow_versions v ON v.workflow_version_id = b.workflow_version_id
      WHERE b.form_id = :formId
      ORDER BY CASE v.lifecycle_state
        WHEN 'DRAFT' THEN 0
        WHEN 'PUBLISHED' THEN 1
        WHEN 'REVIEW' THEN 2
        WHEN 'APPROVED' THEN 3
        ELSE 4
      END, v.version_no DESC`,
    { formId },
    { CONFIG_JSON: CLOB },
  );
  const keys = new Set();
  if (result.length) {
    const config = JSON.parse(result[0].CONFIG_JSON);
    for (const field of config.fields ?? []) keys.add(field.key);
  }

  // Email templates expose published mapping values in their token palette. Include those keys
  // in the same contract so the template checker agrees with what the editor lets authors insert.
  const mappings = await rows(
    connection,
    `SELECT config_json FROM xx_zrv_wf2_form_mappings
      WHERE form_id = :formId AND lifecycle_state = 'PUBLISHED'
      ORDER BY version_no DESC FETCH FIRST 1 ROW ONLY`,
    { formId },
    { CONFIG_JSON: CLOB },
  );
  if (mappings.length) {
    const config = JSON.parse(mappings[0].CONFIG_JSON);
    const lineIds = new Set((config.lines ?? []).map((line) => line.id));
    for (const field of config.fields ?? []) {
      if (lineIds.has(field.source)) continue;
      keys.add(field.role === 'REQUESTER' ? 'requester' : field.key);
    }
  }
  return [...keys];
}

export async function insertVersion(
  connection,
  {
    workflowId,
    designMode,
    config,
    sha256,
    clonedFromId = null,
    effectiveFrom = null,
    effectiveTo = null,
    actorUserId,
  },
) {
  const result = await connection.execute(
    `INSERT INTO xx_zrv_wf2_workflow_versions
       (workflow_id, version_no, lifecycle_state, design_mode, effective_from, effective_to,
        config_json, config_sha256, cloned_from_id, created_at, created_by, updated_at, updated_by, row_version)
     VALUES (:workflowId,
             (SELECT NVL(MAX(version_no), 0) + 1 FROM xx_zrv_wf2_workflow_versions WHERE workflow_id = :workflowId),
             'DRAFT', :designMode, :effectiveFrom, :effectiveTo, :config, :sha256, :clonedFromId,
             ${UTC_NOW}, :actorUserId, ${UTC_NOW}, :actorUserId, 1)
     RETURNING workflow_version_id INTO :versionId`,
    {
      workflowId,
      designMode,
      effectiveFrom: tsIn(effectiveFrom),
      effectiveTo: tsIn(effectiveTo),
      config: CLOB_IN(JSON.stringify(config)),
      sha256,
      clonedFromId,
      actorUserId,
      versionId: idOut(),
    },
  );
  return result.outBinds.versionId[0];
}

export async function updateVersion(
  connection,
  versionId,
  { designMode, config, sha256, effectiveFrom, effectiveTo, rowVersion, actorUserId },
) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_workflow_versions
        SET design_mode = :designMode, config_json = :config, config_sha256 = :sha256,
            effective_from = :effectiveFrom, effective_to = :effectiveTo,
            updated_at = ${UTC_NOW}, updated_by = :actorUserId, row_version = row_version + 1
      WHERE workflow_version_id = :versionId AND row_version = :rowVersion AND lifecycle_state = 'DRAFT'`,
    {
      designMode,
      config: CLOB_IN(JSON.stringify(config)),
      sha256,
      effectiveFrom: tsIn(effectiveFrom),
      effectiveTo: tsIn(effectiveTo),
      actorUserId,
      versionId,
      rowVersion,
    },
  );
  return result.rowsAffected === 1;
}

/** Deletes a DRAFT version and its bindings. */
export async function deleteVersion(connection, versionId, { rowVersion }) {
  const [row] = await rows(
    connection,
    `SELECT lifecycle_state, row_version FROM xx_zrv_wf2_workflow_versions
      WHERE workflow_version_id = :versionId FOR UPDATE WAIT 5`,
    { versionId },
  );
  if (!row || row.LIFECYCLE_STATE !== 'DRAFT' || row.ROW_VERSION !== rowVersion) return false;
  await connection.execute(
    'DELETE FROM xx_zrv_wf2_bindings WHERE workflow_version_id = :versionId',
    { versionId },
  );
  const result = await connection.execute(
    'DELETE FROM xx_zrv_wf2_workflow_versions WHERE workflow_version_id = :versionId',
    { versionId },
  );
  return result.rowsAffected === 1;
}

/** Email selections on active workflows (prefer PUBLISHED, falling back to latest open version). */
export async function listActiveWorkflowEmails(connection) {
  const result = await rows(
    connection,
    `SELECT v.workflow_id, v.workflow_version_id, v.lifecycle_state, v.version_no, v.config_json
       FROM xx_zrv_wf2_workflow_versions v
       JOIN xx_zrv_wf2_workflows w ON w.workflow_id = v.workflow_id
      WHERE w.is_active = 'Y' AND v.lifecycle_state <> 'RETIRED'
      ORDER BY v.workflow_id,
        CASE v.lifecycle_state WHEN 'PUBLISHED' THEN 0 ELSE 1 END,
        v.version_no DESC`,
    {},
    { WORKFLOW_ID: ID, WORKFLOW_VERSION_ID: ID, CONFIG_JSON: CLOB },
  );
  const byWorkflow = new Map();
  for (const row of result) {
    if (!byWorkflow.has(row.WORKFLOW_ID)) {
      const cfg = JSON.parse(row.CONFIG_JSON);
      byWorkflow.set(row.WORKFLOW_ID, {
        workflowId: row.WORKFLOW_ID,
        workflowVersionId: row.WORKFLOW_VERSION_ID,
        emails: cfg.emails ?? {},
        emailOverrides: Array.isArray(cfg.emailOverrides) ? cfg.emailOverrides : [],
      });
    }
  }
  return [...byWorkflow.values()];
}

/** Applies global template assignments across all non-retired workflow versions right away. */
export async function applyGlobalEmails(
  connection,
  { eventTemplates, resetOverrides = true, actorUserId },
) {
  const result = await rows(
    connection,
    `SELECT v.workflow_id, v.workflow_version_id, v.config_json
       FROM xx_zrv_wf2_workflow_versions v
      WHERE v.lifecycle_state <> 'RETIRED'`,
    {},
    { WORKFLOW_ID: ID, WORKFLOW_VERSION_ID: ID, CONFIG_JSON: CLOB },
  );
  const touchedWorkflows = new Set();
  let updatedVersions = 0;
  const entries = Object.entries(eventTemplates ?? {});
  if (!entries.length) return { updatedVersions: 0, updatedWorkflows: 0 };

  for (const row of result) {
    const cfg = JSON.parse(row.CONFIG_JSON);
    const existingOverrides = Array.isArray(cfg.emailOverrides) ? cfg.emailOverrides : [];
    const nextOverrides = resetOverrides
      ? existingOverrides.filter((event) => !Object.hasOwn(eventTemplates, event))
      : existingOverrides;
    const nextEmails = { ...(cfg.emails ?? {}) };
    let changed = nextOverrides.length !== existingOverrides.length;
    for (const [eventCode, templateCode] of entries) {
      if (!nextOverrides.includes(eventCode) && nextEmails[eventCode] !== templateCode) {
        nextEmails[eventCode] = templateCode;
        changed = true;
      }
    }
    if (!changed && Object.prototype.hasOwnProperty.call(cfg, 'emailOverrides')) continue;
    const nextConfig = { ...cfg, emails: nextEmails, emailOverrides: nextOverrides };
    const serialized = JSON.stringify(nextConfig);
    await connection.execute(
      `UPDATE xx_zrv_wf2_workflow_versions
          SET config_json = :config, config_sha256 = :sha256,
              updated_at = ${UTC_NOW}, updated_by = :actorUserId, row_version = row_version + 1
        WHERE workflow_version_id = :versionId`,
      {
        config: CLOB_IN(serialized),
        sha256: sha256(nextConfig),
        actorUserId,
        versionId: row.WORKFLOW_VERSION_ID,
      },
    );
    updatedVersions += 1;
    touchedWorkflows.add(row.WORKFLOW_ID);
  }
  return { updatedVersions, updatedWorkflows: touchedWorkflows.size };
}

// --- bindings ---------------------------------------------------------------------------------------
const mapBinding = (row) => ({
  bindingId: row.BINDING_ID,
  formId: row.FORM_ID,
  formCode: row.FORM_CODE ?? null,
  formName: row.FORM_NAME ?? null,
  eventCode: row.EVENT_CODE,
  scopeKey: row.SCOPE_KEY,
  mappingId: row.MAPPING_ID ?? null,
  fieldMap: JSON.parse(row.FIELD_MAP_JSON),
});
const BINDING_FETCH = {
  BINDING_ID: ID,
  FORM_ID: ID,
  MAPPING_ID: ID,
  FIELD_MAP_JSON: CLOB,
  WORKFLOW_ID: ID,
  WORKFLOW_VERSION_ID: ID,
  CONFIG_JSON: CLOB,
};

export async function listBindings(connection, versionId) {
  const result = await rows(
    connection,
    `SELECT b.binding_id, b.form_id, f.form_code, f.form_name, b.event_code, b.scope_key,
            b.mapping_id, b.field_map_json
       FROM xx_zrv_wf2_bindings b JOIN xx_zrv_wf2_forms f ON f.form_id = b.form_id
      WHERE b.workflow_version_id = :versionId
      ORDER BY f.form_code, b.event_code, b.scope_key`,
    { versionId },
    BINDING_FETCH,
  );
  return result.map(mapBinding);
}

/** Replaces the bindings of a DRAFT version (the caller holds the version's row lock). */
export async function replaceBindings(connection, versionId, bindings, { actorUserId }) {
  await connection.execute(
    'DELETE FROM xx_zrv_wf2_bindings WHERE workflow_version_id = :versionId',
    { versionId },
  );
  for (const binding of bindings) {
    await connection.execute(
      `INSERT INTO xx_zrv_wf2_bindings
         (workflow_version_id, form_id, event_code, scope_key, field_map_json, created_at, created_by)
       VALUES (:versionId, :formId, :eventCode, :scopeKey, :fieldMap, ${UTC_NOW}, :actorUserId)`,
      {
        versionId,
        formId: binding.formId,
        eventCode: binding.eventCode,
        scopeKey: binding.scopeKey,
        fieldMap: CLOB_IN(JSON.stringify(binding.fieldMap)),
        actorUserId,
      },
    );
  }
}

/** Records, at publication, which mapping version each binding was checked against. */
export async function pinBindingMappings(connection, versionId) {
  await connection.execute(
    `UPDATE xx_zrv_wf2_bindings b
        SET b.mapping_id = (SELECT m.mapping_id FROM xx_zrv_wf2_form_mappings m
                             WHERE m.form_id = b.form_id AND m.lifecycle_state = 'PUBLISHED')
      WHERE b.workflow_version_id = :versionId`,
    { versionId },
  );
}

/** Bindings of PUBLISHED workflow versions that serve the given forms (conflicts, compatibility). */
export async function publishedBindingsForForms(connection, formIds) {
  if (!formIds.length) return [];
  const binds = Object.fromEntries(formIds.map((formId, i) => [`f${i}`, formId]));
  const result = await rowsWithText(
    connection,
    (
      text,
    ) => `SELECT b.binding_id, b.form_id, f.form_code, f.form_name, b.event_code, b.scope_key, b.mapping_id,
            ${text.FIELD_MAP_JSON}, v.workflow_id, v.workflow_version_id, v.version_no, v.effective_from,
            v.effective_to, ${text.CONFIG_JSON}, w.workflow_name
       FROM xx_zrv_wf2_bindings b
       JOIN xx_zrv_wf2_forms f ON f.form_id = b.form_id
       JOIN xx_zrv_wf2_workflow_versions v ON v.workflow_version_id = b.workflow_version_id
       JOIN xx_zrv_wf2_workflows w ON w.workflow_id = v.workflow_id
      WHERE v.lifecycle_state = 'PUBLISHED'
        AND b.form_id IN (${formIds.map((_, i) => `:f${i}`).join(', ')})`,
    binds,
    BINDING_FETCH,
    { FIELD_MAP_JSON: 'b.field_map_json', CONFIG_JSON: 'v.config_json' },
  );
  return result.map((row) => ({
    ...mapBinding(row),
    workflowId: row.WORKFLOW_ID,
    workflowName: row.WORKFLOW_NAME,
    workflowVersionId: row.WORKFLOW_VERSION_ID,
    versionNo: row.VERSION_NO,
    effectiveFrom: iso(row.EFFECTIVE_FROM),
    effectiveTo: iso(row.EFFECTIVE_TO),
    config: JSON.parse(row.CONFIG_JSON),
  }));
}

/** How many approval requests ran on any version of this workflow. */
export async function countWorkflowRequests(connection, workflowId) {
  const [row] = await rows(
    connection,
    `SELECT COUNT(*) AS n FROM xx_zrv_wf2_instances i
       JOIN xx_zrv_wf2_workflow_versions v ON v.workflow_version_id = i.workflow_version_id
      WHERE v.workflow_id = :workflowId`,
    { workflowId },
  );
  return Number(row.N);
}

/**
 * Deletes a deactivated workflow that no request ever used, with all its versions, their
 * bindings and review log, and workflow-scoped delegation rules. Copies made from its versions
 * keep their design (their "copied from" link is cleared). False when missing or active.
 */
export async function deleteWorkflow(connection, workflowId) {
  const [workflow] = await rows(
    connection,
    `SELECT workflow_id FROM xx_zrv_wf2_workflows
      WHERE workflow_id = :workflowId AND is_active = 'N' FOR UPDATE WAIT 5`,
    { workflowId },
  );
  if (!workflow) return false;
  const versions =
    'SELECT workflow_version_id FROM xx_zrv_wf2_workflow_versions WHERE workflow_id = :workflowId';
  const steps = [
    `DELETE FROM xx_zrv_wf2_reviews WHERE object_type = 'WORKFLOW' AND object_version_id IN (${versions})`,
    `DELETE FROM xx_zrv_wf2_bindings WHERE workflow_version_id IN (${versions})`,
    'DELETE FROM xx_zrv_wf2_delegations WHERE workflow_id = :workflowId',
    `UPDATE xx_zrv_wf2_workflow_versions SET cloned_from_id = NULL WHERE cloned_from_id IN (${versions})`,
    'DELETE FROM xx_zrv_wf2_workflow_versions WHERE workflow_id = :workflowId',
  ];
  for (const sql of steps) await connection.execute(sql, { workflowId });
  const result = await connection.execute(
    'DELETE FROM xx_zrv_wf2_workflows WHERE workflow_id = :workflowId',
    { workflowId },
  );
  return result.rowsAffected === 1;
}
