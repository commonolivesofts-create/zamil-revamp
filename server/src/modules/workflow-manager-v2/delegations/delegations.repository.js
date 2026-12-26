import oracledb from 'oracledb';
import { searchPattern } from '../../../database/queryHelpers.js';
import { idOut, iso, rows, userName, UTC_NOW } from '../forms/forms.repository.js';

/*
 * XX_ZRV_WF2_DELEGATIONS (created in M1; checks: no self-delegation, end > start, scope shape,
 * allowed_actions is JSON). The phase (UPCOMING / ACTIVE / EXPIRED / REVOKED) is derived from
 * status and the time window, never stored. Writers serialize on a table lock so the overlap and
 * cycle checks see every committed rule (reads are not blocked). Repositories never commit.
 */
const ID = { type: oracledb.STRING };
const FETCH = {
  DELEGATION_ID: ID,
  DELEGATOR_USER_ID: ID,
  DELEGATE_USER_ID: ID,
  FORM_ID: ID,
  WORKFLOW_ID: ID,
  REVOKED_BY: ID,
  CREATED_BY: ID,
  UPDATED_BY: ID,
};
const tsIn = (value) => (value ? new Date(value) : null);

const PHASE = `CASE WHEN d.status = 'REVOKED' THEN 'REVOKED'
                    WHEN d.end_at <= SYSTIMESTAMP THEN 'EXPIRED'
                    WHEN d.start_at > SYSTIMESTAMP THEN 'UPCOMING'
                    ELSE 'ACTIVE' END`;

const COLUMNS = `d.delegation_id, d.delegator_user_id, d.delegate_user_id, d.scope_type, d.form_id,
       d.workflow_id, d.allowed_actions, d.start_at, d.end_at, d.reason, d.status, d.revoked_at,
       d.revoked_by, d.revoke_reason, d.created_at, d.created_by, d.updated_at, d.updated_by,
       d.row_version, ${PHASE} AS phase,
       ${userName('d.delegator_user_id')} AS delegator_name,
       ${userName('d.delegate_user_id')} AS delegate_name,
       ${userName('d.created_by')} AS created_by_name,
       ${userName('d.revoked_by')} AS revoked_by_name,
       (SELECT f.form_name FROM xx_zrv_wf2_forms f WHERE f.form_id = d.form_id) AS form_name,
       (SELECT w.workflow_name FROM xx_zrv_wf2_workflows w WHERE w.workflow_id = d.workflow_id)
         AS workflow_name`;

const parseActions = (text) => {
  try {
    const value = JSON.parse(text);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

const mapRule = (row) => ({
  delegationId: row.DELEGATION_ID,
  delegatorUserId: row.DELEGATOR_USER_ID,
  delegatorName: row.DELEGATOR_NAME ?? null,
  delegateUserId: row.DELEGATE_USER_ID,
  delegateName: row.DELEGATE_NAME ?? null,
  scopeType: row.SCOPE_TYPE,
  formId: row.FORM_ID ?? null,
  formName: row.FORM_NAME ?? null,
  workflowId: row.WORKFLOW_ID ?? null,
  workflowName: row.WORKFLOW_NAME ?? null,
  allowedActions: parseActions(row.ALLOWED_ACTIONS),
  startAt: iso(row.START_AT),
  endAt: iso(row.END_AT),
  reason: row.REASON ?? null,
  status: row.STATUS,
  phase: row.PHASE,
  revokedAt: iso(row.REVOKED_AT),
  revokedBy: row.REVOKED_BY ?? null,
  revokedByName: row.REVOKED_BY_NAME ?? null,
  revokeReason: row.REVOKE_REASON ?? null,
  createdAt: iso(row.CREATED_AT),
  createdBy: row.CREATED_BY,
  createdByName: row.CREATED_BY_NAME ?? null,
  updatedAt: iso(row.UPDATED_AT),
  updatedBy: row.UPDATED_BY ?? null,
  rowVersion: row.ROW_VERSION,
});

/** Serializes delegation writers until commit/rollback; plain queries are not blocked. */
export async function lockForChange(connection) {
  await connection.execute('LOCK TABLE xx_zrv_wf2_delegations IN SHARE ROW EXCLUSIVE MODE');
}

export async function listDelegations(connection, { limit, offset, filters }) {
  const where = [];
  const binds = {};
  if (filters.delegatorUserId) {
    where.push('d.delegator_user_id = :delegatorUserId');
    binds.delegatorUserId = filters.delegatorUserId;
  }
  if (filters.delegateUserId) {
    where.push('d.delegate_user_id = :delegateUserId');
    binds.delegateUserId = filters.delegateUserId;
  }
  if (filters.phase) {
    where.push(`${PHASE} = :phase`);
    binds.phase = filters.phase;
  }
  if (filters.search) {
    where.push(`(UPPER(${userName('d.delegator_user_id')}) LIKE :search ESCAPE '\\'
                 OR UPPER(${userName('d.delegate_user_id')}) LIKE :search ESCAPE '\\')`);
    binds.search = filters.search;
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [{ TOTAL: total }] = await rows(
    connection,
    `SELECT COUNT(*) AS total FROM xx_zrv_wf2_delegations d ${clause}`,
    binds,
  );
  // Live rules first (active, then upcoming), then the most recent history.
  const items = await rows(
    connection,
    `SELECT ${COLUMNS} FROM xx_zrv_wf2_delegations d ${clause}
      ORDER BY CASE ${PHASE} WHEN 'ACTIVE' THEN 0 WHEN 'UPCOMING' THEN 1 ELSE 2 END,
               CASE WHEN ${PHASE} IN ('ACTIVE', 'UPCOMING') THEN d.start_at END ASC,
               d.end_at DESC, d.delegation_id DESC
      OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
    { ...binds, offset, limit },
    FETCH,
  );
  return { total, items: items.map(mapRule) };
}

export async function findDelegation(connection, delegationId, { forUpdate = false } = {}) {
  const [row] = await rows(
    connection,
    `SELECT ${COLUMNS} FROM xx_zrv_wf2_delegations d WHERE d.delegation_id = :delegationId
      ${forUpdate ? 'FOR UPDATE OF d.row_version WAIT 5' : ''}`,
    { delegationId },
    FETCH,
  );
  return row ? mapRule(row) : null;
}

/** Every rule that is not revoked and has not ended (all people: cycles cross people). */
export async function liveDelegations(connection) {
  const result = await rows(
    connection,
    `SELECT ${COLUMNS} FROM xx_zrv_wf2_delegations d
      WHERE d.status = 'ACTIVE' AND d.end_at > SYSTIMESTAMP`,
    {},
    FETCH,
  );
  return result.map(mapRule);
}

/** Workflow ↔ form pairs that have a binding (any version): FORM and WORKFLOW scopes overlap. */
export async function workflowFormPairs(connection) {
  const result = await rows(
    connection,
    `SELECT DISTINCT v.workflow_id, b.form_id
       FROM xx_zrv_wf2_bindings b
       JOIN xx_zrv_wf2_workflow_versions v ON v.workflow_version_id = b.workflow_version_id`,
    {},
    { WORKFLOW_ID: ID, FORM_ID: ID },
  );
  return result.map((row) => ({ workflowId: row.WORKFLOW_ID, formId: row.FORM_ID }));
}

export async function insertDelegation(connection, rule) {
  const result = await connection.execute(
    `INSERT INTO xx_zrv_wf2_delegations
       (delegator_user_id, delegate_user_id, scope_type, form_id, workflow_id, allowed_actions,
        start_at, end_at, reason, status, created_at, created_by, updated_at, updated_by)
     VALUES (:delegatorUserId, :delegateUserId, :scopeType, :formId, :workflowId, :allowedActions,
             :startAt, :endAt, :reason, 'ACTIVE', ${UTC_NOW}, :actorUserId, ${UTC_NOW}, :actorUserId)
     RETURNING delegation_id INTO :id`,
    {
      delegatorUserId: rule.delegatorUserId,
      delegateUserId: rule.delegateUserId,
      scopeType: rule.scopeType,
      formId: rule.formId ?? null,
      workflowId: rule.workflowId ?? null,
      allowedActions: JSON.stringify(rule.allowedActions),
      startAt: tsIn(rule.startAt),
      endAt: tsIn(rule.endAt),
      reason: rule.reason ?? null,
      actorUserId: rule.actorUserId,
      id: idOut(),
    },
  );
  return result.outBinds.id[0];
}

export async function updateDelegation(connection, delegationId, rule) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_delegations
        SET delegate_user_id = :delegateUserId, scope_type = :scopeType, form_id = :formId,
            workflow_id = :workflowId, allowed_actions = :allowedActions, start_at = :startAt,
            end_at = :endAt, reason = :reason, updated_at = ${UTC_NOW}, updated_by = :actorUserId,
            row_version = row_version + 1
      WHERE delegation_id = :delegationId AND row_version = :rowVersion AND status = 'ACTIVE'`,
    {
      delegateUserId: rule.delegateUserId,
      scopeType: rule.scopeType,
      formId: rule.formId ?? null,
      workflowId: rule.workflowId ?? null,
      allowedActions: JSON.stringify(rule.allowedActions),
      startAt: tsIn(rule.startAt),
      endAt: tsIn(rule.endAt),
      reason: rule.reason ?? null,
      actorUserId: rule.actorUserId,
      delegationId,
      rowVersion: rule.rowVersion,
    },
  );
  return result.rowsAffected === 1;
}

export async function revokeDelegation(
  connection,
  delegationId,
  { reason, rowVersion, actorUserId },
) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_delegations
        SET status = 'REVOKED', revoked_at = ${UTC_NOW}, revoked_by = :actorUserId,
            revoke_reason = :reason, updated_at = ${UTC_NOW}, updated_by = :actorUserId,
            row_version = row_version + 1
      WHERE delegation_id = :delegationId AND row_version = :rowVersion AND status = 'ACTIVE'`,
    { reason: reason ?? null, actorUserId, delegationId, rowVersion },
  );
  return result.rowsAffected === 1;
}

const ACCOUNT_COLUMNS = `u.user_id, u.employee_number, e.full_name, e.job_title, e.department`;
const mapAccount = (row) => ({
  userId: row.USER_ID,
  employeeNumber: row.EMPLOYEE_NUMBER,
  fullName: row.FULL_NAME ?? null,
  jobTitle: row.JOB_TITLE ?? null,
  department: row.DEPARTMENT ?? null,
});

/** People who can act on tasks: an ACTIVE application account of a current employee. */
export async function searchAccounts(connection, { search, limit }) {
  const result = await rows(
    connection,
    `SELECT ${ACCOUNT_COLUMNS} FROM xx_zrv_users u
       JOIN xx_digi_emp_master e ON e.employee_number = u.employee_number
      WHERE u.account_status = 'ACTIVE' AND e.current_emp_flag = 'Y'
        AND (u.employee_number = :exact OR UPPER(e.full_name) LIKE :pattern ESCAPE '\\')
      ORDER BY e.full_name
      FETCH FIRST :limit ROWS ONLY`,
    {
      exact: search,
      pattern: searchPattern(search),
      limit,
    },
    { USER_ID: ID },
  );
  return result.map(mapAccount);
}

/** One of them, with their e-mail address, or null. */
export async function findAccount(connection, userId) {
  const [row] = await rows(
    connection,
    `SELECT ${ACCOUNT_COLUMNS}, e.email_address FROM xx_zrv_users u
       JOIN xx_digi_emp_master e ON e.employee_number = u.employee_number
      WHERE u.user_id = :userId AND u.account_status = 'ACTIVE' AND e.current_emp_flag = 'Y'
      FETCH FIRST 1 ROWS ONLY`,
    { userId },
    { USER_ID: ID },
  );
  return row ? { ...mapAccount(row), email: row.EMAIL_ADDRESS ?? null } : null;
}

/** Active forms and workflows a delegation can be limited to (names only). */
export async function scopeOptions(connection) {
  const forms = await rows(
    connection,
    `SELECT form_id, form_code, form_name FROM xx_zrv_wf2_forms
      WHERE is_active = 'Y' ORDER BY UPPER(form_name)`,
    {},
    { FORM_ID: ID },
  );
  const workflows = await rows(
    connection,
    `SELECT workflow_id, workflow_code, workflow_name FROM xx_zrv_wf2_workflows
      WHERE is_active = 'Y' ORDER BY UPPER(workflow_name)`,
    {},
    { WORKFLOW_ID: ID },
  );
  return {
    forms: forms.map((r) => ({ formId: r.FORM_ID, formCode: r.FORM_CODE, formName: r.FORM_NAME })),
    workflows: workflows.map((r) => ({
      workflowId: r.WORKFLOW_ID,
      workflowCode: r.WORKFLOW_CODE,
      workflowName: r.WORKFLOW_NAME,
    })),
  };
}
