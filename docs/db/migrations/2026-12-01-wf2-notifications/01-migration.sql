-- Workflow Manager V2 — persistent, per-user in-app notifications.
-- Target: Oracle TEST only. Requires the 2026-11-25 configuration and 2026-11-26 runtime schemas.
-- Run 00-precheck.sql first; verify with 03-verify.sql; undo with 02-rollback.sql.
-- This adds one WF2 table and does not change email outbox behavior or any existing object.

CREATE TABLE xx_zrv_wf2_notifications (
  notification_id   NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  recipient_user_id NUMBER(19,0) NOT NULL,
  instance_id       NUMBER(19,0) NOT NULL,
  stage_id          NUMBER(19,0),
  task_id           NUMBER(19,0),
  event_code        VARCHAR2(24 CHAR) NOT NULL,
  dedupe_key        VARCHAR2(200 CHAR) NOT NULL,
  created_at        TIMESTAMP(6) WITH TIME ZONE NOT NULL,
  read_at           TIMESTAMP(6) WITH TIME ZONE,
  CONSTRAINT zwf2_pk_ntf PRIMARY KEY (notification_id),
  CONSTRAINT zwf2_fk_ntf_ins FOREIGN KEY (instance_id)
    REFERENCES xx_zrv_wf2_instances (instance_id),
  CONSTRAINT zwf2_fk_ntf_stg FOREIGN KEY (stage_id)
    REFERENCES xx_zrv_wf2_stages (stage_id),
  CONSTRAINT zwf2_fk_ntf_tsk FOREIGN KEY (task_id)
    REFERENCES xx_zrv_wf2_tasks (task_id),
  CONSTRAINT zwf2_uq_ntf_1 UNIQUE (dedupe_key),
  CONSTRAINT zwf2_ck_ntf_1 CHECK (
    event_code IN ('TASK_ASSIGNED', 'APPROVED', 'REJECTED', 'RETURNED', 'CANCELLED')
  )
);

CREATE INDEX zwf2_ix_ntf_user ON xx_zrv_wf2_notifications
  (recipient_user_id, created_at, notification_id);
CREATE INDEX zwf2_ix_ntf_unread ON xx_zrv_wf2_notifications
  (recipient_user_id, read_at);
CREATE INDEX zwf2_ix_ntf_instance ON xx_zrv_wf2_notifications
  (instance_id, created_at);
