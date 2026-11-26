import oracledb from 'oracledb';
import { idOut, iso, rows, userName, UTC_NOW } from '../forms/forms.repository.js';

/*
 * Runtime tables (docs/db/migrations/2026-11-26-wf2-runtime-schema/): instances (cycles), stages,
 * tasks, actions (append-only history), FYI and exceptions. Values are always bound; timestamps
 * are written in UTC. Repositories never commit or roll back — submission runs inside the form's
 * own transaction.
 */
const ID = { type: oracledb.STRING };
const CLOB = { type: oracledb.STRING };
const CLOB_IN = (val) => ({ val, type: oracledb.DB_TYPE_CLOB });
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
     VALUES (:instanceId, :stageNo, 1, :levelId, :levelName, :approvalMode, :quorum, :status, :activatedAt,
             :completedAt)
     RETURNING stage_id INTO :id`,
    {
      instanceId: s.instanceId,
      stageNo: s.stageNo,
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
  PREVIOUS_INSTANCE_ID: ID,
  WORKFLOW_VERSION_ID: ID,
  MAPPING_ID: ID,
  REQUESTER_USER_ID: ID,
  SUBMITTED_BY: ID,
  SNAPSHOT_JSON: CLOB,
};

/** Every cycle of a record with its stages, tasks and history (oldest cycle first). */
export async function recordTimeline(connection, formId, keyHash) {
  const instances = await rows(
    connection,
    `SELECT i.instance_id, i.cycle_no, i.event_code, i.status, i.previous_instance_id,
            i.workflow_version_id, i.mapping_id, i.route_id, i.current_stage_no, i.record_reference,
            i.requester_user_id, i.requester_number, i.submitted_at, i.submitted_by, i.completed_at,
            i.snapshot_json, ${userName('i.submitted_by')} AS submitted_by_name
       FROM xx_zrv_wf2_instances i
      WHERE i.form_id = :formId AND i.record_key_hash = :keyHash
      ORDER BY i.cycle_no`,
    { formId, keyHash },
    INSTANCE_FETCH,
  );
  const cycles = [];
  for (const i of instances) {
    const binds = { instanceId: i.INSTANCE_ID };
    const stages = await rows(
      connection,
      `SELECT stage_id, stage_no, iteration_no, level_id, level_name, approval_mode, quorum, status,
              activated_at, completed_at
         FROM xx_zrv_wf2_stages WHERE instance_id = :instanceId ORDER BY stage_no, iteration_no`,
      binds,
      { STAGE_ID: ID },
    );
    const tasks = await rows(
      connection,
      `SELECT t.task_id, t.stage_id, t.original_user_id, t.original_number, t.holder_user_id,
              t.on_behalf_of_user_id, t.status, t.outcome, t.assigned_at, t.due_at, t.completed_at,
              ${userName('t.original_user_id')} AS original_name,
              ${userName('t.holder_user_id')} AS holder_name
         FROM xx_zrv_wf2_tasks t WHERE t.instance_id = :instanceId ORDER BY t.task_id`,
      binds,
      {
        TASK_ID: ID,
        STAGE_ID: ID,
        ORIGINAL_USER_ID: ID,
        HOLDER_USER_ID: ID,
        ON_BEHALF_OF_USER_ID: ID,
      },
    );
    const actions = await rows(
      connection,
      `SELECT a.action_id, a.stage_id, a.task_id, a.action_code, a.actor_user_id,
              a.on_behalf_of_user_id, a.from_user_id, a.to_user_id, a.comment_text, a.detail_json,
              a.acted_at, ${userName('a.actor_user_id')} AS actor_name,
              ${userName('a.to_user_id')} AS to_name
         FROM xx_zrv_wf2_actions a WHERE a.instance_id = :instanceId ORDER BY a.acted_at, a.action_id`,
      binds,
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
    cycles.push({
      instanceId: i.INSTANCE_ID,
      cycleNo: i.CYCLE_NO,
      eventCode: i.EVENT_CODE,
      status: i.STATUS,
      previousInstanceId: i.PREVIOUS_INSTANCE_ID ?? null,
      workflowVersionId: i.WORKFLOW_VERSION_ID,
      mappingId: i.MAPPING_ID,
      routeId: i.ROUTE_ID,
      currentStageNo: i.CURRENT_STAGE_NO ?? null,
      reference: i.RECORD_REFERENCE ?? null,
      requesterUserId: i.REQUESTER_USER_ID ?? null,
      requesterNumber: i.REQUESTER_NUMBER ?? null,
      submittedAt: iso(i.SUBMITTED_AT),
      submittedBy: i.SUBMITTED_BY,
      submittedByName: i.SUBMITTED_BY_NAME ?? null,
      completedAt: iso(i.COMPLETED_AT),
      snapshot: parse(i.SNAPSHOT_JSON, {}),
      stages: stages.map((s) => ({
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
      })),
      tasks: tasks.map((t) => ({
        taskId: t.TASK_ID,
        stageId: t.STAGE_ID,
        originalUserId: t.ORIGINAL_USER_ID,
        originalNumber: t.ORIGINAL_NUMBER,
        originalName: t.ORIGINAL_NAME ?? null,
        holderUserId: t.HOLDER_USER_ID,
        holderName: t.HOLDER_NAME ?? null,
        onBehalfOfUserId: t.ON_BEHALF_OF_USER_ID ?? null,
        status: t.STATUS,
        outcome: t.OUTCOME ?? null,
        assignedAt: iso(t.ASSIGNED_AT),
        dueAt: iso(t.DUE_AT),
        completedAt: iso(t.COMPLETED_AT),
      })),
      actions: actions.map((a) => ({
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
      })),
    });
  }
  return cycles;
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
            e.created_by, ${userName('e.created_by')} AS created_by_name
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
    })),
  };
}
