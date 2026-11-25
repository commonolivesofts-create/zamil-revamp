import oracledb from 'oracledb';
import { iso, rows, userName, UTC_NOW } from '../forms/forms.repository.js';

/*
 * Lifecycle transitions of versioned V2 configuration (form mappings, workflow versions,
 * template versions) and the append-only review history (XX_ZRV_WF2_REVIEWS).
 * Table and column names come only from the fixed TABLES map below — never from input.
 */
const ID = { type: oracledb.STRING };

export const TABLES = Object.freeze({
  MAPPING: { table: 'xx_zrv_wf2_form_mappings', id: 'mapping_id', parent: 'form_id' },
  WORKFLOW: {
    table: 'xx_zrv_wf2_workflow_versions',
    id: 'workflow_version_id',
    parent: 'workflow_id',
  },
  TEMPLATE: {
    table: 'xx_zrv_wf2_template_versions',
    id: 'template_version_id',
    parent: 'template_id',
  },
});

const spec = (type) => {
  const found = TABLES[type];
  if (!found) throw new Error(`Unknown versioned object type ${type}`);
  return found;
};

/** Locks one version row (and returns its lifecycle facts) for a transition. */
export async function lockVersion(connection, type, versionId) {
  const t = spec(type);
  const [row] = await rows(
    connection,
    `SELECT ${t.id} AS version_id, ${t.parent} AS parent_id, lifecycle_state, config_sha256,
            created_by, updated_by, submitted_by, row_version
       FROM ${t.table} WHERE ${t.id} = :versionId FOR UPDATE WAIT 5`,
    { versionId },
    { VERSION_ID: ID, PARENT_ID: ID, CREATED_BY: ID, UPDATED_BY: ID, SUBMITTED_BY: ID },
  );
  if (!row) return null;
  return {
    versionId: row.VERSION_ID,
    parentId: row.PARENT_ID,
    lifecycleState: row.LIFECYCLE_STATE,
    configSha256: row.CONFIG_SHA256,
    createdBy: row.CREATED_BY,
    updatedBy: row.UPDATED_BY ?? null,
    submittedBy: row.SUBMITTED_BY ?? null,
    rowVersion: row.ROW_VERSION,
  };
}

const STAMPS = Object.freeze({
  SUBMIT: 'submitted_at = ' + UTC_NOW + ', submitted_by = :actorUserId,',
  PUBLISH: 'published_at = ' + UTC_NOW + ', published_by = :actorUserId,',
  RETIRE: 'retired_at = ' + UTC_NOW + ', retired_by = :actorUserId,',
});

/** Moves a version from `from` to `to` (optimistic lock); `stamp` records who/when. */
export async function transition(
  connection,
  type,
  versionId,
  { from, to, rowVersion, actorUserId, stamp },
) {
  const t = spec(type);
  const result = await connection.execute(
    `UPDATE ${t.table}
        SET lifecycle_state = :toState, ${stamp ? STAMPS[stamp] : ''}
            updated_at = ${UTC_NOW}, updated_by = :actorUserId, row_version = row_version + 1
      WHERE ${t.id} = :versionId AND lifecycle_state = :fromState AND row_version = :rowVersion`,
    { toState: to, fromState: from, actorUserId, versionId, rowVersion },
  );
  return result.rowsAffected === 1;
}

/** Retires the currently published sibling of a version (publication supersedes it). */
export async function retirePublishedSibling(
  connection,
  type,
  { parentId, exceptId, actorUserId },
) {
  const t = spec(type);
  const result = await connection.execute(
    `UPDATE ${t.table}
        SET lifecycle_state = 'RETIRED', ${STAMPS.RETIRE}
            updated_at = ${UTC_NOW}, updated_by = :actorUserId, row_version = row_version + 1
      WHERE ${t.parent} = :parentId AND lifecycle_state = 'PUBLISHED' AND ${t.id} <> :exceptId`,
    { parentId, exceptId, actorUserId },
  );
  return result.rowsAffected;
}

export async function insertReview(connection, review) {
  await connection.execute(
    `INSERT INTO xx_zrv_wf2_reviews
       (object_type, object_version_id, review_action, from_state, to_state, config_sha256,
        comment_text, actor_user_id, acted_at)
     VALUES (:objectType, :versionId, :action, :fromState, :toState, :sha256, :commentText,
             :actorUserId, ${UTC_NOW})`,
    {
      objectType: review.type,
      versionId: review.versionId,
      action: review.action,
      fromState: review.from,
      toState: review.to,
      sha256: review.sha256,
      commentText: review.comment,
      actorUserId: review.actorUserId,
    },
  );
}

export async function listReviews(connection, type, versionId) {
  const result = await rows(
    connection,
    `SELECT r.review_id, r.review_action, r.from_state, r.to_state, r.config_sha256,
            r.comment_text, r.actor_user_id, r.acted_at, ${userName('r.actor_user_id')} AS actor_name
       FROM xx_zrv_wf2_reviews r
      WHERE r.object_type = :objectType AND r.object_version_id = :versionId
      ORDER BY r.acted_at, r.review_id`,
    { objectType: type, versionId },
    { REVIEW_ID: ID, ACTOR_USER_ID: ID },
  );
  return result.map((row) => ({
    reviewId: row.REVIEW_ID,
    action: row.REVIEW_ACTION,
    fromState: row.FROM_STATE ?? null,
    toState: row.TO_STATE,
    configSha256: row.CONFIG_SHA256 ?? null,
    comment: row.COMMENT_TEXT ?? null,
    actorUserId: row.ACTOR_USER_ID,
    actorName: row.ACTOR_NAME ?? null,
    actedAt: iso(row.ACTED_AT),
  }));
}
