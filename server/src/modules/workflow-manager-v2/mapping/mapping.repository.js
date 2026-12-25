import oracledb from 'oracledb';
import { idOut, iso, rows, rowsWithText, userName, UTC_NOW } from '../forms/forms.repository.js';

/*
 * XX_ZRV_WF2_FORM_MAPPINGS: versioned form data mappings. Only DRAFT rows are changed or deleted
 * here (the WHERE clause enforces it); lifecycle transitions live in publication/versions.repository.js.
 * Version numbers are allocated under the parent form's row lock (taken by the service), and
 * ZWF2_UX_MAP_OPEN guarantees at most one open version per form.
 */
const ID = { type: oracledb.STRING };
const CLOB_IN = (val) => ({ val, type: oracledb.DB_TYPE_CLOB });

const META = `m.mapping_id, m.form_id, m.version_no, m.lifecycle_state, m.config_sha256,
       m.validated_at, m.submitted_at, m.submitted_by, m.published_at, m.published_by,
       m.retired_at, m.retired_by, m.created_at, m.created_by, m.updated_at, m.updated_by,
       m.row_version,
       ${userName('m.created_by')} AS created_by_name,
       ${userName('m.updated_by')} AS updated_by_name,
       ${userName('m.submitted_by')} AS submitted_by_name,
       ${userName('m.published_by')} AS published_by_name`;

const FETCH = {
  MAPPING_ID: ID,
  FORM_ID: ID,
  SUBMITTED_BY: ID,
  PUBLISHED_BY: ID,
  RETIRED_BY: ID,
  CREATED_BY: ID,
  UPDATED_BY: ID,
  CONFIG_JSON: { type: oracledb.STRING },
};

const mapMeta = (row) => ({
  mappingId: row.MAPPING_ID,
  formId: row.FORM_ID,
  versionNo: row.VERSION_NO,
  lifecycleState: row.LIFECYCLE_STATE,
  configSha256: row.CONFIG_SHA256,
  validatedAt: iso(row.VALIDATED_AT),
  submittedAt: iso(row.SUBMITTED_AT),
  submittedBy: row.SUBMITTED_BY ?? null,
  submittedByName: row.SUBMITTED_BY_NAME ?? null,
  publishedAt: iso(row.PUBLISHED_AT),
  publishedBy: row.PUBLISHED_BY ?? null,
  publishedByName: row.PUBLISHED_BY_NAME ?? null,
  retiredAt: iso(row.RETIRED_AT),
  createdAt: iso(row.CREATED_AT),
  createdBy: row.CREATED_BY,
  createdByName: row.CREATED_BY_NAME ?? null,
  updatedAt: iso(row.UPDATED_AT),
  updatedBy: row.UPDATED_BY ?? null,
  updatedByName: row.UPDATED_BY_NAME ?? null,
  rowVersion: row.ROW_VERSION,
});

export async function listMappings(connection, formId) {
  const result = await rows(
    connection,
    `SELECT ${META} FROM xx_zrv_wf2_form_mappings m WHERE m.form_id = :formId ORDER BY m.version_no DESC`,
    { formId },
    FETCH,
  );
  return result.map(mapMeta);
}

export async function findMapping(connection, mappingId) {
  const [row] = await rows(
    connection,
    `SELECT ${META}, m.config_json FROM xx_zrv_wf2_form_mappings m WHERE m.mapping_id = :mappingId`,
    { mappingId },
    FETCH,
  );
  return row ? { ...mapMeta(row), config: JSON.parse(row.CONFIG_JSON) } : null;
}

export async function findPublishedMapping(connection, formId) {
  const [row] = await rowsWithText(
    connection,
    (text) => `SELECT ${META}, ${text.CONFIG_JSON} FROM xx_zrv_wf2_form_mappings m
      WHERE m.form_id = :formId AND m.lifecycle_state = 'PUBLISHED'`,
    { formId },
    FETCH,
    { CONFIG_JSON: 'm.config_json' },
  );
  return row ? { ...mapMeta(row), config: JSON.parse(row.CONFIG_JSON) } : null;
}

export async function insertMapping(connection, { formId, config, sha256, actorUserId }) {
  const result = await connection.execute(
    `INSERT INTO xx_zrv_wf2_form_mappings
       (form_id, version_no, lifecycle_state, config_json, config_sha256, validated_at,
        created_at, created_by, updated_at, updated_by, row_version)
     VALUES (:formId,
             (SELECT NVL(MAX(version_no), 0) + 1 FROM xx_zrv_wf2_form_mappings WHERE form_id = :formId),
             'DRAFT', :config, :sha256, ${UTC_NOW}, ${UTC_NOW}, :actorUserId, ${UTC_NOW}, :actorUserId, 1)
     RETURNING mapping_id INTO :mappingId`,
    { formId, config: CLOB_IN(JSON.stringify(config)), sha256, actorUserId, mappingId: idOut() },
  );
  return result.outBinds.mappingId[0];
}

export async function updateMappingConfig(
  connection,
  mappingId,
  { config, sha256, rowVersion, actorUserId },
) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_form_mappings
        SET config_json = :config, config_sha256 = :sha256, validated_at = ${UTC_NOW},
            updated_at = ${UTC_NOW}, updated_by = :actorUserId, row_version = row_version + 1
      WHERE mapping_id = :mappingId AND row_version = :rowVersion AND lifecycle_state = 'DRAFT'`,
    { config: CLOB_IN(JSON.stringify(config)), sha256, actorUserId, mappingId, rowVersion },
  );
  return result.rowsAffected === 1;
}

export async function deleteMapping(connection, mappingId, { rowVersion }) {
  const result = await connection.execute(
    `DELETE FROM xx_zrv_wf2_form_mappings
      WHERE mapping_id = :mappingId AND row_version = :rowVersion AND lifecycle_state = 'DRAFT'
        AND NOT EXISTS (SELECT 1 FROM xx_zrv_wf2_bindings b WHERE b.mapping_id = :mappingId)`,
    { mappingId, rowVersion },
  );
  return result.rowsAffected === 1;
}
