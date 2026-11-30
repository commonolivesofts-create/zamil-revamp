-- Workflow Manager V2 — configuration schema (Phase 1: M1–M6).
-- Target: Oracle TEST only, schema XXZP. Creates 9 new XX_ZRV_WF2_* tables; touches no existing
-- object (V1 XX_ZRV_WF_* and business tables are not referenced). Constraint prefix ZWF2_.
-- Run 00-precheck.sql first (must report zero existing WF2 objects); verify with 03-verify.sql.
-- Rollback: 02-rollback.sql (drops only these tables, only while they hold no data you need).
--
-- Conventions (mirroring the existing application tables):
--   NUMBER(19,0) identity keys; user ids are XX_ZRV_USERS.USER_ID; timestamps are
--   TIMESTAMP(6) WITH TIME ZONE written in UTC by the application; ROW_VERSION is the optimistic
--   lock; versioned configuration is a strict JSON CLOB plus its SHA-256; published versions are
--   immutable (enforced by the service; history in XX_ZRV_WF2_REVIEWS).

-- 1. Registered forms ----------------------------------------------------------------------------
CREATE TABLE xx_zrv_wf2_forms (
  form_id             NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  form_code           VARCHAR2(80 CHAR)   NOT NULL,
  form_name           VARCHAR2(200 CHAR)  NOT NULL,
  module_code         VARCHAR2(80 CHAR)   NOT NULL,
  business_owner      VARCHAR2(200 CHAR),
  detail_route        VARCHAR2(500 CHAR),
  description         VARCHAR2(1000 CHAR),
  trigger_events      VARCHAR2(400 CHAR)  NOT NULL,
  is_active           VARCHAR2(1 CHAR)    DEFAULT 'Y' NOT NULL,
  runtime_enabled     VARCHAR2(1 CHAR)    DEFAULT 'N' NOT NULL,
  runtime_changed_at  TIMESTAMP(6) WITH TIME ZONE,
  runtime_changed_by  NUMBER(19,0),
  runtime_note        VARCHAR2(1000 CHAR),
  created_at          TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by          NUMBER(19,0)        NOT NULL,
  updated_at          TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by          NUMBER(19,0),
  row_version         NUMBER(10,0)        DEFAULT 1 NOT NULL,
  CONSTRAINT zwf2_pk_form PRIMARY KEY (form_id),
  CONSTRAINT zwf2_uq_form_1 UNIQUE (form_code),
  CONSTRAINT zwf2_ck_form_1 CHECK (is_active IN ('Y', 'N')),
  CONSTRAINT zwf2_ck_form_2 CHECK (runtime_enabled IN ('Y', 'N')),
  CONSTRAINT zwf2_ck_form_3 CHECK (trigger_events IS JSON STRICT)
);

-- 2. Versioned form data mapping (source objects, record key, lookups, lines, field catalogue,
--    status values, organization scope) -----------------------------------------------------------
CREATE TABLE xx_zrv_wf2_form_mappings (
  mapping_id       NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  form_id          NUMBER(19,0)       NOT NULL,
  version_no       NUMBER(9,0)        NOT NULL,
  lifecycle_state  VARCHAR2(20 CHAR)  DEFAULT 'DRAFT' NOT NULL,
  config_json      CLOB               NOT NULL,
  config_sha256    VARCHAR2(64 CHAR)  NOT NULL,
  validated_at     TIMESTAMP(6) WITH TIME ZONE,
  submitted_at     TIMESTAMP(6) WITH TIME ZONE,
  submitted_by     NUMBER(19,0),
  published_at     TIMESTAMP(6) WITH TIME ZONE,
  published_by     NUMBER(19,0),
  retired_at       TIMESTAMP(6) WITH TIME ZONE,
  retired_by       NUMBER(19,0),
  created_at       TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by       NUMBER(19,0)       NOT NULL,
  updated_at       TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by       NUMBER(19,0),
  row_version      NUMBER(10,0)       DEFAULT 1 NOT NULL,
  CONSTRAINT zwf2_pk_map PRIMARY KEY (mapping_id),
  CONSTRAINT zwf2_fk_map_form FOREIGN KEY (form_id) REFERENCES xx_zrv_wf2_forms (form_id),
  CONSTRAINT zwf2_uq_map_1 UNIQUE (form_id, version_no),
  CONSTRAINT zwf2_ck_map_1 CHECK (lifecycle_state IN ('DRAFT', 'REVIEW', 'APPROVED', 'PUBLISHED', 'RETIRED')),
  CONSTRAINT zwf2_ck_map_2 CHECK (config_json IS JSON STRICT),
  CONSTRAINT zwf2_ck_map_3 CHECK (LENGTH(config_sha256) = 64),
  CONSTRAINT zwf2_ck_map_4 CHECK (version_no > 0)
);
-- At most one published and one open (editable / in review) mapping per form.
CREATE UNIQUE INDEX zwf2_ux_map_pub ON xx_zrv_wf2_form_mappings
  (CASE WHEN lifecycle_state = 'PUBLISHED' THEN form_id END);
CREATE UNIQUE INDEX zwf2_ux_map_open ON xx_zrv_wf2_form_mappings
  (CASE WHEN lifecycle_state IN ('DRAFT', 'REVIEW', 'APPROVED') THEN form_id END);

-- 3. Reusable workflows (one workflow may serve many forms through its bindings) ------------------
CREATE TABLE xx_zrv_wf2_workflows (
  workflow_id    NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  workflow_code  VARCHAR2(80 CHAR)   NOT NULL,
  workflow_name  VARCHAR2(200 CHAR)  NOT NULL,
  description    VARCHAR2(1000 CHAR),
  is_active      VARCHAR2(1 CHAR)    DEFAULT 'Y' NOT NULL,
  created_at     TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by     NUMBER(19,0)        NOT NULL,
  updated_at     TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by     NUMBER(19,0),
  row_version    NUMBER(10,0)        DEFAULT 1 NOT NULL,
  CONSTRAINT zwf2_pk_wf PRIMARY KEY (workflow_id),
  CONSTRAINT zwf2_uq_wf_1 UNIQUE (workflow_code),
  CONSTRAINT zwf2_ck_wf_1 CHECK (is_active IN ('Y', 'N'))
);

-- 4. Workflow versions: field contract, routing graph, levels, policies, template pins ------------
CREATE TABLE xx_zrv_wf2_workflow_versions (
  workflow_version_id  NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  workflow_id          NUMBER(19,0)       NOT NULL,
  version_no           NUMBER(9,0)        NOT NULL,
  lifecycle_state      VARCHAR2(20 CHAR)  DEFAULT 'DRAFT' NOT NULL,
  design_mode          VARCHAR2(20 CHAR)  DEFAULT 'STANDARD' NOT NULL,
  effective_from       TIMESTAMP(6) WITH TIME ZONE,
  effective_to         TIMESTAMP(6) WITH TIME ZONE,
  config_json          CLOB               NOT NULL,
  config_sha256        VARCHAR2(64 CHAR)  NOT NULL,
  cloned_from_id       NUMBER(19,0),
  submitted_at         TIMESTAMP(6) WITH TIME ZONE,
  submitted_by         NUMBER(19,0),
  published_at         TIMESTAMP(6) WITH TIME ZONE,
  published_by         NUMBER(19,0),
  retired_at           TIMESTAMP(6) WITH TIME ZONE,
  retired_by           NUMBER(19,0),
  created_at           TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by           NUMBER(19,0)       NOT NULL,
  updated_at           TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by           NUMBER(19,0),
  row_version          NUMBER(10,0)       DEFAULT 1 NOT NULL,
  CONSTRAINT zwf2_pk_wfv PRIMARY KEY (workflow_version_id),
  CONSTRAINT zwf2_fk_wfv_wf FOREIGN KEY (workflow_id) REFERENCES xx_zrv_wf2_workflows (workflow_id),
  CONSTRAINT zwf2_fk_wfv_clone FOREIGN KEY (cloned_from_id) REFERENCES xx_zrv_wf2_workflow_versions (workflow_version_id),
  CONSTRAINT zwf2_uq_wfv_1 UNIQUE (workflow_id, version_no),
  CONSTRAINT zwf2_ck_wfv_1 CHECK (lifecycle_state IN ('DRAFT', 'REVIEW', 'APPROVED', 'PUBLISHED', 'RETIRED')),
  CONSTRAINT zwf2_ck_wfv_2 CHECK (design_mode IN ('STANDARD', 'ADVANCED')),
  CONSTRAINT zwf2_ck_wfv_3 CHECK (config_json IS JSON STRICT),
  CONSTRAINT zwf2_ck_wfv_4 CHECK (LENGTH(config_sha256) = 64),
  CONSTRAINT zwf2_ck_wfv_5 CHECK (effective_to IS NULL OR effective_from IS NULL OR effective_to > effective_from),
  CONSTRAINT zwf2_ck_wfv_6 CHECK (version_no > 0)
);
CREATE UNIQUE INDEX zwf2_ux_wfv_pub ON xx_zrv_wf2_workflow_versions
  (CASE WHEN lifecycle_state = 'PUBLISHED' THEN workflow_id END);
CREATE UNIQUE INDEX zwf2_ux_wfv_open ON xx_zrv_wf2_workflow_versions
  (CASE WHEN lifecycle_state IN ('DRAFT', 'REVIEW', 'APPROVED') THEN workflow_id END);
CREATE INDEX zwf2_ix_wfv_clone ON xx_zrv_wf2_workflow_versions (cloned_from_id);

-- 5. Bindings: which forms/events a workflow version serves ("inherit" — one workflow, many
--    forms). Written with the version and immutable once it is published. -------------------------
CREATE TABLE xx_zrv_wf2_bindings (
  binding_id           NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  workflow_version_id  NUMBER(19,0)       NOT NULL,
  form_id              NUMBER(19,0)       NOT NULL,
  event_code           VARCHAR2(40 CHAR)  NOT NULL,
  scope_key            VARCHAR2(400 CHAR) DEFAULT '*' NOT NULL,
  mapping_id           NUMBER(19,0),
  field_map_json       CLOB               NOT NULL,
  overrides_json       CLOB,
  created_at           TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by           NUMBER(19,0)       NOT NULL,
  CONSTRAINT zwf2_pk_bind PRIMARY KEY (binding_id),
  CONSTRAINT zwf2_fk_bind_wfv FOREIGN KEY (workflow_version_id) REFERENCES xx_zrv_wf2_workflow_versions (workflow_version_id),
  CONSTRAINT zwf2_fk_bind_form FOREIGN KEY (form_id) REFERENCES xx_zrv_wf2_forms (form_id),
  CONSTRAINT zwf2_fk_bind_map FOREIGN KEY (mapping_id) REFERENCES xx_zrv_wf2_form_mappings (mapping_id),
  CONSTRAINT zwf2_uq_bind_1 UNIQUE (workflow_version_id, form_id, event_code, scope_key),
  CONSTRAINT zwf2_ck_bind_1 CHECK (field_map_json IS JSON STRICT),
  CONSTRAINT zwf2_ck_bind_2 CHECK (overrides_json IS NULL OR overrides_json IS JSON STRICT)
);
CREATE INDEX zwf2_ix_bind_form ON xx_zrv_wf2_bindings (form_id, event_code);
CREATE INDEX zwf2_ix_bind_map ON xx_zrv_wf2_bindings (mapping_id);

-- 6. Reusable email templates ---------------------------------------------------------------------
CREATE TABLE xx_zrv_wf2_templates (
  template_id    NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  template_code  VARCHAR2(80 CHAR)   NOT NULL,
  template_name  VARCHAR2(200 CHAR)  NOT NULL,
  event_code     VARCHAR2(40 CHAR)   NOT NULL,
  description    VARCHAR2(1000 CHAR),
  is_active      VARCHAR2(1 CHAR)    DEFAULT 'Y' NOT NULL,
  created_at     TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by     NUMBER(19,0)        NOT NULL,
  updated_at     TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by     NUMBER(19,0),
  row_version    NUMBER(10,0)        DEFAULT 1 NOT NULL,
  CONSTRAINT zwf2_pk_tpl PRIMARY KEY (template_id),
  CONSTRAINT zwf2_uq_tpl_1 UNIQUE (template_code),
  CONSTRAINT zwf2_ck_tpl_1 CHECK (is_active IN ('Y', 'N'))
);

CREATE TABLE xx_zrv_wf2_template_versions (
  template_version_id  NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  template_id          NUMBER(19,0)       NOT NULL,
  version_no           NUMBER(9,0)        NOT NULL,
  lifecycle_state      VARCHAR2(20 CHAR)  DEFAULT 'DRAFT' NOT NULL,
  config_json          CLOB               NOT NULL,
  config_sha256        VARCHAR2(64 CHAR)  NOT NULL,
  submitted_at         TIMESTAMP(6) WITH TIME ZONE,
  submitted_by         NUMBER(19,0),
  published_at         TIMESTAMP(6) WITH TIME ZONE,
  published_by         NUMBER(19,0),
  retired_at           TIMESTAMP(6) WITH TIME ZONE,
  retired_by           NUMBER(19,0),
  created_at           TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by           NUMBER(19,0)       NOT NULL,
  updated_at           TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by           NUMBER(19,0),
  row_version          NUMBER(10,0)       DEFAULT 1 NOT NULL,
  CONSTRAINT zwf2_pk_tplv PRIMARY KEY (template_version_id),
  CONSTRAINT zwf2_fk_tplv_tpl FOREIGN KEY (template_id) REFERENCES xx_zrv_wf2_templates (template_id),
  CONSTRAINT zwf2_uq_tplv_1 UNIQUE (template_id, version_no),
  CONSTRAINT zwf2_ck_tplv_1 CHECK (lifecycle_state IN ('DRAFT', 'REVIEW', 'APPROVED', 'PUBLISHED', 'RETIRED')),
  CONSTRAINT zwf2_ck_tplv_2 CHECK (config_json IS JSON STRICT),
  CONSTRAINT zwf2_ck_tplv_3 CHECK (LENGTH(config_sha256) = 64),
  CONSTRAINT zwf2_ck_tplv_4 CHECK (version_no > 0)
);
CREATE UNIQUE INDEX zwf2_ux_tplv_pub ON xx_zrv_wf2_template_versions
  (CASE WHEN lifecycle_state = 'PUBLISHED' THEN template_id END);
CREATE UNIQUE INDEX zwf2_ux_tplv_open ON xx_zrv_wf2_template_versions
  (CASE WHEN lifecycle_state IN ('DRAFT', 'REVIEW', 'APPROVED') THEN template_id END);

-- 7. Maker/checker review and publication history (append-only) -----------------------------------
CREATE TABLE xx_zrv_wf2_reviews (
  review_id          NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  object_type        VARCHAR2(20 CHAR)  NOT NULL,
  object_version_id  NUMBER(19,0)       NOT NULL,
  review_action      VARCHAR2(30 CHAR)  NOT NULL,
  from_state         VARCHAR2(20 CHAR),
  to_state           VARCHAR2(20 CHAR)  NOT NULL,
  config_sha256      VARCHAR2(64 CHAR),
  comment_text       VARCHAR2(2000 CHAR),
  actor_user_id      NUMBER(19,0)       NOT NULL,
  acted_at           TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT zwf2_pk_rev PRIMARY KEY (review_id),
  CONSTRAINT zwf2_ck_rev_1 CHECK (object_type IN ('MAPPING', 'WORKFLOW', 'TEMPLATE')),
  CONSTRAINT zwf2_ck_rev_2 CHECK (review_action IN ('SUBMIT', 'WITHDRAW', 'APPROVE', 'REQUEST_CHANGES', 'PUBLISH', 'RETIRE'))
);
CREATE INDEX zwf2_ix_rev_obj ON xx_zrv_wf2_reviews (object_type, object_version_id, acted_at);

-- 8. Delegation rules (activation-time substitutes) -----------------------------------------------
CREATE TABLE xx_zrv_wf2_delegations (
  delegation_id      NUMBER(19,0) GENERATED ALWAYS AS IDENTITY,
  delegator_user_id  NUMBER(19,0)       NOT NULL,
  delegate_user_id   NUMBER(19,0)       NOT NULL,
  scope_type         VARCHAR2(20 CHAR)  NOT NULL,
  form_id            NUMBER(19,0),
  workflow_id        NUMBER(19,0),
  allowed_actions    VARCHAR2(400 CHAR) NOT NULL,
  start_at           TIMESTAMP(6) WITH TIME ZONE NOT NULL,
  end_at             TIMESTAMP(6) WITH TIME ZONE NOT NULL,
  reason             VARCHAR2(1000 CHAR),
  status             VARCHAR2(20 CHAR)  DEFAULT 'ACTIVE' NOT NULL,
  revoked_at         TIMESTAMP(6) WITH TIME ZONE,
  revoked_by         NUMBER(19,0),
  revoke_reason      VARCHAR2(1000 CHAR),
  created_at         TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by         NUMBER(19,0)       NOT NULL,
  updated_at         TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by         NUMBER(19,0),
  row_version        NUMBER(10,0)       DEFAULT 1 NOT NULL,
  CONSTRAINT zwf2_pk_dlg PRIMARY KEY (delegation_id),
  CONSTRAINT zwf2_fk_dlg_form FOREIGN KEY (form_id) REFERENCES xx_zrv_wf2_forms (form_id),
  CONSTRAINT zwf2_fk_dlg_wf FOREIGN KEY (workflow_id) REFERENCES xx_zrv_wf2_workflows (workflow_id),
  CONSTRAINT zwf2_ck_dlg_1 CHECK (delegator_user_id <> delegate_user_id),
  CONSTRAINT zwf2_ck_dlg_2 CHECK (end_at > start_at),
  CONSTRAINT zwf2_ck_dlg_3 CHECK (status IN ('ACTIVE', 'REVOKED')),
  CONSTRAINT zwf2_ck_dlg_4 CHECK (scope_type IN ('ALL', 'FORM', 'WORKFLOW')),
  CONSTRAINT zwf2_ck_dlg_5 CHECK (
    (scope_type = 'ALL' AND form_id IS NULL AND workflow_id IS NULL) OR
    (scope_type = 'FORM' AND form_id IS NOT NULL AND workflow_id IS NULL) OR
    (scope_type = 'WORKFLOW' AND workflow_id IS NOT NULL AND form_id IS NULL)),
  CONSTRAINT zwf2_ck_dlg_6 CHECK (allowed_actions IS JSON STRICT)
);
CREATE INDEX zwf2_ix_dlg_from ON xx_zrv_wf2_delegations (delegator_user_id, status, start_at, end_at);
CREATE INDEX zwf2_ix_dlg_to ON xx_zrv_wf2_delegations (delegate_user_id, status);
CREATE INDEX zwf2_ix_dlg_form ON xx_zrv_wf2_delegations (form_id);
CREATE INDEX zwf2_ix_dlg_wf ON xx_zrv_wf2_delegations (workflow_id);
