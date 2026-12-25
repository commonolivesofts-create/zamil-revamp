import oracledb from 'oracledb';
import { idOut, iso, rows, rowsWithText, userName, UTC_NOW } from '../forms/forms.repository.js';

/*
 * Runtime tables (docs/db/migrations/2026-11-26-wf2-runtime-schema/): instances (cycles), stages,
 * tasks, actions (append-only history), FYI and exceptions. Values are always bound; timestamps
 * are written in UTC. Repositories never commit or roll back — submission runs inside the form's
 * own transaction.
 */
const ID = { type: oracledb.STRING };
const CLOB = { type: oracledb.STRING };
// Text up to 32 KB is bound as a plain string (one round trip); only longer text becomes a
// temporary LOB, which costs several round trips to the cloud database.
const MAX_STRING_BIND_BYTES = 32767;
const CLOB_IN = (val) =>
  typeof val === 'string' && Buffer.byteLength(val, 'utf8') <= MAX_STRING_BIND_BYTES
    ? val
    : { val, type: oracledb.DB_TYPE_CLOB };
const tsIn = (value) => (value ? new Date(value) : null);
const parse = (text, fallback = null) => {
  try {
    return text ? JSON.parse(text) : fallback;
  } catch {
    return fallback;
  }
};

/** Cycles of one business record, newest first. */
export async function listCycles(connection, formId, keyHash) {
  const result = await rows(
    connection,
    `SELECT instance_id, cycle_no, status, event_code FROM xx_zrv_wf2_instances
      WHERE form_id = :formId AND record_key_hash = :keyHash
      ORDER BY cycle_no DESC`,
    { formId, keyHash },
    { INSTANCE_ID: ID },
  );
  return result.map((r) => ({
    instanceId: r.INSTANCE_ID,
    cycleNo: r.CYCLE_NO,
    status: r.STATUS,
    eventCode: r.EVENT_CODE,
  }));
}

export async function insertInstance(connection, i) {
  const result = await connection.execute(
    `INSERT INTO xx_zrv_wf2_instances
       (form_id, event_code, record_key_json, record_key_hash, record_reference, cycle_no,
        previous_instance_id, binding_id, workflow_version_id, mapping_id, route_id, scope_value,
        status, current_stage_no, requester_user_id, requester_number, snapshot_json,
        submitted_at, submitted_by, created_at, updated_at)
     VALUES (:formId, :eventCode, :keyJson, :keyHash, :reference, :cycleNo, :previousInstanceId,
             :bindingId, :workflowVersionId, :mappingId, :routeId, :scopeValue, 'IN_PROCESS',
             :currentStageNo, :requesterUserId, :requesterNumber, :snapshot, :at, :submittedBy,
             ${UTC_NOW}, ${UTC_NOW})
     RETURNING instance_id INTO :id`,
    {
      formId: i.formId,
      eventCode: i.eventCode,
      keyJson: i.keyJson,
      keyHash: i.keyHash,
      reference: i.reference ?? null,
      cycleNo: i.cycleNo,
      previousInstanceId: i.previousInstanceId ?? null,
      bindingId: i.bindingId,
      workflowVersionId: i.workflowVersionId,
      mappingId: i.mappingId,
      routeId: i.routeId,
      scopeValue: i.scopeValue ?? null,
      currentStageNo: i.currentStageNo ?? null,
      requesterUserId: i.requesterUserId ?? null,
      requesterNumber: i.requesterNumber ?? null,
      snapshot: CLOB_IN(JSON.stringify(i.snapshot)),
      at: tsIn(i.at),
      submittedBy: i.submittedBy,
      id: idOut(),
    },
  );
  return result.outBinds.id[0];
}

export async function insertStage(connection, s) {
  const result = await connection.execute(
    `INSERT INTO xx_zrv_wf2_stages
       (instance_id, stage_no, iteration_no, level_id, level_name, approval_mode, quorum, status,
        activated_at, completed_at)
     VALUES (:instanceId, :stageNo, :iterationNo, :levelId, :levelName, :approvalMode, :quorum, :status, :activatedAt,
             :completedAt)
     RETURNING stage_id INTO :id`,
    {
      instanceId: s.instanceId,
      stageNo: s.stageNo,
      iterationNo: s.iterationNo ?? 1,
      levelId: s.levelId,
      levelName: s.levelName,
      approvalMode: s.mode,
      quorum: s.quorum ?? null,
      status: s.status,
      activatedAt: tsIn(s.activatedAt),
      completedAt: tsIn(s.completedAt),
      id: idOut(),
    },
  );
  return result.outBinds.id[0];
}

export async function insertTask(connection, t) {
  const result = await connection.execute(
    `INSERT INTO xx_zrv_wf2_tasks
       (instance_id, stage_id, original_user_id, original_number, holder_user_id,
        on_behalf_of_user_id, delegation_id, allowed_actions, status, assigned_at, due_at,
        next_reminder_at, escalate_at)
     VALUES (:instanceId, :stageId, :originalUserId, :originalNumber, :holderUserId,
             :onBehalfOfUserId, :delegationId, :allowedActions, 'OPEN', :assignedAt, :dueAt,
             :nextReminderAt, :escalateAt)
     RETURNING task_id INTO :id`,
    {
      instanceId: t.instanceId,
      stageId: t.stageId,
      originalUserId: t.originalUserId,
      originalNumber: t.originalNumber,
      holderUserId: t.holderUserId,
      onBehalfOfUserId: t.onBehalfOfUserId ?? null,
      delegationId: t.delegationId ?? null,
      allowedActions: JSON.stringify(t.allowedActions),
      assignedAt: tsIn(t.assignedAt),
      dueAt: tsIn(t.dueAt),
      nextReminderAt: tsIn(t.nextReminderAt),
      escalateAt: tsIn(t.escalateAt),
      id: idOut(),
    },
  );
  return result.outBinds.id[0];
}

export async function insertFyi(connection, f) {
  await connection.execute(
    `INSERT INTO xx_zrv_wf2_fyis (instance_id, stage_id, user_id, employee_number, created_at)
     VALUES (:instanceId, :stageId, :userId, :employeeNumber, :at)`,
    {
      instanceId: f.instanceId,
      stageId: f.stageId,
      userId: f.userId ?? null,
      employeeNumber: f.employeeNumber,
      at: tsIn(f.at),
    },
  );
}

/** Appends one history row (history is never updated). */
export async function insertAction(connection, a) {
  await connection.execute(
    `INSERT INTO xx_zrv_wf2_actions
       (instance_id, stage_id, task_id, action_code, actor_user_id, on_behalf_of_user_id,
        from_user_id, to_user_id, comment_text, detail_json, acted_at)
     VALUES (:instanceId, :stageId, :taskId, :actionCode, :actorUserId, :onBehalfOfUserId,
             :fromUserId, :toUserId, :commentText, :detail, :at)`,
    {
      instanceId: a.instanceId,
      stageId: a.stageId ?? null,
      taskId: a.taskId ?? null,
      actionCode: a.actionCode,
      actorUserId: a.actorUserId ?? null,
      onBehalfOfUserId: a.onBehalfOfUserId ?? null,
      fromUserId: a.fromUserId ?? null,
      toUserId: a.toUserId ?? null,
      commentText: a.comment ?? null,
      detail: a.detail ? JSON.stringify(a.detail) : null,
      at: tsIn(a.at),
    },
  );
}

// COMMENT_TEXT and DETAIL_JSON are VARCHAR2(4000 CHAR): at most 16,000 bytes in AL32UTF8.
const ACTION_TEXT_BYTES = 16000;
const ACTION_ID_BIND = { type: oracledb.STRING, maxSize: 40 };
const ACTION_BIND_DEFS = {
  instanceId: ACTION_ID_BIND,
  stageId: ACTION_ID_BIND,
  taskId: ACTION_ID_BIND,
  actionCode: { type: oracledb.STRING, maxSize: 160 },
  actorUserId: ACTION_ID_BIND,
  onBehalfOfUserId: ACTION_ID_BIND,
  fromUserId: ACTION_ID_BIND,
  toUserId: ACTION_ID_BIND,
  commentText: { type: oracledb.STRING, maxSize: ACTION_TEXT_BYTES },
  detail: { type: oracledb.STRING, maxSize: ACTION_TEXT_BYTES },
  at: { type: oracledb.DB_TYPE_TIMESTAMP_LTZ },
};
const idText = (value) => (value === null || value === undefined ? null : String(value));

/**
 * Appends several history rows in one round trip (same rows, same order as insertAction one by
 * one). Text the binds cannot hold falls back to single inserts, so Oracle reports it as before.
 */
export async function insertActions(connection, actions) {
  const binds = actions.map((a) => ({
    instanceId: idText(a.instanceId),
    stageId: idText(a.stageId),
    taskId: idText(a.taskId),
    actionCode: a.actionCode,
    actorUserId: idText(a.actorUserId),
    onBehalfOfUserId: idText(a.onBehalfOfUserId),
    fromUserId: idText(a.fromUserId),
    toUserId: idText(a.toUserId),
    commentText: a.comment ?? null,
    detail: a.detail ? JSON.stringify(a.detail) : null,
    at: tsIn(a.at),
  }));
  const fits = binds.every(
    (b) =>
      Buffer.byteLength(b.commentText ?? '', 'utf8') <= ACTION_TEXT_BYTES &&
      Buffer.byteLength(b.detail ?? '', 'utf8') <= ACTION_TEXT_BYTES &&
      Buffer.byteLength(b.actionCode ?? '', 'utf8') <= 160,
  );
  if (binds.length < 2 || !fits || typeof connection.executeMany !== 'function') {
    for (const action of actions) await insertAction(connection, action);
    return;
  }
  await connection.executeMany(
    `INSERT INTO xx_zrv_wf2_actions
       (instance_id, stage_id, task_id, action_code, actor_user_id, on_behalf_of_user_id,
        from_user_id, to_user_id, comment_text, detail_json, acted_at)
     VALUES (:instanceId, :stageId, :taskId, :actionCode, :actorUserId, :onBehalfOfUserId,
             :fromUserId, :toUserId, :commentText, :detail, :at)`,
    binds,
    { bindDefs: ACTION_BIND_DEFS },
  );
}

export async function insertException(connection, e) {
  const result = await connection.execute(
    `INSERT INTO xx_zrv_wf2_exceptions
       (form_id, instance_id, event_code, record_key_json, record_key_hash, error_code, message,
        detail_json, status, created_at, created_by)
     VALUES (:formId, :instanceId, :eventCode, :keyJson, :keyHash, :errorCode, :message, :detail,
             'OPEN', ${UTC_NOW}, :createdBy)
     RETURNING exception_id INTO :id`,
    {
      formId: e.formId,
      instanceId: e.instanceId ?? null,
      eventCode: e.eventCode ?? null,
      keyJson: e.keyJson ?? null,
      keyHash: e.keyHash ?? null,
      errorCode: e.errorCode,
      message: e.message.slice(0, 2000),
      detail: e.detail ? JSON.stringify(e.detail).slice(0, 4000) : null,
      createdBy: e.createdBy ?? null,
      id: idOut(),
    },
  );
  return result.outBinds.id[0];
}

// --- reads ----------------------------------------------------------------------------------------
const INSTANCE_FETCH = {
  INSTANCE_ID: ID,
  FORM_ID: ID,
  PREVIOUS_INSTANCE_ID: ID,
  WORKFLOW_VERSION_ID: ID,
  MAPPING_ID: ID,
  REQUESTER_USER_ID: ID,
  SUBMITTED_BY: ID,
};
const SNAPSHOT = { SNAPSHOT_JSON: 'i.snapshot_json' };
const INSTANCE_COLUMNS = `i.instance_id, i.form_id, f.form_code, f.form_name, f.detail_route,
       i.cycle_no, i.event_code, i.status, i.previous_instance_id, i.workflow_version_id,
       i.mapping_id, i.route_id, i.current_stage_no, i.record_reference, i.record_key_json,
       i.requester_user_id, i.requester_number, i.submitted_at, i.submitted_by, i.completed_at,
       i.row_version, ${userName('i.submitted_by')} AS submitted_by_name,
       ${userName('i.requester_user_id')} AS requester_name`;

const mapInstance = (i, { snapshot = true } = {}) => ({
  instanceId: i.INSTANCE_ID,
  formId: i.FORM_ID,
  formCode: i.FORM_CODE,
  formName: i.FORM_NAME,
  detailRoute: i.DETAIL_ROUTE ?? null,
  cycleNo: i.CYCLE_NO,
  eventCode: i.EVENT_CODE,
  status: i.STATUS,
  previousInstanceId: i.PREVIOUS_INSTANCE_ID ?? null,
  workflowVersionId: i.WORKFLOW_VERSION_ID,
  mappingId: i.MAPPING_ID,
  routeId: i.ROUTE_ID,
  currentStageNo: i.CURRENT_STAGE_NO ?? null,
  reference: i.RECORD_REFERENCE ?? null,
  recordKey: parse(i.RECORD_KEY_JSON, {}),
  requesterUserId: i.REQUESTER_USER_ID ?? null,
  requesterNumber: i.REQUESTER_NUMBER ?? null,
  requesterName: i.REQUESTER_NAME ?? null,
  submittedAt: iso(i.SUBMITTED_AT),
  submittedBy: i.SUBMITTED_BY,
  submittedByName: i.SUBMITTED_BY_NAME ?? null,
  completedAt: iso(i.COMPLETED_AT),
  rowVersion: i.ROW_VERSION,
  ...(snapshot ? { snapshot: parse(i.SNAPSHOT_JSON, {}) } : {}),
});

/** One request (cycle); `forUpdate` locks it so decisions on it run one at a time. */
export async function findRequest(connection, instanceId, { forUpdate = false } = {}) {
  return oneRequest(connection, 'i.instance_id = :instanceId', { instanceId }, forUpdate);
}

/** The request a task belongs to, locked, so decisions on it run one at a time. */
export async function lockRequestOfTask(connection, taskId) {
  return oneRequest(
    connection,
    'i.instance_id = (SELECT k.instance_id FROM xx_zrv_wf2_tasks k WHERE k.task_id = :taskId)',
    { taskId },
    true,
  );
}

// Waiting for the lock and reading are one statement: when the row changed while it waited, Oracle
// runs the query again, so what is returned is always the locked state.
async function oneRequest(connection, where, binds, forUpdate) {
  const [row] = await rowsWithText(
    connection,
    (text) => `SELECT ${INSTANCE_COLUMNS}, ${text.SNAPSHOT_JSON}
       FROM xx_zrv_wf2_instances i JOIN xx_zrv_wf2_forms f ON f.form_id = i.form_id
      WHERE ${where}${forUpdate ? ' FOR UPDATE OF i.instance_id WAIT 5' : ''}`,
    binds,
    INSTANCE_FETCH,
    SNAPSHOT,
  );
  return row ? mapInstance(row) : null;
}

const mapStage = (s) => ({
  stageId: s.STAGE_ID,
  stageNo: s.STAGE_NO,
  iterationNo: s.ITERATION_NO,
  levelId: s.LEVEL_ID,
  levelName: s.LEVEL_NAME,
  mode: s.APPROVAL_MODE,
  quorum: s.QUORUM ?? null,
  status: s.STATUS,
  activatedAt: iso(s.ACTIVATED_AT),
  completedAt: iso(s.COMPLETED_AT),
  rowVersion: s.ROW_VERSION,
});

export async function listStages(connection, instanceId) {
  const result = await rows(
    connection,
    `SELECT stage_id, stage_no, iteration_no, level_id, level_name, approval_mode, quorum, status,
            activated_at, completed_at, row_version
       FROM xx_zrv_wf2_stages WHERE instance_id = :instanceId ORDER BY stage_no, iteration_no`,
    { instanceId },
    { STAGE_ID: ID },
  );
  return result.map(mapStage);
}

const TASK_COLUMNS = `t.task_id, t.instance_id, t.stage_id, t.original_user_id, t.original_number,
       t.holder_user_id, t.on_behalf_of_user_id, t.allowed_actions, t.status, t.outcome,
       t.assigned_at, t.due_at, t.next_reminder_at, t.escalate_at, t.escalated_at, t.completed_at,
       t.completed_by,
       t.row_version,
       ${userName('t.original_user_id')} AS original_name,
       ${userName('t.holder_user_id')} AS holder_name`;
const TASK_FETCH = {
  TASK_ID: ID,
  INSTANCE_ID: ID,
  STAGE_ID: ID,
  ORIGINAL_USER_ID: ID,
  HOLDER_USER_ID: ID,
  ON_BEHALF_OF_USER_ID: ID,
  COMPLETED_BY: ID,
};
const mapTask = (t) => ({
  taskId: t.TASK_ID,
  instanceId: t.INSTANCE_ID,
  stageId: t.STAGE_ID,
  originalUserId: t.ORIGINAL_USER_ID,
  originalNumber: t.ORIGINAL_NUMBER,
  originalName: t.ORIGINAL_NAME ?? null,
  holderUserId: t.HOLDER_USER_ID,
  holderName: t.HOLDER_NAME ?? null,
  onBehalfOfUserId: t.ON_BEHALF_OF_USER_ID ?? null,
  allowedActions: parse(t.ALLOWED_ACTIONS, []),
  status: t.STATUS,
  outcome: t.OUTCOME ?? null,
  assignedAt: iso(t.ASSIGNED_AT),
  dueAt: iso(t.DUE_AT),
  nextReminderAt: iso(t.NEXT_REMINDER_AT),
  escalateAt: iso(t.ESCALATE_AT),
  escalatedAt: iso(t.ESCALATED_AT),
  completedAt: iso(t.COMPLETED_AT),
  completedBy: t.COMPLETED_BY ?? null,
  rowVersion: t.ROW_VERSION,
});

export async function listTasks(connection, instanceId) {
  const result = await rows(
    connection,
    `SELECT ${TASK_COLUMNS} FROM xx_zrv_wf2_tasks t WHERE t.instance_id = :instanceId ORDER BY t.task_id`,
    { instanceId },
    TASK_FETCH,
  );
  return result.map(mapTask);
}

/**
 * Where a request stands, in one round trip: its stages and tasks (as listStages and listTasks
 * return them) and how many requests for information are open.
 */
export async function findProgress(connection, instanceId) {
  const result = await rows(
    connection,
    `SELECT ${TASK_COLUMNS}, s.stage_id AS s_stage_id, s.stage_no, s.iteration_no, s.level_id,
            s.level_name, s.approval_mode, s.quorum, s.status AS s_status, s.activated_at,
            s.completed_at AS s_completed_at, s.row_version AS s_row_version,
            (SELECT COUNT(*) FROM xx_zrv_wf2_rfis r
              WHERE r.instance_id = s.instance_id AND r.status = 'OPEN') AS open_rfis
       FROM xx_zrv_wf2_stages s
       LEFT JOIN xx_zrv_wf2_tasks t ON t.stage_id = s.stage_id
      WHERE s.instance_id = :instanceId
      ORDER BY s.stage_no, s.iteration_no, t.task_id`,
    { instanceId },
    { ...TASK_FETCH, S_STAGE_ID: ID },
  );
  const stages = new Map();
  for (const row of result) {
    if (stages.has(row.S_STAGE_ID)) continue;
    stages.set(
      row.S_STAGE_ID,
      mapStage({
        ...row,
        STAGE_ID: row.S_STAGE_ID,
        STATUS: row.S_STATUS,
        COMPLETED_AT: row.S_COMPLETED_AT,
        ROW_VERSION: row.S_ROW_VERSION,
      }),
    );
  }
  return {
    stages: [...stages.values()],
    tasks: result
      .filter((row) => row.TASK_ID !== null)
      .map(mapTask)
      .sort((a, b) => a.taskId - b.taskId),
    openRfis: result[0]?.OPEN_RFIS ?? 0,
  };
}

export async function findTask(connection, taskId) {
  const [row] = await rows(
    connection,
    `SELECT ${TASK_COLUMNS} FROM xx_zrv_wf2_tasks t WHERE t.task_id = :taskId`,
    { taskId },
    TASK_FETCH,
  );
  return row ? mapTask(row) : null;
}

export async function listActions(connection, instanceId) {
  const result = await rows(
    connection,
    `SELECT a.action_id, a.stage_id, a.task_id, a.action_code, a.actor_user_id,
            a.on_behalf_of_user_id, a.from_user_id, a.to_user_id, a.comment_text, a.detail_json,
            a.acted_at, ${userName('a.actor_user_id')} AS actor_name,
            ${userName('a.to_user_id')} AS to_name
       FROM xx_zrv_wf2_actions a WHERE a.instance_id = :instanceId ORDER BY a.acted_at, a.action_id`,
    { instanceId },
    {
      ACTION_ID: ID,
      STAGE_ID: ID,
      TASK_ID: ID,
      ACTOR_USER_ID: ID,
      ON_BEHALF_OF_USER_ID: ID,
      FROM_USER_ID: ID,
      TO_USER_ID: ID,
    },
  );
  return result.map((a) => ({
    actionId: a.ACTION_ID,
    stageId: a.STAGE_ID ?? null,
    taskId: a.TASK_ID ?? null,
    actionCode: a.ACTION_CODE,
    actorUserId: a.ACTOR_USER_ID ?? null,
    actorName: a.ACTOR_NAME ?? null,
    onBehalfOfUserId: a.ON_BEHALF_OF_USER_ID ?? null,
    fromUserId: a.FROM_USER_ID ?? null,
    toUserId: a.TO_USER_ID ?? null,
    toName: a.TO_NAME ?? null,
    comment: a.COMMENT_TEXT ?? null,
    detail: parse(a.DETAIL_JSON),
    actedAt: iso(a.ACTED_AT),
  }));
}

/** Every cycle of a record with its stages, tasks and history (oldest cycle first). */
export async function recordTimeline(connection, formId, keyHash) {
  const instances = await rowsWithText(
    connection,
    (text) => `SELECT ${INSTANCE_COLUMNS}, ${text.SNAPSHOT_JSON}
       FROM xx_zrv_wf2_instances i JOIN xx_zrv_wf2_forms f ON f.form_id = i.form_id
      WHERE i.form_id = :formId AND i.record_key_hash = :keyHash
      ORDER BY i.cycle_no`,
    { formId, keyHash },
    INSTANCE_FETCH,
    SNAPSHOT,
  );
  const cycles = [];
  for (const row of instances) {
    const instance = mapInstance(row);
    const { stages, tasks, openRfis } = await findProgress(connection, instance.instanceId);
    const open = openRfis > 0 ? await listRfis(connection, instance.instanceId) : [];
    cycles.push({
      ...instance,
      stages,
      tasks,
      actions: await listActions(connection, instance.instanceId),
      openRfi: open.find((rfi) => rfi.status === 'OPEN') ?? null,
    });
  }
  return cycles;
}

// Oracle accepts at most 1,000 values in one IN list.
const IN_LIST = 1000;

/** The newest cycle of each of these records of a form, and who it waits on now. */
export async function latestCycles(connection, { formCode, keyHashes }) {
  const lists = [];
  for (let from = 0; from < keyHashes.length; from += IN_LIST) {
    const names = keyHashes.slice(from, from + IN_LIST).map((_, i) => `:h${from + i}`);
    lists.push(`i.record_key_hash IN (${names.join(', ')})`);
  }
  const result = await rows(
    connection,
    `SELECT i.instance_id, i.record_key_json, i.cycle_no, i.status, i.row_version, i.submitted_at,
            i.completed_at, s.level_name, s.activated_at, ${userName('t.holder_user_id')} AS holder_name
       FROM xx_zrv_wf2_forms f
       JOIN xx_zrv_wf2_instances i ON i.form_id = f.form_id
       LEFT JOIN xx_zrv_wf2_stages s ON s.instance_id = i.instance_id
            AND s.stage_no = i.current_stage_no
            AND s.iteration_no = (SELECT MAX(s2.iteration_no) FROM xx_zrv_wf2_stages s2
                                   WHERE s2.instance_id = i.instance_id
                                     AND s2.stage_no = i.current_stage_no)
       LEFT JOIN xx_zrv_wf2_tasks t ON t.instance_id = i.instance_id AND t.status = 'OPEN'
      WHERE f.form_code = :formCode AND (${lists.join(' OR ')})
        AND i.cycle_no = (SELECT MAX(x.cycle_no) FROM xx_zrv_wf2_instances x
                           WHERE x.form_id = i.form_id AND x.record_key_hash = i.record_key_hash)
      ORDER BY i.instance_id, t.task_id`,
    { formCode, ...Object.fromEntries(keyHashes.map((hash, i) => [`h${i}`, hash])) },
    { INSTANCE_ID: ID },
  );
  const cycles = new Map();
  for (const row of result) {
    if (!cycles.has(row.INSTANCE_ID)) {
      cycles.set(row.INSTANCE_ID, {
        recordKey: parse(row.RECORD_KEY_JSON, {}),
        instanceId: row.INSTANCE_ID,
        cycleNo: row.CYCLE_NO,
        status: row.STATUS,
        rowVersion: row.ROW_VERSION,
        submittedAt: iso(row.SUBMITTED_AT),
        completedAt: iso(row.COMPLETED_AT),
        levelName: row.LEVEL_NAME ?? null,
        waitingOn: [],
        waitingSince: row.STATUS === 'IN_PROCESS' ? iso(row.ACTIVATED_AT) : null,
      });
    }
    const { waitingOn } = cycles.get(row.INSTANCE_ID);
    if (row.HOLDER_NAME && !waitingOn.includes(row.HOLDER_NAME)) waitingOn.push(row.HOLDER_NAME);
  }
  return [...cycles.values()];
}

/** The open tasks a user holds on requests of one form that are in approval, oldest first. */
export async function listFormTasksFor(connection, { formCode, userId }) {
  const result = await rows(
    connection,
    `SELECT t.task_id, t.row_version, t.instance_id, i.record_key_json, s.level_name,
            t.assigned_at, t.due_at,
            CASE WHEN EXISTS (SELECT 1 FROM xx_zrv_wf2_stages n
                               WHERE n.instance_id = t.instance_id AND n.stage_no > s.stage_no
                                 AND n.status = 'PENDING')
                 THEN 'N' ELSE 'Y' END AS is_last
       FROM xx_zrv_wf2_tasks t
       JOIN xx_zrv_wf2_instances i ON i.instance_id = t.instance_id AND i.status = 'IN_PROCESS'
       JOIN xx_zrv_wf2_forms f ON f.form_id = i.form_id AND f.form_code = :formCode
       JOIN xx_zrv_wf2_stages s ON s.stage_id = t.stage_id
      WHERE t.holder_user_id = :userId AND t.status = 'OPEN'
      ORDER BY t.assigned_at, t.task_id`,
    { formCode, userId },
    { TASK_ID: ID, INSTANCE_ID: ID },
  );
  return result.map((row) => ({
    taskId: row.TASK_ID,
    rowVersion: row.ROW_VERSION,
    instanceId: row.INSTANCE_ID,
    recordKey: parse(row.RECORD_KEY_JSON, {}),
    levelName: row.LEVEL_NAME,
    isLast: row.IS_LAST === 'Y',
    assignedAt: iso(row.ASSIGNED_AT),
    dueAt: iso(row.DUE_AT),
  }));
}

// --- decision writes --------------------------------------------------------------------------------
/** Completes an OPEN task with an outcome (optimistic lock on ROW_VERSION). */
export async function completeTask(connection, taskId, { outcome, actorUserId, rowVersion, at }) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_tasks
        SET status = 'COMPLETED', outcome = :outcome, completed_at = :at, completed_by = :actorUserId,
            row_version = row_version + 1
      WHERE task_id = :taskId AND status = 'OPEN' AND row_version = :rowVersion`,
    { outcome, at: tsIn(at), actorUserId, taskId, rowVersion },
  );
  return result.rowsAffected === 1;
}

/** Closes the remaining open tasks of a level (or a whole request) without a vote. */
export async function closeOpenTasks(connection, { instanceId, stageId = null, at }) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_tasks
        SET status = 'CANCELLED', outcome = 'CLOSED', completed_at = :at, row_version = row_version + 1
      WHERE instance_id = :instanceId AND status = 'OPEN'
        AND (:stageId IS NULL OR stage_id = :stageId)`,
    { at: tsIn(at), instanceId, stageId },
  );
  return result.rowsAffected;
}

export async function updateStage(connection, stageId, { status, activatedAt, completedAt }) {
  await connection.execute(
    `UPDATE xx_zrv_wf2_stages
        SET status = :status, activated_at = NVL(:activatedAt, activated_at),
            completed_at = NVL(:completedAt, completed_at), row_version = row_version + 1
      WHERE stage_id = :stageId`,
    { status, activatedAt: tsIn(activatedAt), completedAt: tsIn(completedAt), stageId },
  );
}

/** Ends the levels that never started (when a request is rejected or returned). */
export async function cancelPendingStages(connection, instanceId, at) {
  await connection.execute(
    `UPDATE xx_zrv_wf2_stages
        SET status = 'CANCELLED', completed_at = :at, row_version = row_version + 1
      WHERE instance_id = :instanceId AND status = 'PENDING'`,
    { at: tsIn(at), instanceId },
  );
}

export async function updateRequest(
  connection,
  instanceId,
  { status, currentStageNo, completedAt },
) {
  await connection.execute(
    `UPDATE xx_zrv_wf2_instances
        SET status = :status, current_stage_no = :currentStageNo,
            completed_at = NVL(:completedAt, completed_at), updated_at = ${UTC_NOW},
            row_version = row_version + 1
      WHERE instance_id = :instanceId`,
    { status, currentStageNo: currentStageNo ?? null, completedAt: tsIn(completedAt), instanceId },
  );
}

/** Withdraws any open request for information (when a request is cancelled). */
export async function cancelOpenRfis(connection, instanceId) {
  await connection.execute(
    `UPDATE xx_zrv_wf2_rfis SET status = 'CANCELLED', row_version = row_version + 1
      WHERE instance_id = :instanceId AND status = 'OPEN'`,
    { instanceId },
  );
}

export async function countOpenRfis(connection, instanceId) {
  const [row] = await rows(
    connection,
    `SELECT COUNT(*) AS n FROM xx_zrv_wf2_rfis WHERE instance_id = :instanceId AND status = 'OPEN'`,
    { instanceId },
  );
  return row.N;
}

/** Is the user part of the request (requester, submitter, task holder or approver, FYI)? */
export async function isParticipant(connection, instanceId, userId) {
  const [row] = await rows(
    connection,
    `SELECT CASE WHEN EXISTS (
              SELECT 1 FROM xx_zrv_wf2_instances i
               WHERE i.instance_id = :instanceId AND (i.requester_user_id = :userId OR i.submitted_by = :userId))
            OR EXISTS (
              SELECT 1 FROM xx_zrv_wf2_tasks t
               WHERE t.instance_id = :instanceId
                 AND (t.holder_user_id = :userId OR t.original_user_id = :userId OR t.on_behalf_of_user_id = :userId))
            OR EXISTS (
              SELECT 1 FROM xx_zrv_wf2_fyis y WHERE y.instance_id = :instanceId AND y.user_id = :userId)
            OR EXISTS (
              SELECT 1 FROM xx_zrv_wf2_rfis r
               WHERE r.instance_id = :instanceId AND (r.asked_to_user_id = :userId OR r.asked_by_user_id = :userId))
            THEN 'Y' ELSE 'N' END AS yes
       FROM dual`,
    { instanceId, userId },
  );
  return row.YES === 'Y';
}

/**
 * Whether the user requested, decided on, was informed of or was asked about any approval cycle
 * of this record (the generic form connection's access rule). The form by its id or its code.
 */
export async function isRecordParticipant(connection, { formId, formCode, keyHash, userId }) {
  const [row] = await rows(
    connection,
    `SELECT CASE WHEN EXISTS (
              SELECT 1 FROM xx_zrv_wf2_instances i
               WHERE i.form_id = ${formId ? ':formId' : '(SELECT f.form_id FROM xx_zrv_wf2_forms f WHERE f.form_code = :formCode)'}
                 AND i.record_key_hash = :keyHash
                 AND (i.requester_user_id = :userId OR i.submitted_by = :userId
                   OR EXISTS (SELECT 1 FROM xx_zrv_wf2_tasks t
                               WHERE t.instance_id = i.instance_id
                                 AND (t.holder_user_id = :userId OR t.original_user_id = :userId
                                      OR t.on_behalf_of_user_id = :userId))
                   OR EXISTS (SELECT 1 FROM xx_zrv_wf2_fyis y
                               WHERE y.instance_id = i.instance_id AND y.user_id = :userId)
                   OR EXISTS (SELECT 1 FROM xx_zrv_wf2_rfis r
                               WHERE r.instance_id = i.instance_id
                                 AND (r.asked_to_user_id = :userId OR r.asked_by_user_id = :userId))))
            THEN 'Y' ELSE 'N' END AS yes
       FROM dual`,
    { ...(formId ? { formId } : { formCode }), keyHash, userId },
  );
  return row.YES === 'Y';
}

// --- requests for information (E4) -----------------------------------------------------------------
const RFI_COLUMNS = `r.rfi_id, r.instance_id, r.task_id, r.asked_by_user_id, r.asked_to_user_id, r.question_text,
       r.answer_text, r.status, r.asked_at, r.answered_at, r.answered_by, r.row_version,
       ${userName('r.asked_by_user_id')} AS asked_by_name, ${userName('r.asked_to_user_id')} AS asked_to_name`;
const RFI_FETCH = {
  RFI_ID: ID,
  INSTANCE_ID: ID,
  TASK_ID: ID,
  ASKED_BY_USER_ID: ID,
  ASKED_TO_USER_ID: ID,
  ANSWERED_BY: ID,
};
const mapRfi = (r) => ({
  rfiId: r.RFI_ID,
  instanceId: r.INSTANCE_ID,
  taskId: r.TASK_ID,
  askedByUserId: r.ASKED_BY_USER_ID,
  askedByName: r.ASKED_BY_NAME ?? null,
  askedToUserId: r.ASKED_TO_USER_ID,
  askedToName: r.ASKED_TO_NAME ?? null,
  question: r.QUESTION_TEXT,
  answer: r.ANSWER_TEXT ?? null,
  status: r.STATUS,
  askedAt: iso(r.ASKED_AT),
  answeredAt: iso(r.ANSWERED_AT),
  answeredBy: r.ANSWERED_BY ?? null,
  rowVersion: r.ROW_VERSION,
});

export async function insertRfi(connection, r) {
  const result = await connection.execute(
    `INSERT INTO xx_zrv_wf2_rfis
       (instance_id, task_id, asked_by_user_id, asked_to_user_id, question_text, status, asked_at)
     VALUES (:instanceId, :taskId, :askedBy, :askedTo, :question, 'OPEN', :at)
     RETURNING rfi_id INTO :id`,
    {
      instanceId: r.instanceId,
      taskId: r.taskId,
      askedBy: r.askedByUserId,
      askedTo: r.askedToUserId,
      question: r.question,
      at: tsIn(r.at),
      id: idOut(),
    },
  );
  return result.outBinds.id[0];
}

export async function findRfi(connection, rfiId) {
  const [row] = await rows(
    connection,
    `SELECT ${RFI_COLUMNS} FROM xx_zrv_wf2_rfis r WHERE r.rfi_id = :rfiId`,
    { rfiId },
    RFI_FETCH,
  );
  return row ? mapRfi(row) : null;
}

export async function listRfis(connection, instanceId) {
  const result = await rows(
    connection,
    `SELECT ${RFI_COLUMNS} FROM xx_zrv_wf2_rfis r WHERE r.instance_id = :instanceId ORDER BY r.asked_at, r.rfi_id`,
    { instanceId },
    RFI_FETCH,
  );
  return result.map(mapRfi);
}

/** Answers an OPEN request for information exactly once (status and ROW_VERSION checked). */
export async function answerRfi(connection, rfiId, { answer, actorUserId, rowVersion, at }) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_rfis
        SET answer_text = :answer, status = 'ANSWERED', answered_at = :at, answered_by = :actorUserId,
            row_version = row_version + 1
      WHERE rfi_id = :rfiId AND status = 'OPEN' AND row_version = :rowVersion`,
    { answer, at: tsIn(at), actorUserId, rfiId, rowVersion },
  );
  return result.rowsAffected === 1;
}

export async function cancelRfi(connection, rfiId, { rowVersion }) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_rfis SET status = 'CANCELLED', row_version = row_version + 1
      WHERE rfi_id = :rfiId AND status = 'OPEN' AND row_version = :rowVersion`,
    { rfiId, rowVersion },
  );
  return result.rowsAffected === 1;
}

/** Marks one FYI item of this user as read (idempotent). */
export async function markFyiRead(connection, fyiId, { userId, at }) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_fyis SET read_at = NVL(read_at, :at)
      WHERE fyi_id = :fyiId AND user_id = :userId`,
    { at: tsIn(at), fyiId, userId },
  );
  return result.rowsAffected === 1;
}

/** This user's unread FYI items of one request. */
export async function unreadFyisOf(connection, instanceId, userId) {
  const result = await rows(
    connection,
    `SELECT fyi_id FROM xx_zrv_wf2_fyis
      WHERE instance_id = :instanceId AND user_id = :userId AND read_at IS NULL`,
    { instanceId, userId },
    { FYI_ID: ID },
  );
  return result.map((r) => r.FYI_ID);
}

// --- worklist ---------------------------------------------------------------------------------------
const page = async (connection, { countSql, listSql, binds, limit, offset, fetchInfo, map }) => {
  const [{ TOTAL: total }] = await rows(connection, countSql, binds);
  const items = await rows(
    connection,
    `${listSql} OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
    { ...binds, offset, limit },
    fetchInfo,
  );
  return { total, items: items.map(map) };
};

const REQUEST_SUMMARY = `${INSTANCE_COLUMNS},
       (SELECT s.level_name FROM xx_zrv_wf2_stages s
         WHERE s.instance_id = i.instance_id AND s.stage_no = i.current_stage_no
           AND s.iteration_no = (SELECT MAX(s2.iteration_no) FROM xx_zrv_wf2_stages s2
                                  WHERE s2.instance_id = i.instance_id AND s2.stage_no = i.current_stage_no)) AS current_level`;
const mapSummary = (row) => ({
  ...mapInstance(row, { snapshot: false }),
  currentLevel: row.CURRENT_LEVEL ?? null,
});

/** Tasks the user holds now (My Approvals), oldest first. */
export async function listOpenTasksFor(connection, userId, { limit, offset }) {
  return page(connection, {
    countSql: `SELECT COUNT(*) AS total FROM xx_zrv_wf2_tasks t
                WHERE t.holder_user_id = :userId AND t.status = 'OPEN'`,
    listSql: `SELECT ${REQUEST_SUMMARY}, t.task_id, t.assigned_at AS task_assigned_at,
                     t.due_at AS task_due_at, t.on_behalf_of_user_id,
                     ${userName('t.on_behalf_of_user_id')} AS on_behalf_of_name
                FROM xx_zrv_wf2_tasks t
                JOIN xx_zrv_wf2_instances i ON i.instance_id = t.instance_id
                JOIN xx_zrv_wf2_forms f ON f.form_id = i.form_id
               WHERE t.holder_user_id = :userId AND t.status = 'OPEN'
               ORDER BY t.assigned_at, t.task_id`,
    binds: { userId },
    limit,
    offset,
    fetchInfo: { ...INSTANCE_FETCH, TASK_ID: ID, ON_BEHALF_OF_USER_ID: ID },
    map: (row) => ({
      ...mapSummary(row),
      taskId: row.TASK_ID,
      assignedAt: iso(row.TASK_ASSIGNED_AT),
      dueAt: iso(row.TASK_DUE_AT),
      onBehalfOfName: row.ON_BEHALF_OF_NAME ?? null,
    }),
  });
}

/** Requests the user submitted or requested (My Requests), newest first. */
export async function listRequestsBy(connection, userId, { limit, offset }) {
  const where = 'WHERE (i.requester_user_id = :userId OR i.submitted_by = :userId)';
  return page(connection, {
    countSql: `SELECT COUNT(*) AS total FROM xx_zrv_wf2_instances i ${where}`,
    listSql: `SELECT ${REQUEST_SUMMARY} FROM xx_zrv_wf2_instances i
                JOIN xx_zrv_wf2_forms f ON f.form_id = i.form_id ${where}
               ORDER BY i.submitted_at DESC, i.instance_id DESC`,
    binds: { userId },
    limit,
    offset,
    fetchInfo: INSTANCE_FETCH,
    map: mapSummary,
  });
}

/** Requests the user was informed about (FYI), newest first. */
export async function listFyiFor(connection, userId, { limit, offset }) {
  return page(connection, {
    countSql: `SELECT COUNT(*) AS total FROM xx_zrv_wf2_fyis y WHERE y.user_id = :userId`,
    listSql: `SELECT ${REQUEST_SUMMARY}, y.fyi_id, y.created_at AS fyi_at, y.read_at,
                     (SELECT s.level_name FROM xx_zrv_wf2_stages s WHERE s.stage_id = y.stage_id) AS fyi_level
                FROM xx_zrv_wf2_fyis y
                JOIN xx_zrv_wf2_instances i ON i.instance_id = y.instance_id
                JOIN xx_zrv_wf2_forms f ON f.form_id = i.form_id
               WHERE y.user_id = :userId
               ORDER BY y.created_at DESC, y.fyi_id DESC`,
    binds: { userId },
    limit,
    offset,
    fetchInfo: { ...INSTANCE_FETCH, FYI_ID: ID },
    map: (row) => ({
      ...mapSummary(row),
      fyiId: row.FYI_ID,
      informedAt: iso(row.FYI_AT),
      readAt: iso(row.READ_AT),
      fyiLevel: row.FYI_LEVEL ?? null,
    }),
  });
}

/** Open requests for information asked TO the user ("Information requested from me"). */
export async function listRfisAskedTo(connection, userId, { limit, offset }) {
  return rfiList(connection, 'r.asked_to_user_id = :userId', userId, { limit, offset });
}

/** Open requests for information the user asked ("Waiting for information"). */
export async function listRfisAskedBy(connection, userId, { limit, offset }) {
  return rfiList(connection, 'r.asked_by_user_id = :userId', userId, { limit, offset });
}

function rfiList(connection, who, userId, { limit, offset }) {
  const where = `WHERE ${who} AND r.status = 'OPEN'`;
  return page(connection, {
    countSql: `SELECT COUNT(*) AS total FROM xx_zrv_wf2_rfis r ${where}`,
    listSql: `SELECT ${REQUEST_SUMMARY}, r.rfi_id, r.asked_at AS rfi_asked_at, r.question_text,
                     ${userName('r.asked_by_user_id')} AS rfi_asked_by_name,
                     ${userName('r.asked_to_user_id')} AS rfi_asked_to_name
                FROM xx_zrv_wf2_rfis r
                JOIN xx_zrv_wf2_instances i ON i.instance_id = r.instance_id
                JOIN xx_zrv_wf2_forms f ON f.form_id = i.form_id
               ${where}
               ORDER BY r.asked_at, r.rfi_id`,
    binds: { userId },
    limit,
    offset,
    fetchInfo: { ...INSTANCE_FETCH, RFI_ID: ID },
    map: (row) => ({
      ...mapSummary(row),
      rfiId: row.RFI_ID,
      askedAt: iso(row.RFI_ASKED_AT),
      question: row.QUESTION_TEXT,
      askedByName: row.RFI_ASKED_BY_NAME ?? null,
      askedToName: row.RFI_ASKED_TO_NAME ?? null,
    }),
  });
}

/** Tasks the user completed (History), newest first. */
export async function listDecidedBy(connection, userId, { limit, offset }) {
  const where = `WHERE t.completed_by = :userId AND t.status = 'COMPLETED'`;
  return page(connection, {
    countSql: `SELECT COUNT(*) AS total FROM xx_zrv_wf2_tasks t ${where}`,
    listSql: `SELECT ${REQUEST_SUMMARY}, t.task_id, t.outcome, t.completed_at AS decided_at
                FROM xx_zrv_wf2_tasks t
                JOIN xx_zrv_wf2_instances i ON i.instance_id = t.instance_id
                JOIN xx_zrv_wf2_forms f ON f.form_id = i.form_id
               ${where}
               ORDER BY t.completed_at DESC, t.task_id DESC`,
    binds: { userId },
    limit,
    offset,
    fetchInfo: { ...INSTANCE_FETCH, TASK_ID: ID },
    map: (row) => ({
      ...mapSummary(row),
      taskId: row.TASK_ID,
      outcome: row.OUTCOME,
      decidedAt: iso(row.DECIDED_AT),
    }),
  });
}

export async function listExceptions(connection, { limit, offset, status }) {
  const where = status ? 'WHERE e.status = :status' : '';
  const binds = status ? { status } : {};
  const [{ TOTAL: total }] = await rows(
    connection,
    `SELECT COUNT(*) AS total FROM xx_zrv_wf2_exceptions e ${where}`,
    binds,
  );
  const items = await rows(
    connection,
    `SELECT e.exception_id, e.form_id, f.form_code, f.form_name, e.instance_id, e.event_code,
            e.record_key_json, e.error_code, e.message, e.detail_json, e.status, e.created_at,
            e.created_by, ${userName('e.created_by')} AS created_by_name, e.row_version,
            e.resolved_at, e.resolution_note, ${userName('e.resolved_by')} AS resolved_by_name
       FROM xx_zrv_wf2_exceptions e
       JOIN xx_zrv_wf2_forms f ON f.form_id = e.form_id
       ${where}
      ORDER BY e.created_at DESC, e.exception_id DESC
      OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
    { ...binds, offset, limit },
    { EXCEPTION_ID: ID, FORM_ID: ID, INSTANCE_ID: ID, CREATED_BY: ID },
  );
  return {
    total,
    items: items.map((e) => ({
      exceptionId: e.EXCEPTION_ID,
      formId: e.FORM_ID,
      formCode: e.FORM_CODE,
      formName: e.FORM_NAME,
      instanceId: e.INSTANCE_ID ?? null,
      eventCode: e.EVENT_CODE ?? null,
      recordKey: parse(e.RECORD_KEY_JSON),
      errorCode: e.ERROR_CODE,
      message: e.MESSAGE,
      detail: parse(e.DETAIL_JSON),
      status: e.STATUS,
      createdAt: iso(e.CREATED_AT),
      createdBy: e.CREATED_BY ?? null,
      createdByName: e.CREATED_BY_NAME ?? null,
      resolvedAt: iso(e.RESOLVED_AT),
      resolvedByName: e.RESOLVED_BY_NAME ?? null,
      resolutionNote: e.RESOLUTION_NOTE ?? null,
      rowVersion: e.ROW_VERSION,
    })),
  };
}

// --- outbox (E5) -------------------------------------------------------------------------------------
const OUTBOX_FETCH = {
  OUTBOX_ID: ID,
  INSTANCE_ID: ID,
  TEMPLATE_VERSION_ID: ID,
  BODY_TEXT: CLOB,
  BODY_HTML: CLOB,
};
const mapOutbox = (o) => ({
  outboxId: o.OUTBOX_ID,
  instanceId: o.INSTANCE_ID,
  eventCode: o.EVENT_CODE,
  templateVersionId: o.TEMPLATE_VERSION_ID ?? null,
  dedupeKey: o.DEDUPE_KEY,
  to: parse(o.TO_JSON, []),
  subject: o.SUBJECT,
  status: o.STATUS,
  attempts: o.ATTEMPTS,
  lastError: o.LAST_ERROR ?? null,
  createdAt: iso(o.CREATED_AT),
  lastAttemptAt: iso(o.LAST_ATTEMPT_AT),
  sentAt: iso(o.SENT_AT),
  rowVersion: o.ROW_VERSION,
  ...(o.BODY_TEXT !== undefined ? { text: o.BODY_TEXT, html: o.BODY_HTML } : {}),
  formName: o.FORM_NAME ?? null,
  reference: o.RECORD_REFERENCE ?? null,
});

/** Queues one email; a repeated dedupe key raises ORA-00001 (the caller skips it). */
export async function insertOutbox(connection, m) {
  const result = await connection.execute(
    `INSERT INTO xx_zrv_wf2_outbox
       (instance_id, event_code, template_version_id, dedupe_key, to_json, subject, body_text,
        body_html, status, attempts, created_at)
     VALUES (:instanceId, :eventCode, :templateVersionId, :dedupeKey, :toJson, :subject, :text,
             :html, 'PENDING', 0, :at)
     RETURNING outbox_id INTO :id`,
    {
      instanceId: m.instanceId,
      eventCode: m.eventCode,
      templateVersionId: m.templateVersionId ?? null,
      dedupeKey: m.dedupeKey.slice(0, 200),
      toJson: JSON.stringify(m.to),
      subject: m.subject.slice(0, 1000),
      text: CLOB_IN(m.text),
      html: CLOB_IN(m.html),
      at: tsIn(m.at),
      id: idOut(),
    },
  );
  return result.outBinds.id[0];
}

export async function findOutbox(connection, outboxId) {
  const [row] = await rows(
    connection,
    `SELECT o.outbox_id, o.instance_id, o.event_code, o.template_version_id, o.dedupe_key, o.to_json,
            o.subject, o.body_text, o.body_html, o.status, o.attempts, o.last_error, o.created_at,
            o.last_attempt_at, o.sent_at, o.row_version
       FROM xx_zrv_wf2_outbox o WHERE o.outbox_id = :outboxId`,
    { outboxId },
    OUTBOX_FETCH,
  );
  return row ? mapOutbox(row) : null;
}

/**
 * Claims a PENDING or FAILED email for one sending attempt: it becomes SENDING, so no other
 * sender (the step's background send, the sweep, an administrator's retry) can claim it until
 * markOutbox ends the attempt. Optimistic: only one sender wins.
 * @returns {Promise<boolean>}
 */
export async function claimOutbox(connection, outboxId, { rowVersion, at }) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_outbox
        SET status = 'SENDING', attempts = attempts + 1, last_attempt_at = :at,
            row_version = row_version + 1
      WHERE outbox_id = :outboxId AND status IN ('PENDING', 'FAILED') AND row_version = :rowVersion`,
    { at: tsIn(at), outboxId, rowVersion },
  );
  return result.rowsAffected === 1;
}

/**
 * Ends a sending attempt: SENDING becomes SENT or FAILED. False when the row is no longer SENDING
 * (re-queued by the sweep after the attempt was considered cut off).
 * @returns {Promise<boolean>}
 */
export async function markOutbox(connection, outboxId, { status, error = null, at }) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_outbox
        SET status = :status, last_error = :error,
            sent_at = CASE WHEN :status = 'SENT' THEN :at ELSE sent_at END,
            row_version = row_version + 1
      WHERE outbox_id = :outboxId AND status = 'SENDING'`,
    { status, error: error ? String(error).slice(0, 1000) : null, at: tsIn(at), outboxId },
  );
  return result.rowsAffected === 1;
}

/**
 * Crash recovery: puts e-mails whose sending attempt started before `olderThan` and never ended
 * (the process stopped mid-send) back to PENDING. Returns how many were re-queued.
 */
export async function requeueStaleOutbox(connection, { olderThan }) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_outbox
        SET status = 'PENDING', row_version = row_version + 1
      WHERE status = 'SENDING' AND last_attempt_at < :olderThan`,
    { olderThan: tsIn(olderThan) },
  );
  return result.rowsAffected ?? 0;
}

export async function cancelOutbox(connection, outboxId, { rowVersion }) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_outbox SET status = 'CANCELLED', row_version = row_version + 1
      WHERE outbox_id = :outboxId AND status IN ('PENDING', 'FAILED') AND row_version = :rowVersion`,
    { outboxId, rowVersion },
  );
  return result.rowsAffected === 1;
}

/**
 * FAILED e-mails due for an automatic retry: fewer than `maxAttempts` attempts, a failure another
 * attempt can fix (not one of `permanent`), and the backoff after the last attempt has passed
 * (`retryAfterMinutes[attempts - 1]`, the last value after that). Oldest first.
 */
export async function retryableOutboxIds(
  connection,
  { at, limit, maxAttempts, retryAfterMinutes, permanent },
) {
  const waits = retryAfterMinutes
    .map((minutes, index) => `WHEN ${index + 1} THEN ${Number(minutes)}`)
    .join(' ');
  const last = Number(retryAfterMinutes.at(-1));
  const permanentBinds = Object.fromEntries(permanent.map((code, index) => [`p${index}`, code]));
  const notPermanent = permanent.length
    ? `AND (last_error IS NULL OR last_error NOT IN (${permanent.map((_, i) => `:p${i}`).join(', ')}))`
    : '';
  const result = await rows(
    connection,
    `SELECT outbox_id FROM xx_zrv_wf2_outbox
      WHERE status = 'FAILED' AND attempts < :maxAttempts ${notPermanent}
        AND last_attempt_at <= :at - NUMTODSINTERVAL(CASE attempts ${waits} ELSE ${last} END, 'MINUTE')
      ORDER BY last_attempt_at, outbox_id FETCH FIRST :limit ROWS ONLY`,
    { at: tsIn(at), limit, maxAttempts, ...permanentBinds },
    { OUTBOX_ID: ID },
  );
  return result.map((r) => r.OUTBOX_ID);
}

/** Emails still waiting to be sent (oldest first). */
export async function pendingOutboxIds(connection, { limit }) {
  const result = await rows(
    connection,
    `SELECT outbox_id FROM xx_zrv_wf2_outbox WHERE status = 'PENDING'
      ORDER BY created_at, outbox_id FETCH FIRST :limit ROWS ONLY`,
    { limit },
    { OUTBOX_ID: ID },
  );
  return result.map((r) => r.OUTBOX_ID);
}

export async function listOutbox(connection, { limit, offset, status }) {
  const where = status ? 'WHERE o.status = :status' : '';
  const binds = status ? { status } : {};
  const [{ TOTAL: total }] = await rows(
    connection,
    `SELECT COUNT(*) AS total FROM xx_zrv_wf2_outbox o ${where}`,
    binds,
  );
  const items = await rows(
    connection,
    `SELECT o.outbox_id, o.instance_id, o.event_code, o.template_version_id, o.dedupe_key, o.to_json,
            o.subject, o.status, o.attempts, o.last_error, o.created_at, o.last_attempt_at, o.sent_at,
            o.row_version, f.form_name, i.record_reference
       FROM xx_zrv_wf2_outbox o
       JOIN xx_zrv_wf2_instances i ON i.instance_id = o.instance_id
       JOIN xx_zrv_wf2_forms f ON f.form_id = i.form_id
       ${where}
      ORDER BY o.created_at DESC, o.outbox_id DESC
      OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
    { ...binds, offset, limit },
    { OUTBOX_ID: ID, INSTANCE_ID: ID, TEMPLATE_VERSION_ID: ID },
  );
  return { total, items: items.map(mapOutbox) };
}

/** Outbox counts by status (for the recovery page). */
export async function outboxCounts(connection) {
  const result = await rows(
    connection,
    'SELECT status, COUNT(*) AS n FROM xx_zrv_wf2_outbox GROUP BY status',
  );
  return Object.fromEntries(result.map((r) => [r.STATUS, r.N]));
}

// --- in-app notifications ---------------------------------------------------------------------------
export async function insertNotification(connection, n) {
  const result = await connection.execute(
    `INSERT INTO xx_zrv_wf2_notifications
       (recipient_user_id, instance_id, stage_id, task_id, event_code, dedupe_key, created_at)
     VALUES (:recipientUserId, :instanceId, :stageId, :taskId, :eventCode, :dedupeKey, :createdAt)
     RETURNING notification_id INTO :id`,
    {
      recipientUserId: n.recipientUserId,
      instanceId: n.instanceId,
      stageId: n.stageId ?? null,
      taskId: n.taskId ?? null,
      eventCode: n.eventCode,
      dedupeKey: n.dedupeKey.slice(0, 200),
      createdAt: tsIn(n.createdAt),
      id: idOut(),
    },
  );
  return result.outBinds.id[0];
}

const mapNotification = (n) => ({
  notificationId: n.NOTIFICATION_ID,
  instanceId: n.INSTANCE_ID,
  stageId: n.STAGE_ID ?? null,
  taskId: n.TASK_ID ?? null,
  eventCode: n.EVENT_CODE,
  createdAt: iso(n.CREATED_AT),
  readAt: iso(n.READ_AT),
  formName: n.FORM_NAME,
  reference: n.RECORD_REFERENCE ?? null,
  levelName: n.LEVEL_NAME ?? null,
  cycleNo: n.CYCLE_NO,
});

export async function listNotificationsFor(
  connection,
  userId,
  { limit, offset, readStatus = 'ALL', category },
) {
  const where = ['n.recipient_user_id = :userId'];
  const binds = { userId };
  if (readStatus === 'UNREAD') where.push('n.read_at IS NULL');
  if (readStatus === 'READ') where.push('n.read_at IS NOT NULL');
  if (category === 'APPROVALS') where.push("n.event_code = 'TASK_ASSIGNED'");
  if (category === 'OUTCOMES') where.push("n.event_code IN ('APPROVED', 'REJECTED', 'RETURNED')");
  if (category === 'SYSTEM') where.push("n.event_code = 'CANCELLED'");
  const clause = `WHERE ${where.join(' AND ')}`;

  const [{ TOTAL: total }] = await rows(
    connection,
    `SELECT COUNT(*) AS total FROM xx_zrv_wf2_notifications n ${clause}`,
    binds,
  );
  const items = await rows(
    connection,
    `SELECT n.notification_id, n.instance_id, n.stage_id, n.task_id, n.event_code,
            n.created_at, n.read_at, f.form_name, i.record_reference, i.cycle_no, s.level_name
       FROM xx_zrv_wf2_notifications n
       JOIN xx_zrv_wf2_instances i ON i.instance_id = n.instance_id
       JOIN xx_zrv_wf2_forms f ON f.form_id = i.form_id
       LEFT JOIN xx_zrv_wf2_stages s ON s.stage_id = n.stage_id
      ${clause}
      ORDER BY n.created_at DESC, n.notification_id DESC
      OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
    { ...binds, offset, limit },
    {
      NOTIFICATION_ID: ID,
      INSTANCE_ID: ID,
      STAGE_ID: ID,
      TASK_ID: ID,
    },
  );
  return { total, items: items.map(mapNotification) };
}

export async function unreadNotificationsCount(connection, userId) {
  const [{ TOTAL: total }] = await rows(
    connection,
    `SELECT COUNT(*) AS total FROM xx_zrv_wf2_notifications
      WHERE recipient_user_id = :userId AND read_at IS NULL`,
    { userId },
  );
  return total;
}

export async function markNotificationRead(connection, notificationId, { userId, readAt }) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_notifications
        SET read_at = NVL(read_at, :readAt)
      WHERE notification_id = :notificationId AND recipient_user_id = :userId`,
    { readAt: tsIn(readAt), notificationId, userId },
  );
  return result.rowsAffected === 1;
}

export async function markAllNotificationsRead(connection, userId, readAt) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_notifications
        SET read_at = :readAt
      WHERE recipient_user_id = :userId AND read_at IS NULL`,
    { readAt: tsIn(readAt), userId },
  );
  return result.rowsAffected;
}

// --- timing: reminders and escalation (E5) -------------------------------------------------------------
/** Open tasks whose reminder or escalation moment has passed. */
/**
 * One page of due tasks after `afterTaskId` (keyset paging by task id). Tasks that stay due (a
 * request for information is open, or handling fails) must not hide the ones after them, so the
 * sweep walks every page instead of re-reading the first one.
 */
export async function dueTasks(connection, { at, limit, afterTaskId = null }) {
  const result = await rows(
    connection,
    `SELECT t.task_id, t.instance_id FROM xx_zrv_wf2_tasks t
      WHERE t.status = 'OPEN'
        AND (:afterTaskId IS NULL OR t.task_id > TO_NUMBER(:afterTaskId))
        AND ((t.next_reminder_at IS NOT NULL AND t.next_reminder_at <= :at)
          OR (t.escalate_at IS NOT NULL AND t.escalated_at IS NULL AND t.escalate_at <= :at))
      ORDER BY t.task_id FETCH FIRST :limit ROWS ONLY`,
    { at: tsIn(at), limit, afterTaskId: afterTaskId ?? null },
    { TASK_ID: ID, INSTANCE_ID: ID },
  );
  return result.map((r) => ({ taskId: r.TASK_ID, instanceId: r.INSTANCE_ID }));
}

export async function updateTaskTiming(
  connection,
  taskId,
  { nextReminderAt, escalatedAt, rowVersion },
) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_tasks
        SET next_reminder_at = :nextReminderAt, escalated_at = NVL(:escalatedAt, escalated_at),
            row_version = row_version + 1
      WHERE task_id = :taskId AND status = 'OPEN' AND row_version = :rowVersion`,
    { nextReminderAt: tsIn(nextReminderAt), escalatedAt: tsIn(escalatedAt), taskId, rowVersion },
  );
  return result.rowsAffected === 1;
}

// --- exception recovery (E5) ---------------------------------------------------------------------------
export async function closeException(
  connection,
  exceptionId,
  { status, note, actorUserId, rowVersion },
) {
  const result = await connection.execute(
    `UPDATE xx_zrv_wf2_exceptions
        SET status = :status, resolution_note = :note, resolved_at = ${UTC_NOW},
            resolved_by = :actorUserId, row_version = row_version + 1
      WHERE exception_id = :exceptionId AND status = 'OPEN' AND row_version = :rowVersion`,
    { status, note: note ?? null, actorUserId, exceptionId, rowVersion },
  );
  return result.rowsAffected === 1;
}

// --- monitoring (E6) -----------------------------------------------------------------------------------
const MONITOR_COLUMNS = `${REQUEST_SUMMARY},
       (SELECT LISTAGG(e.full_name, ', ') WITHIN GROUP (ORDER BY e.full_name)
          FROM xx_zrv_wf2_tasks t
          JOIN xx_zrv_users u ON u.user_id = t.holder_user_id
          JOIN xx_digi_emp_master e ON e.employee_number = u.employee_number
         WHERE t.instance_id = i.instance_id AND t.status = 'OPEN') AS waiting_for,
       (SELECT MIN(t.due_at) FROM xx_zrv_wf2_tasks t
         WHERE t.instance_id = i.instance_id AND t.status = 'OPEN') AS next_due_at,
       CASE WHEN EXISTS (SELECT 1 FROM xx_zrv_wf2_tasks t
                          WHERE t.instance_id = i.instance_id AND t.status = 'OPEN'
                            AND t.due_at < SYSTIMESTAMP) THEN 'Y' ELSE 'N' END AS overdue,
       CASE WHEN EXISTS (SELECT 1 FROM xx_zrv_wf2_rfis r
                          WHERE r.instance_id = i.instance_id AND r.status = 'OPEN') THEN 'Y' ELSE 'N' END AS waiting_info`;

function monitorFilters(filters) {
  const where = [];
  const binds = {};
  if (filters.status) {
    where.push('i.status = :status');
    binds.status = filters.status;
  }
  if (filters.formId) {
    where.push('i.form_id = :formId');
    binds.formId = filters.formId;
  }
  if (filters.overdue) {
    where.push(`EXISTS (SELECT 1 FROM xx_zrv_wf2_tasks t WHERE t.instance_id = i.instance_id
                          AND t.status = 'OPEN' AND t.due_at < SYSTIMESTAMP)`);
  }
  if (filters.search) {
    where.push(`(UPPER(i.record_reference) LIKE :search ESCAPE '\\'
                 OR UPPER(${userName('i.requester_user_id')}) LIKE :search ESCAPE '\\'
                 OR i.requester_number = :exact)`);
    binds.search = filters.search;
    binds.exact = filters.exact;
  }
  if (filters.from) {
    where.push('i.submitted_at >= :fromAt');
    binds.fromAt = tsIn(filters.from);
  }
  if (filters.to) {
    where.push('i.submitted_at < :toAt');
    binds.toAt = tsIn(filters.to);
  }
  return { clause: where.length ? `WHERE ${where.join(' AND ')}` : '', binds };
}

/**
 * Every request (all forms) for monitoring, newest first, with who it waits for. The page is
 * chosen over the instances alone (filter, sort, OFFSET) and only its rows are read with the
 * per-request subqueries of MONITOR_COLUMNS (current level, waiting for, due, overdue, RFI), so
 * they run for one page rather than for every request of every form. INSTANCE_ID is the key and
 * the last sort key, so the outer ORDER BY keeps the page order.
 */
export async function listMonitored(connection, { limit, offset, filters }) {
  const { clause, binds } = monitorFilters(filters);
  const [{ TOTAL: total }] = await rows(
    connection,
    `SELECT COUNT(*) AS total FROM xx_zrv_wf2_instances i ${clause}`,
    binds,
  );
  const items = await rows(
    connection,
    `SELECT ${MONITOR_COLUMNS}
       FROM (SELECT i.instance_id AS page_id
               FROM xx_zrv_wf2_instances i JOIN xx_zrv_wf2_forms f ON f.form_id = i.form_id
              ${clause}
              ORDER BY i.submitted_at DESC, i.instance_id DESC
              OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY) p
       JOIN xx_zrv_wf2_instances i ON i.instance_id = p.page_id
       JOIN xx_zrv_wf2_forms f ON f.form_id = i.form_id
      ORDER BY i.submitted_at DESC, i.instance_id DESC`,
    { ...binds, offset, limit },
    INSTANCE_FETCH,
  );
  return {
    total,
    items: items.map((row) => ({
      ...mapSummary(row),
      waitingFor: row.WAITING_FOR ?? null,
      nextDueAt: iso(row.NEXT_DUE_AT),
      overdue: row.OVERDUE === 'Y',
      waitingForInformation: row.WAITING_INFO === 'Y',
    })),
  };
}

/** Headline numbers for the monitoring page. */
export async function monitorSummary(connection) {
  const byStatus = await rows(
    connection,
    'SELECT status, COUNT(*) AS n FROM xx_zrv_wf2_instances GROUP BY status',
  );
  const [counts] = await rows(
    connection,
    `SELECT
       (SELECT COUNT(*) FROM xx_zrv_wf2_tasks WHERE status = 'OPEN') AS open_tasks,
       (SELECT COUNT(*) FROM xx_zrv_wf2_tasks WHERE status = 'OPEN' AND due_at < SYSTIMESTAMP) AS overdue_tasks,
       (SELECT COUNT(*) FROM xx_zrv_wf2_rfis WHERE status = 'OPEN') AS open_questions,
       (SELECT COUNT(*) FROM xx_zrv_wf2_outbox WHERE status = 'FAILED') AS failed_emails,
       (SELECT COUNT(*) FROM xx_zrv_wf2_exceptions WHERE status = 'OPEN') AS open_problems
     FROM dual`,
  );
  const forms = await rows(
    connection,
    `SELECT f.form_id, f.form_name,
            SUM(CASE WHEN i.status IN ('IN_PROCESS', 'RETURNED') THEN 1 ELSE 0 END) AS running,
            COUNT(*) AS total
       FROM xx_zrv_wf2_instances i JOIN xx_zrv_wf2_forms f ON f.form_id = i.form_id
      GROUP BY f.form_id, f.form_name
      ORDER BY UPPER(f.form_name)`,
    {},
    { FORM_ID: ID },
  );
  return {
    byStatus: Object.fromEntries(byStatus.map((r) => [r.STATUS, r.N])),
    openTasks: counts.OPEN_TASKS,
    overdueTasks: counts.OVERDUE_TASKS,
    openQuestions: counts.OPEN_QUESTIONS,
    failedEmails: counts.FAILED_EMAILS,
    openProblems: counts.OPEN_PROBLEMS,
    forms: forms.map((r) => ({
      formId: r.FORM_ID,
      formName: r.FORM_NAME,
      running: r.RUNNING,
      total: r.TOTAL,
    })),
  };
}
