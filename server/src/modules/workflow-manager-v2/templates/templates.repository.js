import oracledb from 'oracledb';
import { flag, idOut, iso, rows, userName, UTC_NOW, yn } from '../forms/forms.repository.js';

/*
 * XX_ZRV_WF2_TEMPLATES and XX_ZRV_WF2_TEMPLATE_VERSIONS. Only DRAFT versions are changed or deleted
 * here; lifecycle transitions are in publication/versions.repository.js. ZWF2_UX_TPLV_OPEN allows
 * one open version per template; version numbers are allocated under the template's row lock.
 */
const ID = { type: oracledb.STRING };
const CLOB_IN = (val) => ({ val, type: oracledb.DB_TYPE_CLOB });

const COLUMNS = `t.template_id, t.template_code, t.template_name, t.event_code, t.description, t.is_active,
       t.created_at, t.created_by, t.updated_at, t.updated_by, t.row_version,
       (SELECT MAX(v.version_no) FROM xx_zrv_wf2_template_versions v
         WHERE v.template_id = t.template_id AND v.lifecycle_state = 'PUBLISHED') AS published_version_no,
       (SELECT MAX(v.lifecycle_state) KEEP (DENSE_RANK LAST ORDER BY v.version_no)
          FROM xx_zrv_wf2_template_versions v WHERE v.template_id = t.template_id) AS latest_state,
       (SELECT MAX(v.version_no) FROM xx_zrv_wf2_template_versions v WHERE v.template_id = t.template_id) AS latest_version_no`;
const FETCH = { TEMPLATE_ID: ID, CREATED_BY: ID, UPDATED_BY: ID };

const mapTemplate = (row) => ({
  templateId: row.TEMPLATE_ID,
  templateCode: row.TEMPLATE_CODE,
  templateName: row.TEMPLATE_NAME,
  eventCode: row.EVENT_CODE,
  description: row.DESCRIPTION ?? null,
  isActive: flag(row.IS_ACTIVE),
  publishedVersionNo: row.PUBLISHED_VERSION_NO ?? null,
  latestVersionNo: row.LATEST_VERSION_NO ?? null,
  latestState: row.LATEST_STATE ?? null,
  rowVersion: row.ROW_VERSION,
  createdAt: iso(row.CREATED_AT),
  createdBy: row.CREATED_BY,
  updatedAt: iso(row.UPDATED_AT),
  updatedBy: row.UPDATED_BY ?? null,
  updatedByName: row.UPDATED_BY_NAME ?? null,
});

export async function listTemplates(connection, { limit, offset, filters }) {
  const where = [];
  const binds = {};
  if (filters.search) {
    where.push(
      `(t.template_code LIKE :search ESCAPE '\\' OR UPPER(t.template_name) LIKE :search ESCAPE '\\')`,
    );
    binds.search = filters.search;
  }
  if (filters.eventCode) {
    where.push('t.event_code = :eventCode');
    binds.eventCode = filters.eventCode;
  }
  if (filters.status) {
    where.push('t.is_active = :isActive');
    binds.isActive = filters.status === 'ACTIVE' ? 'Y' : 'N';
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [{ TOTAL: total }] = await rows(
    connection,
    `SELECT COUNT(*) AS total FROM xx_zrv_wf2_templates t ${clause}`,
    binds,
  );
  // Keep unfinished work easy to find, then show the most recently changed templates first.
  // Apply this before pagination so drafts and recent edits stay at the top across pages.
  const order = `CASE WHEN (SELECT MAX(v.lifecycle_state) KEEP (DENSE_RANK LAST ORDER BY v.version_no)
      FROM xx_zrv_wf2_template_versions v WHERE v.template_id = t.template_id) = 'DRAFT' THEN 0 ELSE 1 END,
    t.updated_at DESC, t.template_id`;
  const items = await rows(
    connection,
    `SELECT ${COLUMNS}, ${userName('t.updated_by')} AS updated_by_name FROM xx_zrv_wf2_templates t ${clause}
      ORDER BY ${order} OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
    { ...binds, offset, limit },
    FETCH,
  );
  return { total, items: items.map(mapTemplate) };
}

export async function findTemplate(connection, templateId, { forUpdate = false } = {}) {
  if (forUpdate) {
    await connection.execute(
      'SELECT template_id FROM xx_zrv_wf2_templates WHERE template_id = :templateId FOR UPDATE WAIT 5',
      { templateId },
    );
  }
  const [row] = await rows(
    connection,
    `SELECT ${COLUMNS}, ${userName('t.updated_by')} AS updated_by_name FROM xx_zrv_wf2_templates t
      WHERE t.template_id = :templateId`,
    { templateId },
    FETCH,
  );
  return row ? mapTemplate(row) : null;
}

export async function findTemplateByCode(connection, templateCode) {
  const [row] = await rows(
    connection,
    `SELECT ${COLUMNS} FROM xx_zrv_wf2_templates t WHERE t.template_code = :templateCode`,
    { templateCode },
    FETCH,
  );
  return row ? mapTemplate(row) : null;
}

export async function insertTemplate(
  connection,
  { templateCode, templateName, eventCode, description, actorUserId },
) {
  const result = await connection.execute(
    `INSERT INTO xx_zrv_wf2_templates
       (template_code, template_name, event_code, description, is_active, created_at, created_by,
        updated_at, updated_by, row_version)
     VALUES (:templateCode, :templateName, :eventCode, :description, 'Y', ${UTC_NOW}, :actorUserId,
             ${UTC_NOW}, :actorUserId, 1)
     RETURNING template_id INTO :templateId`,
    { templateCode, templateName, eventCode, description, actorUserId, templateId: idOut() },
  );
  return result.outBinds.templateId[0];
}

export async function updateTemplate(
  connection,
  templateId,
  { templateName, description, rowVersion, actorUserId },
) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_templates
        SET template_name = :templateName, description = :description,
            updated_at = ${UTC_NOW}, updated_by = :actorUserId, row_version = row_version + 1
      WHERE template_id = :templateId AND row_version = :rowVersion`,
    { templateName, description, actorUserId, templateId, rowVersion },
  );
  return result.rowsAffected === 1;
}

export async function setTemplateActive(
  connection,
  templateId,
  { isActive, rowVersion, actorUserId },
) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_templates
        SET is_active = :isActive, updated_at = ${UTC_NOW}, updated_by = :actorUserId,
            row_version = row_version + 1
      WHERE template_id = :templateId AND row_version = :rowVersion`,
    { isActive: yn(isActive), actorUserId, templateId, rowVersion },
  );
  return result.rowsAffected === 1;
}

/**
 * Deletes a deactivated template and every version of it. The row is locked and checked inside
 * the same transaction that removes the versions, so the guard cannot be raced. Only deactivation
 * — not a rowVersion — decides whether deletion is allowed.
 */
export async function deleteTemplate(connection, templateId) {
  // A SELECT ... FOR UPDATE reports rowsAffected = 0 in node-oracledb, so check the fetched rows.
  const [parent] = await rows(
    connection,
    `SELECT template_id FROM xx_zrv_wf2_templates
      WHERE template_id = :templateId AND is_active = 'N' FOR UPDATE WAIT 5`,
    { templateId },
  );
  if (!parent) return false;
  await connection.execute(
    `DELETE FROM xx_zrv_wf2_template_versions WHERE template_id = :templateId`,
    { templateId },
  );
  const result = await connection.execute(
    `DELETE FROM xx_zrv_wf2_templates WHERE template_id = :templateId`,
    { templateId },
  );
  return result.rowsAffected === 1;
}

// --- versions ---------------------------------------------------------------------------------------
const VERSION_COLUMNS = `v.template_version_id, v.template_id, v.version_no, v.lifecycle_state, v.config_sha256,
       v.submitted_at, v.submitted_by, v.published_at, v.published_by, v.retired_at,
       v.created_at, v.created_by, v.updated_at, v.updated_by, v.row_version,
       ${userName('v.created_by')} AS created_by_name, ${userName('v.updated_by')} AS updated_by_name,
       ${userName('v.submitted_by')} AS submitted_by_name, ${userName('v.published_by')} AS published_by_name`;
const VERSION_FETCH = {
  TEMPLATE_VERSION_ID: ID,
  TEMPLATE_ID: ID,
  SUBMITTED_BY: ID,
  PUBLISHED_BY: ID,
  CREATED_BY: ID,
  UPDATED_BY: ID,
  CONFIG_JSON: { type: oracledb.STRING },
};

const mapVersion = (row) => ({
  templateVersionId: row.TEMPLATE_VERSION_ID,
  templateId: row.TEMPLATE_ID,
  versionNo: row.VERSION_NO,
  lifecycleState: row.LIFECYCLE_STATE,
  configSha256: row.CONFIG_SHA256,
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

export async function listVersions(connection, templateId) {
  const result = await rows(
    connection,
    `SELECT ${VERSION_COLUMNS} FROM xx_zrv_wf2_template_versions v
      WHERE v.template_id = :templateId ORDER BY v.version_no DESC`,
    { templateId },
    VERSION_FETCH,
  );
  return result.map(mapVersion);
}

export async function findVersion(connection, versionId) {
  const [row] = await rows(
    connection,
    `SELECT ${VERSION_COLUMNS}, v.config_json FROM xx_zrv_wf2_template_versions v
      WHERE v.template_version_id = :versionId`,
    { versionId },
    VERSION_FETCH,
  );
  return row ? { ...mapVersion(row), config: JSON.parse(row.CONFIG_JSON) } : null;
}

/** The published version of a template (by code), with its config — used by workflows. */
export async function findPublishedByCode(connection, templateCode) {
  const [row] = await rows(
    connection,
    `SELECT ${VERSION_COLUMNS}, v.config_json, t.template_code, t.event_code, t.is_active
       FROM xx_zrv_wf2_templates t
       JOIN xx_zrv_wf2_template_versions v ON v.template_id = t.template_id AND v.lifecycle_state = 'PUBLISHED'
      WHERE t.template_code = :templateCode`,
    { templateCode },
    VERSION_FETCH,
  );
  return row
    ? {
        ...mapVersion(row),
        templateCode: row.TEMPLATE_CODE,
        eventCode: row.EVENT_CODE,
        isActive: flag(row.IS_ACTIVE),
        config: JSON.parse(row.CONFIG_JSON),
      }
    : null;
}

/** Active published templates ordered newest-published first (used for global resolution). */
export async function findPublishedTemplates(connection) {
  const result = await rows(
    connection,
    `SELECT ${VERSION_COLUMNS}, v.config_json, t.template_code, t.template_name, t.event_code, t.is_active
       FROM xx_zrv_wf2_templates t
       JOIN xx_zrv_wf2_template_versions v ON v.template_id = t.template_id AND v.lifecycle_state = 'PUBLISHED'
      WHERE t.is_active = 'Y'
      ORDER BY v.published_at DESC NULLS LAST, v.version_no DESC`,
    {},
    VERSION_FETCH,
  );
  return result.map((row) => ({
    ...mapVersion(row),
    templateCode: row.TEMPLATE_CODE,
    templateName: row.TEMPLATE_NAME,
    eventCode: row.EVENT_CODE,
    isActive: flag(row.IS_ACTIVE),
    config: JSON.parse(row.CONFIG_JSON),
  }));
}

/** Global active published template for one workflow event (config.isGlobal === true), or null. */
export async function findGlobalByEvent(connection, eventCode) {
  const result = await rows(
    connection,
    `SELECT ${VERSION_COLUMNS}, v.config_json, t.template_code, t.template_name, t.event_code, t.is_active
       FROM xx_zrv_wf2_templates t
       JOIN xx_zrv_wf2_template_versions v ON v.template_id = t.template_id AND v.lifecycle_state = 'PUBLISHED'
      WHERE t.is_active = 'Y' AND t.event_code = :eventCode
      ORDER BY v.published_at DESC NULLS LAST, v.version_no DESC`,
    { eventCode },
    VERSION_FETCH,
  );
  for (const row of result) {
    const config = JSON.parse(row.CONFIG_JSON);
    if (config?.isGlobal === true) {
      return {
        ...mapVersion(row),
        templateCode: row.TEMPLATE_CODE,
        templateName: row.TEMPLATE_NAME,
        eventCode: row.EVENT_CODE,
        isActive: flag(row.IS_ACTIVE),
        config,
      };
    }
  }
  return null;
}

/**
 * Map eventCode → the newest active published global template, without its text: one small query,
 * so a step always follows the templates as they are now and reads a text only the first time.
 */
export async function findGlobalVersions(connection) {
  const result = await rows(
    connection,
    `SELECT t.event_code, t.template_code, v.template_version_id
       FROM xx_zrv_wf2_templates t
       JOIN xx_zrv_wf2_template_versions v ON v.template_id = t.template_id AND v.lifecycle_state = 'PUBLISHED'
      WHERE t.is_active = 'Y' AND JSON_VALUE(v.config_json, '$.isGlobal') = 'true'
      ORDER BY v.published_at DESC NULLS LAST, v.version_no DESC`,
    {},
    { TEMPLATE_VERSION_ID: ID },
  );
  const versions = new Map();
  for (const row of result) {
    if (versions.has(row.EVENT_CODE)) continue;
    versions.set(row.EVENT_CODE, {
      templateCode: row.TEMPLATE_CODE,
      templateVersionId: row.TEMPLATE_VERSION_ID,
      isActive: true,
    });
  }
  return versions;
}

/** Map eventCode → active published global template (config.isGlobal === true). */
export async function findGlobalPublishedByEvents(connection) {
  const items = await findPublishedTemplates(connection);
  const map = new Map();
  for (const item of items) {
    if (item.config?.isGlobal === true && !map.has(item.eventCode)) {
      map.set(item.eventCode, item);
    }
  }
  return map;
}

/**
 * The published version of each template code, in one round trip (a submission pins every e-mail
 * of its workflow): Map code → { templateVersionId, isActive }. Codes without one are absent.
 */
export async function findPublishedVersionsByCodes(connection, templateCodes) {
  const codes = [...new Set(templateCodes)];
  if (!codes.length) return new Map();
  const binds = Object.fromEntries(codes.map((code, i) => [`c${i}`, code]));
  const result = await rows(
    connection,
    `SELECT t.template_code, t.is_active, v.template_version_id
       FROM xx_zrv_wf2_templates t
       JOIN xx_zrv_wf2_template_versions v ON v.template_id = t.template_id AND v.lifecycle_state = 'PUBLISHED'
      WHERE t.template_code IN (${codes.map((_, i) => `:c${i}`).join(', ')})`,
    binds,
  );
  return new Map(
    result.map((row) => [
      row.TEMPLATE_CODE,
      { templateVersionId: String(row.TEMPLATE_VERSION_ID), isActive: flag(row.IS_ACTIVE) },
    ]),
  );
}

export async function insertVersion(connection, { templateId, config, sha256, actorUserId }) {
  const result = await connection.execute(
    `INSERT INTO xx_zrv_wf2_template_versions
       (template_id, version_no, lifecycle_state, config_json, config_sha256, created_at, created_by,
        updated_at, updated_by, row_version)
     VALUES (:templateId,
             (SELECT NVL(MAX(version_no), 0) + 1 FROM xx_zrv_wf2_template_versions WHERE template_id = :templateId),
             'DRAFT', :config, :sha256, ${UTC_NOW}, :actorUserId, ${UTC_NOW}, :actorUserId, 1)
     RETURNING template_version_id INTO :versionId`,
    {
      templateId,
      config: CLOB_IN(JSON.stringify(config)),
      sha256,
      actorUserId,
      versionId: idOut(),
    },
  );
  return result.outBinds.versionId[0];
}

export async function updateVersion(
  connection,
  versionId,
  { config, sha256, rowVersion, actorUserId },
) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_template_versions
        SET config_json = :config, config_sha256 = :sha256,
            updated_at = ${UTC_NOW}, updated_by = :actorUserId, row_version = row_version + 1
      WHERE template_version_id = :versionId AND row_version = :rowVersion AND lifecycle_state = 'DRAFT'`,
    { config: CLOB_IN(JSON.stringify(config)), sha256, actorUserId, versionId, rowVersion },
  );
  return result.rowsAffected === 1;
}

export async function deleteVersion(connection, versionId, { rowVersion }) {
  const result = await connection.execute(
    `DELETE FROM xx_zrv_wf2_template_versions
      WHERE template_version_id = :versionId AND row_version = :rowVersion AND lifecycle_state = 'DRAFT'`,
    { versionId, rowVersion },
  );
  return result.rowsAffected === 1;
}

/** E-mail address of an application user (their employee-master address). */
export async function userEmail(connection, userId) {
  const [row] = await rows(
    connection,
    `SELECT MAX(e.email_address) AS email FROM xx_zrv_users u
       JOIN xx_digi_emp_master e ON e.employee_number = u.employee_number
      WHERE u.user_id = :userId`,
    { userId },
  );
  return row?.EMAIL ?? null;
}

/** Map userId → e-mail address of several accounts in one round trip (same rule as userEmail). */
export async function userEmails(connection, userIds) {
  const ids = [...new Set(userIds.map(String))];
  const found = new Map();
  for (let start = 0; start < ids.length; start += 500) {
    const chunk = ids.slice(start, start + 500);
    const binds = Object.fromEntries(chunk.map((id, i) => [`u${i}`, id]));
    const result = await rows(
      connection,
      `SELECT u.user_id, MAX(e.email_address) AS email FROM xx_zrv_users u
         JOIN xx_digi_emp_master e ON e.employee_number = u.employee_number
        WHERE u.user_id IN (${chunk.map((_, i) => `:u${i}`).join(', ')})
        GROUP BY u.user_id`,
      binds,
      { USER_ID: ID },
    );
    for (const row of result) if (row.EMAIL) found.set(String(row.USER_ID), row.EMAIL);
  }
  return found;
}
