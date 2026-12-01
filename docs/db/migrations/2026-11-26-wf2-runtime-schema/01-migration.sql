-- Workflow Manager V2 — runtime schema (Phase 2: E1–E7).
-- Target: Oracle TEST only, schema XXZP. Creates 8 new XX_ZRV_WF2_* tables; touches no existing
-- object (V1 XX_ZRV_WF_* and business tables are not referenced). Constraint prefix ZWF2_.
-- Requires the configuration schema (2026-11-25-wf2-configuration-schema) to be in place.
-- Run 00-precheck.sql first; verify with 03-verify.sql; undo with 02-rollback.sql.
--
-- Conventions as in the configuration schema: NUMBER(19,0) identity keys; user ids are
-- XX_ZRV_USERS.USER_ID; timestamps TIMESTAMP(6) WITH TIME ZONE written in UTC by the application;
-- ROW_VERSION is the optimistic lock; JSON columns are checked IS JSON STRICT.
--
-- Invariants enforced here (the rest are enforced by the service under row locks):
--   * one ACTIVE cycle per form and business record   (ZWF2_UX_INS_ACTIVE)
--   * cycle numbers unique per form and record          (ZWF2_UQ_INS_1)
--   * one open task per stage and original approver   (ZWF2_UX_TSK_OPEN)
--   * one open request-for-information per request     (ZWF2_UX_RFI_OPEN)
--   * one outbox message per dedupe key                 (ZWF2_UQ_OBX_1)
--   * history (XX_ZRV_WF2_ACTIONS) is append-only by convention: the service never updates it.

-- 1. Requests: one row per approval cycle of a business record ------------------------------------
CREATE TABLE xx_zrv_wf2_instances (
  instance_id           NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  form_id               NUMBER(19,0)       NOT NULL,
  event_code            VARCHAR2(40 CHAR)  NOT NULL,
  record_key_json       VARCHAR2(1000 CHAR) NOT NULL,
  record_key_hash       VARCHAR2(64 CHAR)  NOT NULL,
  record_reference      VARCHAR2(200 CHAR),
  cycle_no              NUMBER(9,0)        NOT NULL,
  previous_instance_id  NUMBER(19,0),
  binding_id            NUMBER(19,0)       NOT NULL,
  workflow_version_id   NUMBER(19,0)       NOT NULL,
  mapping_id            NUMBER(19,0)       NOT NULL,
  route_id              VARCHAR2(40 CHAR)  NOT NULL,
  scope_value           VARCHAR2(400 CHAR),
  status                VARCHAR2(20 CHAR)  DEFAULT 'IN_PROCESS' NOT NULL,
  current_stage_no      NUMBER(4,0),
  requester_user_id     NUMBER(19,0),
  requester_number      VARCHAR2(40 CHAR),
  snapshot_json         CLOB               NOT NULL,
  submitted_at          TIMESTAMP(6) WITH TIME ZONE NOT NULL,
  submitted_by          NUMBER(19,0)       NOT NULL,
  completed_at          TIMESTAMP(6) WITH TIME ZONE,
  created_at            TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_at            TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  row_version           NUMBER(10,0)       DEFAULT 1 NOT NULL,
  CONSTRAINT zwf2_pk_ins PRIMARY KEY (instance_id),
  CONSTRAINT zwf2_fk_ins_form FOREIGN KEY (form_id) REFERENCES xx_zrv_wf2_forms (form_id),
  CONSTRAINT zwf2_fk_ins_prev FOREIGN KEY (previous_instance_id) REFERENCES xx_zrv_wf2_instances (instance_id),
  CONSTRAINT zwf2_fk_ins_bind FOREIGN KEY (binding_id) REFERENCES xx_zrv_wf2_bindings (binding_id),
  CONSTRAINT zwf2_fk_ins_wfv FOREIGN KEY (workflow_version_id) REFERENCES xx_zrv_wf2_workflow_versions (workflow_version_id),
  CONSTRAINT zwf2_fk_ins_map FOREIGN KEY (mapping_id) REFERENCES xx_zrv_wf2_form_mappings (mapping_id),
  CONSTRAINT zwf2_uq_ins_1 UNIQUE (form_id, record_key_hash, cycle_no),
  CONSTRAINT zwf2_ck_ins_1 CHECK (status IN ('IN_PROCESS', 'RETURNED', 'APPROVED', 'REJECTED', 'CANCELLED')),
  CONSTRAINT zwf2_ck_ins_2 CHECK (record_key_json IS JSON STRICT),
  CONSTRAINT zwf2_ck_ins_3 CHECK (snapshot_json IS JSON STRICT),
  CONSTRAINT zwf2_ck_ins_4 CHECK (LENGTH(record_key_hash) = 64),
  CONSTRAINT zwf2_ck_ins_5 CHECK (cycle_no > 0),
  CONSTRAINT zwf2_ck_ins_6 CHECK (event_code IN ('SUBMIT', 'RESUBMIT'))
);
-- A record has at most one cycle that is still running (in approval or returned for correction).
CREATE UNIQUE INDEX zwf2_ux_ins_active ON xx_zrv_wf2_instances
  (CASE WHEN status IN ('IN_PROCESS', 'RETURNED') THEN form_id END,
   CASE WHEN status IN ('IN_PROCESS', 'RETURNED') THEN record_key_hash END);
CREATE INDEX zwf2_ix_ins_record ON xx_zrv_wf2_instances (form_id, record_key_hash);
CREATE INDEX zwf2_ix_ins_status ON xx_zrv_wf2_instances (status, submitted_at);
CREATE INDEX zwf2_ix_ins_requester ON xx_zrv_wf2_instances (requester_user_id, status);
CREATE INDEX zwf2_ix_ins_prev ON xx_zrv_wf2_instances (previous_instance_id);
CREATE INDEX zwf2_ix_ins_bind ON xx_zrv_wf2_instances (binding_id);
CREATE INDEX zwf2_ix_ins_wfv ON xx_zrv_wf2_instances (workflow_version_id);
CREATE INDEX zwf2_ix_ins_map ON xx_zrv_wf2_instances (mapping_id);

-- 2. Stages: one row per approval level of a cycle (and per return-for-correction iteration) ------
CREATE TABLE xx_zrv_wf2_stages (
  stage_id          NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  instance_id       NUMBER(19,0)       NOT NULL,
  stage_no          NUMBER(4,0)        NOT NULL,
  iteration_no      NUMBER(4,0)        DEFAULT 1 NOT NULL,
  level_id          VARCHAR2(40 CHAR)  NOT NULL,
  level_name        VARCHAR2(200 CHAR) NOT NULL,
  approval_mode     VARCHAR2(20 CHAR)  NOT NULL,
  quorum            NUMBER(4,0),
  status            VARCHAR2(20 CHAR)  DEFAULT 'PENDING' NOT NULL,
  activated_at      TIMESTAMP(6) WITH TIME ZONE,
  completed_at      TIMESTAMP(6) WITH TIME ZONE,
  row_version       NUMBER(10,0)       DEFAULT 1 NOT NULL,
  CONSTRAINT zwf2_pk_stg PRIMARY KEY (stage_id),
  CONSTRAINT zwf2_fk_stg_ins FOREIGN KEY (instance_id) REFERENCES xx_zrv_wf2_instances (instance_id),
  CONSTRAINT zwf2_uq_stg_1 UNIQUE (instance_id, stage_no, iteration_no),
  CONSTRAINT zwf2_ck_stg_1 CHECK (status IN ('PENDING', 'ACTIVE', 'APPROVED', 'REJECTED', 'RETURNED', 'SKIPPED', 'CANCELLED')),
  CONSTRAINT zwf2_ck_stg_2 CHECK (approval_mode IN ('ANY', 'ALL', 'QUORUM')),
  CONSTRAINT zwf2_ck_stg_3 CHECK (approval_mode <> 'QUORUM' OR quorum >= 1),
  CONSTRAINT zwf2_ck_stg_4 CHECK (stage_no > 0 AND iteration_no > 0)
);
CREATE INDEX zwf2_ix_stg_status ON xx_zrv_wf2_stages (status, instance_id);

-- 3. Approval tasks: who must act; the current holder may differ from the original approver ------
CREATE TABLE xx_zrv_wf2_tasks (
  task_id               NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  instance_id           NUMBER(19,0)       NOT NULL,
  stage_id              NUMBER(19,0)       NOT NULL,
  original_user_id      NUMBER(19,0)       NOT NULL,
  original_number       VARCHAR2(40 CHAR)  NOT NULL,
  holder_user_id        NUMBER(19,0)       NOT NULL,
  on_behalf_of_user_id  NUMBER(19,0),
  delegation_id         NUMBER(19,0),
  allowed_actions       VARCHAR2(400 CHAR) NOT NULL,
  status                VARCHAR2(20 CHAR)  DEFAULT 'OPEN' NOT NULL,
  outcome               VARCHAR2(20 CHAR),
  assigned_at           TIMESTAMP(6) WITH TIME ZONE NOT NULL,
  due_at                TIMESTAMP(6) WITH TIME ZONE,
  next_reminder_at      TIMESTAMP(6) WITH TIME ZONE,
  escalate_at           TIMESTAMP(6) WITH TIME ZONE,
  escalated_at          TIMESTAMP(6) WITH TIME ZONE,
  completed_at          TIMESTAMP(6) WITH TIME ZONE,
  completed_by          NUMBER(19,0),
  row_version           NUMBER(10,0)       DEFAULT 1 NOT NULL,
  CONSTRAINT zwf2_pk_tsk PRIMARY KEY (task_id),
  CONSTRAINT zwf2_fk_tsk_ins FOREIGN KEY (instance_id) REFERENCES xx_zrv_wf2_instances (instance_id),
  CONSTRAINT zwf2_fk_tsk_stg FOREIGN KEY (stage_id) REFERENCES xx_zrv_wf2_stages (stage_id),
  CONSTRAINT zwf2_fk_tsk_dlg FOREIGN KEY (delegation_id) REFERENCES xx_zrv_wf2_delegations (delegation_id),
  CONSTRAINT zwf2_ck_tsk_1 CHECK (status IN ('OPEN', 'COMPLETED', 'CANCELLED')),
  CONSTRAINT zwf2_ck_tsk_2 CHECK (outcome IS NULL OR outcome IN ('APPROVED', 'REJECTED', 'RETURNED', 'FORWARDED', 'REASSIGNED', 'CLOSED')),
  CONSTRAINT zwf2_ck_tsk_3 CHECK (allowed_actions IS JSON STRICT),
  CONSTRAINT zwf2_ck_tsk_4 CHECK ((status = 'OPEN' AND completed_at IS NULL) OR (status <> 'OPEN' AND completed_at IS NOT NULL))
);
CREATE UNIQUE INDEX zwf2_ux_tsk_open ON xx_zrv_wf2_tasks
  (CASE WHEN status = 'OPEN' THEN stage_id END,
   CASE WHEN status = 'OPEN' THEN original_user_id END);
CREATE INDEX zwf2_ix_tsk_holder ON xx_zrv_wf2_tasks (holder_user_id, status);
CREATE INDEX zwf2_ix_tsk_ins ON xx_zrv_wf2_tasks (instance_id);
CREATE INDEX zwf2_ix_tsk_stg ON xx_zrv_wf2_tasks (stage_id);
CREATE INDEX zwf2_ix_tsk_dlg ON xx_zrv_wf2_tasks (delegation_id);
CREATE INDEX zwf2_ix_tsk_sla ON xx_zrv_wf2_tasks (status, next_reminder_at, escalate_at);

-- 4. History: every event of a request, append-only ---------------------------------------------
CREATE TABLE xx_zrv_wf2_actions (
  action_id             NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  instance_id           NUMBER(19,0)       NOT NULL,
  stage_id              NUMBER(19,0),
  task_id               NUMBER(19,0),
  action_code           VARCHAR2(40 CHAR)  NOT NULL,
  actor_user_id         NUMBER(19,0),
  on_behalf_of_user_id  NUMBER(19,0),
  from_user_id          NUMBER(19,0),
  to_user_id            NUMBER(19,0),
  comment_text          VARCHAR2(4000 CHAR),
  detail_json           VARCHAR2(4000 CHAR),
  acted_at              TIMESTAMP(6) WITH TIME ZONE NOT NULL,
  CONSTRAINT zwf2_pk_act PRIMARY KEY (action_id),
  CONSTRAINT zwf2_fk_act_ins FOREIGN KEY (instance_id) REFERENCES xx_zrv_wf2_instances (instance_id),
  CONSTRAINT zwf2_fk_act_stg FOREIGN KEY (stage_id) REFERENCES xx_zrv_wf2_stages (stage_id),
  CONSTRAINT zwf2_fk_act_tsk FOREIGN KEY (task_id) REFERENCES xx_zrv_wf2_tasks (task_id),
  CONSTRAINT zwf2_ck_act_1 CHECK (detail_json IS NULL OR detail_json IS JSON STRICT)
);
CREATE INDEX zwf2_ix_act_ins ON xx_zrv_wf2_actions (instance_id, acted_at);
CREATE INDEX zwf2_ix_act_stg ON xx_zrv_wf2_actions (stage_id);
CREATE INDEX zwf2_ix_act_tsk ON xx_zrv_wf2_actions (task_id);
CREATE INDEX zwf2_ix_act_actor ON xx_zrv_wf2_actions (actor_user_id, acted_at);

-- 5. Requests for information: at most one open per request -------------------------------------
CREATE TABLE xx_zrv_wf2_rfis (
  rfi_id             NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  instance_id        NUMBER(19,0)       NOT NULL,
  task_id            NUMBER(19,0)       NOT NULL,
  asked_by_user_id   NUMBER(19,0)       NOT NULL,
  asked_to_user_id   NUMBER(19,0)       NOT NULL,
  question_text      VARCHAR2(4000 CHAR) NOT NULL,
  answer_text        VARCHAR2(4000 CHAR),
  status             VARCHAR2(20 CHAR)  DEFAULT 'OPEN' NOT NULL,
  asked_at           TIMESTAMP(6) WITH TIME ZONE NOT NULL,
  answered_at        TIMESTAMP(6) WITH TIME ZONE,
  answered_by        NUMBER(19,0),
  row_version        NUMBER(10,0)       DEFAULT 1 NOT NULL,
  CONSTRAINT zwf2_pk_rfi PRIMARY KEY (rfi_id),
  CONSTRAINT zwf2_fk_rfi_ins FOREIGN KEY (instance_id) REFERENCES xx_zrv_wf2_instances (instance_id),
  CONSTRAINT zwf2_fk_rfi_tsk FOREIGN KEY (task_id) REFERENCES xx_zrv_wf2_tasks (task_id),
  CONSTRAINT zwf2_ck_rfi_1 CHECK (status IN ('OPEN', 'ANSWERED', 'CANCELLED')),
  CONSTRAINT zwf2_ck_rfi_2 CHECK (status <> 'ANSWERED' OR (answer_text IS NOT NULL AND answered_at IS NOT NULL))
);
CREATE UNIQUE INDEX zwf2_ux_rfi_open ON xx_zrv_wf2_rfis (CASE WHEN status = 'OPEN' THEN instance_id END);
CREATE INDEX zwf2_ix_rfi_ins ON xx_zrv_wf2_rfis (instance_id);
CREATE INDEX zwf2_ix_rfi_tsk ON xx_zrv_wf2_rfis (task_id);
CREATE INDEX zwf2_ix_rfi_to ON xx_zrv_wf2_rfis (asked_to_user_id, status);

-- 6. FYI: information-only recipients of an activated stage (never block) -------------------------
CREATE TABLE xx_zrv_wf2_fyis (
  fyi_id            NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  instance_id       NUMBER(19,0)       NOT NULL,
  stage_id          NUMBER(19,0)       NOT NULL,
  user_id           NUMBER(19,0),
  employee_number   VARCHAR2(40 CHAR)  NOT NULL,
  created_at        TIMESTAMP(6) WITH TIME ZONE NOT NULL,
  read_at           TIMESTAMP(6) WITH TIME ZONE,
  CONSTRAINT zwf2_pk_fyi PRIMARY KEY (fyi_id),
  CONSTRAINT zwf2_fk_fyi_ins FOREIGN KEY (instance_id) REFERENCES xx_zrv_wf2_instances (instance_id),
  CONSTRAINT zwf2_fk_fyi_stg FOREIGN KEY (stage_id) REFERENCES xx_zrv_wf2_stages (stage_id),
  CONSTRAINT zwf2_uq_fyi_1 UNIQUE (stage_id, employee_number)
);
CREATE INDEX zwf2_ix_fyi_user ON xx_zrv_wf2_fyis (user_id, read_at);
CREATE INDEX zwf2_ix_fyi_ins ON xx_zrv_wf2_fyis (instance_id);

-- 7. Outbox: rendered emails written with the decision, sent after commit, retried manually --------
CREATE TABLE xx_zrv_wf2_outbox (
  outbox_id             NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  instance_id           NUMBER(19,0)       NOT NULL,
  event_code            VARCHAR2(40 CHAR)  NOT NULL,
  template_version_id   NUMBER(19,0),
  dedupe_key            VARCHAR2(200 CHAR) NOT NULL,
  to_json               VARCHAR2(4000 CHAR) NOT NULL,
  cc_json               VARCHAR2(4000 CHAR),
  bcc_json              VARCHAR2(4000 CHAR),
  subject               VARCHAR2(1000 CHAR) NOT NULL,
  body_text             CLOB               NOT NULL,
  body_html             CLOB               NOT NULL,
  status                VARCHAR2(20 CHAR)  DEFAULT 'PENDING' NOT NULL,
  attempts              NUMBER(4,0)        DEFAULT 0 NOT NULL,
  last_error            VARCHAR2(1000 CHAR),
  created_at            TIMESTAMP(6) WITH TIME ZONE NOT NULL,
  last_attempt_at       TIMESTAMP(6) WITH TIME ZONE,
  sent_at               TIMESTAMP(6) WITH TIME ZONE,
  row_version           NUMBER(10,0)       DEFAULT 1 NOT NULL,
  CONSTRAINT zwf2_pk_obx PRIMARY KEY (outbox_id),
  CONSTRAINT zwf2_fk_obx_ins FOREIGN KEY (instance_id) REFERENCES xx_zrv_wf2_instances (instance_id),
  CONSTRAINT zwf2_fk_obx_tplv FOREIGN KEY (template_version_id) REFERENCES xx_zrv_wf2_template_versions (template_version_id),
  CONSTRAINT zwf2_uq_obx_1 UNIQUE (dedupe_key),
  CONSTRAINT zwf2_ck_obx_1 CHECK (status IN ('PENDING', 'SENT', 'FAILED', 'CANCELLED')),
  CONSTRAINT zwf2_ck_obx_2 CHECK (to_json IS JSON STRICT),
  CONSTRAINT zwf2_ck_obx_3 CHECK (cc_json IS NULL OR cc_json IS JSON STRICT),
  CONSTRAINT zwf2_ck_obx_4 CHECK (bcc_json IS NULL OR bcc_json IS JSON STRICT),
  CONSTRAINT zwf2_ck_obx_5 CHECK (attempts >= 0)
);
CREATE INDEX zwf2_ix_obx_status ON xx_zrv_wf2_outbox (status, created_at);
CREATE INDEX zwf2_ix_obx_ins ON xx_zrv_wf2_outbox (instance_id);
CREATE INDEX zwf2_ix_obx_tplv ON xx_zrv_wf2_outbox (template_version_id);

-- 8. Exceptions: recoverable problems (a submission that could not be routed, a failed step) ------
CREATE TABLE xx_zrv_wf2_exceptions (
  exception_id       NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  form_id            NUMBER(19,0)       NOT NULL,
  instance_id        NUMBER(19,0),
  event_code         VARCHAR2(40 CHAR),
  record_key_json    VARCHAR2(1000 CHAR),
  record_key_hash    VARCHAR2(64 CHAR),
  error_code         VARCHAR2(80 CHAR)  NOT NULL,
  message            VARCHAR2(2000 CHAR) NOT NULL,
  detail_json        VARCHAR2(4000 CHAR),
  status             VARCHAR2(20 CHAR)  DEFAULT 'OPEN' NOT NULL,
  created_at         TIMESTAMP(6) WITH TIME ZONE NOT NULL,
  created_by         NUMBER(19,0),
  resolved_at        TIMESTAMP(6) WITH TIME ZONE,
  resolved_by        NUMBER(19,0),
  resolution_note    VARCHAR2(1000 CHAR),
  row_version        NUMBER(10,0)       DEFAULT 1 NOT NULL,
  CONSTRAINT zwf2_pk_exc PRIMARY KEY (exception_id),
  CONSTRAINT zwf2_fk_exc_form FOREIGN KEY (form_id) REFERENCES xx_zrv_wf2_forms (form_id),
  CONSTRAINT zwf2_fk_exc_ins FOREIGN KEY (instance_id) REFERENCES xx_zrv_wf2_instances (instance_id),
  CONSTRAINT zwf2_ck_exc_1 CHECK (status IN ('OPEN', 'RESOLVED', 'DISMISSED')),
  CONSTRAINT zwf2_ck_exc_2 CHECK (record_key_json IS NULL OR record_key_json IS JSON STRICT),
  CONSTRAINT zwf2_ck_exc_3 CHECK (detail_json IS NULL OR detail_json IS JSON STRICT)
);
CREATE INDEX zwf2_ix_exc_status ON xx_zrv_wf2_exceptions (status, created_at);
CREATE INDEX zwf2_ix_exc_form ON xx_zrv_wf2_exceptions (form_id, record_key_hash);
CREATE INDEX zwf2_ix_exc_ins ON xx_zrv_wf2_exceptions (instance_id);
