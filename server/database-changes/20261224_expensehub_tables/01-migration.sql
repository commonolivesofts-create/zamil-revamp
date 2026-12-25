-- ExpenseHub tables (EH_*) for the merged module (/api/v1/expense-hub, EXPENSE_HUB_DATA_MODE=oracle).
-- Run after 00-precheck.sql, on TEST first, CONNECTED AS THE OWNER of the tables: the server's
-- database user, or the schema named by EXPENSE_HUB_DB_SCHEMA (then grant as in section 7).
-- SQL*Plus, SQLcl or SQL Developer (Run Script). New tables only: nothing existing is changed.
--
-- Consolidates the seven drafts in expensehub/db/migrations, which were never executed. Changes:
--   * EH_USERS is gone (decision E4: the Zamil session is the only sign-in) and so is the old
--     runner's EH_SCHEMA_MIGRATIONS; EH_LOCKS is new (work claimed across server instances);
--   * LEVEL is a reserved word (CREATE TABLE would fail): the column is VIOLATION_LEVEL; AT and
--     INTERFACE are PL/SQL words: EVENT_AT and INTERFACE_CODE;
--   * text lengths are in characters, as the request validation counts them (Arabic text needs two
--     bytes per letter);
--   * JSON is stored as CLOB CHECK (... IS JSON), as in the other tables of this database;
--   * triggers DB-03 and DB-06 refused normal edits by the claimant; see their comments.
-- The server checks column names and value lists against this file:
--   server/tests/expense-hub/data-ddl.test.js and data-oracle.test.js.
-- DDL commits as it goes. If a statement fails, run 02-rollback.sql (the tables are still empty)
-- and start again; the block below refuses to run over existing tables.
SET DEFINE OFF
SET SERVEROUTPUT ON
WHENEVER SQLERROR EXIT FAILURE

DECLARE
  l_count NUMBER;
BEGIN
  SELECT COUNT(*) INTO l_count FROM user_tables WHERE table_name LIKE 'EH\_%' ESCAPE '\';
  IF l_count > 0 THEN
    RAISE_APPLICATION_ERROR(-20000, l_count || ' EH_ tables already exist in ' || USER);
  END IF;
END;
/

-- ─── 1. Fusion mirrors (written only by the sync jobs) ──────────────────────────

CREATE TABLE eh_employees (
  person_id                NUMBER(18)         NOT NULL,
  person_number            VARCHAR2(30 CHAR)  NOT NULL,
  full_name                VARCHAR2(240 CHAR) NOT NULL,
  full_name_ar             VARCHAR2(240 CHAR),
  email                    VARCHAR2(240 CHAR),
  mobile                   VARCHAR2(30 CHAR),
  assignment_id            NUMBER(18),
  business_unit            VARCHAR2(10 CHAR)  NOT NULL,
  job_name                 VARCHAR2(240 CHAR),
  location_code            VARCHAR2(30 CHAR),
  cost_center              VARCHAR2(30 CHAR),
  supervisor_id            NUMBER(18),  -- no FK: may arrive out of order
  default_expense_account  VARCHAR2(60 CHAR),
  payee_ok                 CHAR(1)            DEFAULT 'N' NOT NULL,
  supplier_number          VARCHAR2(30 CHAR),
  supplier_site            VARCHAR2(60 CHAR),
  active                   CHAR(1)            DEFAULT 'Y' NOT NULL,
  synced_at                TIMESTAMP WITH TIME ZONE NOT NULL,
  CONSTRAINT eh_employees_pk PRIMARY KEY (person_id),
  CONSTRAINT eh_employees_number_uk UNIQUE (person_number),
  CONSTRAINT eh_employees_bu_ck CHECK (business_unit IN ('AAP','PKG','APP','IPP','FPP')),
  CONSTRAINT eh_employees_payee_ck CHECK (payee_ok IN ('Y','N')),
  CONSTRAINT eh_employees_active_ck CHECK (active IN ('Y','N'))
);
CREATE INDEX eh_employees_supervisor_ix ON eh_employees (supervisor_id);

CREATE TABLE eh_coa_values (
  segment      VARCHAR2(20 CHAR)  NOT NULL,
  value        VARCHAR2(30 CHAR)  NOT NULL,
  description  VARCHAR2(240 CHAR),
  enabled      CHAR(1)            DEFAULT 'Y' NOT NULL,
  start_date   DATE,
  end_date     DATE,
  synced_at    TIMESTAMP WITH TIME ZONE NOT NULL,
  CONSTRAINT eh_coa_values_pk PRIMARY KEY (segment, value),
  CONSTRAINT eh_coa_values_segment_ck CHECK (segment IN ('COMPANY','LOCATION','COST_CENTER','ACCOUNT','SEGMENT5','SEGMENT6')),
  CONSTRAINT eh_coa_values_enabled_ck CHECK (enabled IN ('Y','N'))
);

CREATE TABLE eh_business_trips (
  trip_id          NUMBER(18)         NOT NULL,
  person_id        NUMBER(18)         NOT NULL,
  absence_type     VARCHAR2(80 CHAR)  NOT NULL,
  start_date       DATE               NOT NULL,
  end_date         DATE               NOT NULL,
  days             NUMBER(5,1)        NOT NULL,
  destination      VARCHAR2(240 CHAR),  -- D-46: leave-request field TRIP_DESTINATION_FIELD
  approval_status  VARCHAR2(30 CHAR)  NOT NULL,
  synced_at        TIMESTAMP WITH TIME ZONE NOT NULL,
  CONSTRAINT eh_business_trips_pk PRIMARY KEY (trip_id)
);
CREATE INDEX eh_business_trips_person_ix ON eh_business_trips (person_id, start_date);

CREATE TABLE eh_quick_pays (
  quick_pay_id       NUMBER             GENERATED ALWAYS AS IDENTITY,
  payroll_action_id  NUMBER(18)         NOT NULL,
  run_result_id      NUMBER(18)         NOT NULL,
  person_id          NUMBER(18)         NOT NULL,
  element_name       VARCHAR2(240 CHAR) NOT NULL,
  amount_sar         NUMBER(14,2)       NOT NULL,
  effective_date     DATE               NOT NULL,
  business_unit      VARCHAR2(10 CHAR)  NOT NULL,
  synced_at          TIMESTAMP WITH TIME ZONE NOT NULL,
  CONSTRAINT eh_quick_pays_pk PRIMARY KEY (quick_pay_id),
  CONSTRAINT eh_quick_pays_fusion_uk UNIQUE (payroll_action_id, run_result_id),  -- FR-QP-04
  CONSTRAINT eh_quick_pays_bu_ck CHECK (business_unit IN ('AAP','PKG','APP','IPP','FPP'))
);
CREATE INDEX eh_quick_pays_person_ix ON eh_quick_pays (person_id);

CREATE TABLE eh_rates (
  from_ccy   VARCHAR2(3 CHAR)  NOT NULL,
  to_ccy     VARCHAR2(3 CHAR)  NOT NULL,
  rate_type  VARCHAR2(30 CHAR) NOT NULL,
  rate_date  DATE              NOT NULL,
  rate       NUMBER(18,8)      NOT NULL,
  synced_at  TIMESTAMP WITH TIME ZONE NOT NULL,
  CONSTRAINT eh_rates_pk PRIMARY KEY (from_ccy, to_ccy, rate_type, rate_date),
  CONSTRAINT eh_rates_positive_ck CHECK (rate > 0)
);
CREATE INDEX eh_rates_date_ix ON eh_rates (rate_type, rate_date);

-- ─── 2. Setup ──────────────────────────────────────────────────────────────────

CREATE TABLE eh_role_assignments (
  assignment_id  NUMBER            GENERATED ALWAYS AS IDENTITY,
  person_id      NUMBER(18)        NOT NULL,
  role_code      VARCHAR2(30 CHAR) NOT NULL,
  business_unit  VARCHAR2(10 CHAR),  -- NULL = all business units
  is_backup      CHAR(1)           DEFAULT 'N' NOT NULL,
  start_date     DATE              NOT NULL,
  end_date       DATE,
  created_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by     NUMBER(18),
  updated_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by     NUMBER(18),
  version        NUMBER            DEFAULT 1 NOT NULL,
  CONSTRAINT eh_role_assignments_pk PRIMARY KEY (assignment_id),
  CONSTRAINT eh_role_assignments_uk UNIQUE (person_id, role_code, business_unit),
  CONSTRAINT eh_role_assignments_person_fk FOREIGN KEY (person_id) REFERENCES eh_employees (person_id),
  -- Approval-step roles only; function roles are EXPENSE_HUB permissions (007, 2026-12-16).
  CONSTRAINT eh_role_assignments_role_ck CHECK (role_code IN ('APPROVER_HR','APPROVER_FIN_MGR','APPROVER_CEO','ACCOUNTANT')),
  CONSTRAINT eh_role_assignments_bu_ck CHECK (business_unit IN ('AAP','PKG','APP','IPP','FPP')),
  CONSTRAINT eh_role_assignments_backup_ck CHECK (is_backup IN ('Y','N'))
);
CREATE INDEX eh_role_assignments_role_ix ON eh_role_assignments (role_code, business_unit);

-- The business units a user's EXPENSE_HUB permissions (Security Administration) cover.
CREATE TABLE eh_user_bu_scope (
  scope_id       NUMBER            GENERATED ALWAYS AS IDENTITY,
  person_id      NUMBER(18)        NOT NULL,
  business_unit  VARCHAR2(10 CHAR),  -- NULL = all business units
  created_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by     NUMBER(18),
  updated_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by     NUMBER(18),
  version        NUMBER            DEFAULT 1 NOT NULL,
  CONSTRAINT eh_user_bu_scope_pk PRIMARY KEY (scope_id),
  CONSTRAINT eh_user_bu_scope_uk UNIQUE (person_id, business_unit),
  CONSTRAINT eh_user_bu_scope_person_fk FOREIGN KEY (person_id) REFERENCES eh_employees (person_id),
  CONSTRAINT eh_user_bu_scope_bu_ck CHECK (business_unit IN ('AAP','PKG','APP','IPP','FPP'))
);

CREATE TABLE eh_expense_types (
  type_id            NUMBER            GENERATED ALWAYS AS IDENTITY,
  type_code          VARCHAR2(30 CHAR) NOT NULL,
  name               VARCHAR2(80 CHAR) NOT NULL,
  name_ar            VARCHAR2(80 CHAR),
  category           VARCHAR2(30 CHAR) NOT NULL,
  natural_account    VARCHAR2(30 CHAR) NOT NULL,
  default_limit_sar  NUMBER(14,2),
  limit_action       VARCHAR2(5 CHAR)  DEFAULT 'WARN' NOT NULL,
  receipt_over_sar   NUMBER(14,2),  -- 0 = always, NULL = never
  justification_req  CHAR(1)           DEFAULT 'N' NOT NULL,
  attendees_req      CHAR(1)           DEFAULT 'N' NOT NULL,
  vat_eligible       CHAR(1)           DEFAULT 'N' NOT NULL,
  unit               VARCHAR2(10 CHAR),
  unit_rate_sar      NUMBER(14,4),
  icon               VARCHAR2(40 CHAR) NOT NULL,
  sort_order         NUMBER            DEFAULT 0 NOT NULL,
  is_placeholder     CHAR(1)           DEFAULT 'Y' NOT NULL,  -- OQ-32
  active             CHAR(1)           DEFAULT 'Y' NOT NULL,
  created_at         TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by         NUMBER(18),
  updated_at         TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by         NUMBER(18),
  version            NUMBER            DEFAULT 1 NOT NULL,
  CONSTRAINT eh_expense_types_pk PRIMARY KEY (type_id),
  CONSTRAINT eh_expense_types_code_uk UNIQUE (type_code),
  CONSTRAINT eh_expense_types_category_ck CHECK (category IN ('STANDARD','MILEAGE')),
  CONSTRAINT eh_expense_types_action_ck CHECK (limit_action IN ('WARN','BLOCK')),
  CONSTRAINT eh_expense_types_unit_ck CHECK (unit IN ('KM')),
  CONSTRAINT eh_expense_types_flags_ck CHECK (
    justification_req IN ('Y','N') AND attendees_req IN ('Y','N') AND vat_eligible IN ('Y','N')
    AND is_placeholder IN ('Y','N') AND active IN ('Y','N'))
);

CREATE TABLE eh_system_options (
  option_key     VARCHAR2(60 CHAR)  NOT NULL,
  business_unit  VARCHAR2(10 CHAR)  DEFAULT '*' NOT NULL,  -- '*' = all business units
  option_value   VARCHAR2(400 CHAR),
  value_type     VARCHAR2(10 CHAR)  NOT NULL,
  description    VARCHAR2(400 CHAR),
  created_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by     NUMBER(18),
  updated_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by     NUMBER(18),
  version        NUMBER             DEFAULT 1 NOT NULL,
  CONSTRAINT eh_system_options_pk PRIMARY KEY (option_key, business_unit),
  CONSTRAINT eh_system_options_type_ck CHECK (value_type IN ('NUMBER','STRING','BOOL','JSON')),
  CONSTRAINT eh_system_options_bu_ck CHECK (business_unit IN ('*','AAP','PKG','APP','IPP','FPP'))
);

CREATE TABLE eh_approval_rules (
  rule_id               NUMBER            GENERATED ALWAYS AS IDENTITY,
  chain_code            VARCHAR2(20 CHAR) DEFAULT 'STANDARD' NOT NULL,  -- D-37
  seq                   NUMBER            NOT NULL,
  step_name             VARCHAR2(60 CHAR) NOT NULL,
  approver_source       VARCHAR2(20 CHAR) NOT NULL,
  role_code             VARCHAR2(30 CHAR),
  condition_type        VARCHAR2(20 CHAR) DEFAULT 'ALWAYS' NOT NULL,
  condition_amount_sar  NUMBER(14,2),  -- NULL with TOTAL_GT = option CEO_THRESHOLD_SAR
  is_audit_step         CHAR(1)           DEFAULT 'N' NOT NULL,
  active                CHAR(1)           DEFAULT 'Y' NOT NULL,
  created_at            TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by            NUMBER(18),
  updated_at            TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by            NUMBER(18),
  version               NUMBER            DEFAULT 1 NOT NULL,
  CONSTRAINT eh_approval_rules_pk PRIMARY KEY (rule_id),
  CONSTRAINT eh_approval_rules_seq_uk UNIQUE (chain_code, seq),
  CONSTRAINT eh_approval_rules_chain_ck CHECK (chain_code IN ('STANDARD','CEO_CLAIMANT')),
  CONSTRAINT eh_approval_rules_source_ck CHECK (approver_source IN ('SUPERVISOR','SUPERVISOR_HIERARCHY','ROLE')),
  CONSTRAINT eh_approval_rules_cond_ck CHECK (condition_type IN ('ALWAYS','TOTAL_GT')),
  CONSTRAINT eh_approval_rules_role_ck CHECK (
    (approver_source = 'ROLE' AND role_code IS NOT NULL) OR (approver_source IN ('SUPERVISOR','SUPERVISOR_HIERARCHY') AND role_code IS NULL)),
  CONSTRAINT eh_approval_rules_flags_ck CHECK (is_audit_step IN ('Y','N') AND active IN ('Y','N'))
);

CREATE TABLE eh_audit_rules (
  rule_code     VARCHAR2(30 CHAR) NOT NULL,
  param_number  NUMBER(14,2),
  active        CHAR(1)           DEFAULT 'Y' NOT NULL,
  created_at    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by    NUMBER(18),
  updated_at    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by    NUMBER(18),
  version       NUMBER            DEFAULT 1 NOT NULL,
  CONSTRAINT eh_audit_rules_pk PRIMARY KEY (rule_code),
  CONSTRAINT eh_audit_rules_code_ck CHECK (rule_code IN ('ANY_WARNING','MISSING_RECEIPT','TOTAL_GT','RANDOM_PCT','DUPLICATE')),
  CONSTRAINT eh_audit_rules_active_ck CHECK (active IN ('Y','N'))
);

CREATE TABLE eh_delegations (
  delegation_id   NUMBER     GENERATED ALWAYS AS IDENTITY,
  from_person_id  NUMBER(18) NOT NULL,
  to_person_id    NUMBER(18) NOT NULL,
  start_date      DATE       NOT NULL,
  end_date        DATE       NOT NULL,
  active          CHAR(1)    DEFAULT 'Y' NOT NULL,
  created_at      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by      NUMBER(18),
  updated_at      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by      NUMBER(18),
  version         NUMBER     DEFAULT 1 NOT NULL,
  CONSTRAINT eh_delegations_pk PRIMARY KEY (delegation_id),
  CONSTRAINT eh_delegations_self_ck CHECK (from_person_id <> to_person_id),
  CONSTRAINT eh_delegations_dates_ck CHECK (start_date <= end_date),
  CONSTRAINT eh_delegations_active_ck CHECK (active IN ('Y','N'))
);
CREATE INDEX eh_delegations_from_ix ON eh_delegations (from_person_id, start_date);

-- ─── 3. Reports, expenses, receipts, approvals, audit ──────────────────────────

CREATE TABLE eh_reports (
  report_id            NUMBER              GENERATED ALWAYS AS IDENTITY,
  report_number        VARCHAR2(30 CHAR),  -- EH-IPP-2026-000123, assigned at first submit (OQ-19)
  person_id            NUMBER(18)          NOT NULL,
  business_unit        VARCHAR2(10 CHAR)   NOT NULL,
  purpose              VARCHAR2(500 CHAR)  NOT NULL,
  report_date          DATE                NOT NULL,
  status               VARCHAR2(30 CHAR)   DEFAULT 'DRAFT' NOT NULL,
  info_requested       CHAR(1)             DEFAULT 'N' NOT NULL,  -- OQ-06
  total_sar            NUMBER(14,2)        DEFAULT 0 NOT NULL,
  cash_sar             NUMBER(14,2)        DEFAULT 0 NOT NULL,
  card_sar             NUMBER(14,2)        DEFAULT 0 NOT NULL,
  vat_sar              NUMBER(14,2)        DEFAULT 0 NOT NULL,
  advance_applied_sar  NUMBER(14,2)        DEFAULT 0 NOT NULL,
  net_payable_sar      NUMBER(14,2)        DEFAULT 0 NOT NULL,
  audit_selected       CHAR(1)             DEFAULT 'N' NOT NULL,
  submitted_at         TIMESTAMP WITH TIME ZONE,
  approved_at          TIMESTAMP WITH TIME ZONE,
  released_at          TIMESTAMP WITH TIME ZONE,
  fusion_invoice_id    NUMBER(18),
  fusion_invoice_num   VARCHAR2(50 CHAR),
  fusion_status        VARCHAR2(30 CHAR),
  payment_ref          VARCHAR2(50 CHAR),
  paid_at              TIMESTAMP WITH TIME ZONE,
  sync_error           VARCHAR2(1000 CHAR),
  source               VARCHAR2(15 CHAR)   DEFAULT 'APP' NOT NULL,
  created_at           TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by           NUMBER(18),
  updated_at           TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by           NUMBER(18),
  version              NUMBER              DEFAULT 1 NOT NULL,
  CONSTRAINT eh_reports_pk PRIMARY KEY (report_id),
  CONSTRAINT eh_reports_number_uk UNIQUE (report_number),
  CONSTRAINT eh_reports_invoice_num_uk UNIQUE (fusion_invoice_num),               -- DB-07
  CONSTRAINT eh_reports_person_fk FOREIGN KEY (person_id) REFERENCES eh_employees (person_id),
  CONSTRAINT eh_reports_status_ck CHECK (status IN ('DRAFT','PENDING_APPROVAL','PENDING_AUDIT','READY_FOR_PAYMENT','INVOICED','PAID','REJECTED','SETTLED')),
  CONSTRAINT eh_reports_bu_ck CHECK (business_unit IN ('AAP','PKG','APP','IPP','FPP')),
  CONSTRAINT eh_reports_source_ck CHECK (source IN ('APP','MIGRATION')),
  CONSTRAINT eh_reports_flags_ck CHECK (info_requested IN ('Y','N') AND audit_selected IN ('Y','N')),
  CONSTRAINT eh_reports_net_ck CHECK (net_payable_sar >= 0)
);
CREATE INDEX eh_reports_person_status_ix ON eh_reports (person_id, status);
CREATE INDEX eh_reports_status_bu_ix ON eh_reports (status, business_unit);

CREATE TABLE eh_expenses (
  expense_id           NUMBER              GENERATED ALWAYS AS IDENTITY,
  person_id            NUMBER(18)          NOT NULL,
  report_id            NUMBER,  -- NULL = unreported
  line_no              NUMBER,
  expense_date         DATE                NOT NULL,
  type_id              NUMBER              NOT NULL,
  merchant             VARCHAR2(240 CHAR),
  description          VARCHAR2(500 CHAR),
  attendees            VARCHAR2(500 CHAR),
  justification        VARCHAR2(1000 CHAR),
  quantity             NUMBER(10,2),
  unit_rate_sar        NUMBER(14,4),
  amount               NUMBER(14,2)        NOT NULL,
  currency             VARCHAR2(3 CHAR)    NOT NULL,
  fx_rate              NUMBER(18,8)        DEFAULT 1 NOT NULL,
  fx_rate_date         DATE,
  amount_sar           NUMBER(14,2)        NOT NULL,
  vat_sar              NUMBER(14,2)        DEFAULT 0 NOT NULL,
  net_sar              NUMBER(14,2)        NOT NULL,
  approved_amount_sar  NUMBER(14,2)        NOT NULL,
  adjustment_reason    VARCHAR2(500 CHAR),
  tax_invoice          CHAR(1)             DEFAULT 'N' NOT NULL,
  receipt_required     CHAR(1)             DEFAULT 'N' NOT NULL,
  receipt_attached     CHAR(1)             DEFAULT 'N' NOT NULL,
  charge_account       VARCHAR2(60 CHAR)   NOT NULL,
  cost_center          VARCHAR2(30 CHAR),
  trip_id              NUMBER(18),  -- no FK: trips can disappear from the extract
  quick_pay_id         NUMBER,  -- reference only
  source               VARCHAR2(10 CHAR)   DEFAULT 'CASH' NOT NULL,
  card_txn_id          NUMBER,
  receipt_hash         VARCHAR2(64 CHAR),
  policy_level         VARCHAR2(5 CHAR)    DEFAULT 'PASS' NOT NULL,
  created_at           TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by           NUMBER(18),
  updated_at           TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by           NUMBER(18),
  version              NUMBER              DEFAULT 1 NOT NULL,
  CONSTRAINT eh_expenses_pk PRIMARY KEY (expense_id),
  CONSTRAINT eh_expenses_person_fk FOREIGN KEY (person_id) REFERENCES eh_employees (person_id),
  CONSTRAINT eh_expenses_report_fk FOREIGN KEY (report_id) REFERENCES eh_reports (report_id),
  CONSTRAINT eh_expenses_type_fk FOREIGN KEY (type_id) REFERENCES eh_expense_types (type_id),
  CONSTRAINT eh_expenses_source_ck CHECK (source IN ('CASH','CARD')),
  CONSTRAINT eh_expenses_policy_ck CHECK (policy_level IN ('PASS','WARN','BLOCK')),
  CONSTRAINT eh_expenses_approved_ck CHECK (approved_amount_sar BETWEEN 0 AND amount_sar),
  CONSTRAINT eh_expenses_flags_ck CHECK (
    tax_invoice IN ('Y','N') AND receipt_required IN ('Y','N') AND receipt_attached IN ('Y','N'))
);
CREATE INDEX eh_expenses_person_report_ix ON eh_expenses (person_id, report_id);
CREATE INDEX eh_expenses_report_ix ON eh_expenses (report_id);
CREATE INDEX eh_expenses_type_ix ON eh_expenses (type_id);
-- Possible duplicates (D-23).
CREATE INDEX eh_expenses_dup_ix ON eh_expenses (person_id, expense_date, amount_sar);
CREATE INDEX eh_expenses_hash_ix ON eh_expenses (receipt_hash);

CREATE TABLE eh_policy_violations (
  violation_id     NUMBER             GENERATED ALWAYS AS IDENTITY,
  expense_id       NUMBER             NOT NULL,
  rule_code        VARCHAR2(40 CHAR)  NOT NULL,
  violation_level  VARCHAR2(5 CHAR)   NOT NULL,
  message          VARCHAR2(500 CHAR) NOT NULL,
  created_at       TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT eh_policy_violations_pk PRIMARY KEY (violation_id),
  CONSTRAINT eh_violations_expense_fk FOREIGN KEY (expense_id) REFERENCES eh_expenses (expense_id) ON DELETE CASCADE,
  CONSTRAINT eh_violations_level_ck CHECK (violation_level IN ('WARN','BLOCK'))
);
CREATE INDEX eh_violations_expense_ix ON eh_policy_violations (expense_id);

CREATE TABLE eh_receipts (
  receipt_id           NUMBER              GENERATED ALWAYS AS IDENTITY,
  expense_id           NUMBER,  -- NULL while just uploaded / email inbox
  person_id            NUMBER(18)          NOT NULL,
  file_path            VARCHAR2(400 CHAR)  NOT NULL,  -- relative to RECEIPTS_DIR (D-18)
  original_name        VARCHAR2(255 CHAR)  NOT NULL,
  mime                 VARCHAR2(60 CHAR)   NOT NULL,
  size_bytes           NUMBER              NOT NULL,
  sha256               VARCHAR2(64 CHAR)   NOT NULL,
  ocr_json             CLOB,
  qr_json              CLOB,
  qr_valid             CHAR(1),
  qr_errors            VARCHAR2(1000 CHAR),
  verified_by_auditor  CHAR(1)             DEFAULT 'N' NOT NULL,
  source               VARCHAR2(10 CHAR)   DEFAULT 'UPLOAD' NOT NULL,
  created_at           TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by           NUMBER(18),
  updated_at           TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by           NUMBER(18),
  version              NUMBER              DEFAULT 1 NOT NULL,
  CONSTRAINT eh_receipts_pk PRIMARY KEY (receipt_id),
  CONSTRAINT eh_receipts_expense_fk FOREIGN KEY (expense_id) REFERENCES eh_expenses (expense_id) ON DELETE SET NULL,
  CONSTRAINT eh_receipts_source_ck CHECK (source IN ('UPLOAD','EMAIL','MIGRATION')),
  CONSTRAINT eh_receipts_flags_ck CHECK (qr_valid IN ('Y','N') AND verified_by_auditor IN ('Y','N')),
  CONSTRAINT eh_receipts_ocr_json_ck CHECK (ocr_json IS JSON),
  CONSTRAINT eh_receipts_qr_json_ck CHECK (qr_json IS JSON)
);
CREATE INDEX eh_receipts_expense_ix ON eh_receipts (expense_id);
CREATE INDEX eh_receipts_person_ix ON eh_receipts (person_id, expense_id);
CREATE INDEX eh_receipts_sha256_ix ON eh_receipts (sha256);

CREATE TABLE eh_approval_steps (
  step_id            NUMBER              GENERATED ALWAYS AS IDENTITY,
  report_id          NUMBER              NOT NULL,
  seq                NUMBER              NOT NULL,
  step_name          VARCHAR2(60 CHAR)   NOT NULL,
  rule_id            NUMBER,
  is_audit_step      CHAR(1)             DEFAULT 'N' NOT NULL,
  assigned_to        NUMBER(18)          NOT NULL,
  original_assignee  NUMBER(18),
  status             VARCHAR2(20 CHAR)   DEFAULT 'WAITING' NOT NULL,
  acted_by           NUMBER(18),
  acted_at           TIMESTAMP WITH TIME ZONE,
  comment_text       VARCHAR2(1000 CHAR),
  pending_since      TIMESTAMP WITH TIME ZONE,
  reminded_at        TIMESTAMP WITH TIME ZONE,
  escalated_at       TIMESTAMP WITH TIME ZONE,
  cycle_no           NUMBER              DEFAULT 1 NOT NULL,
  created_at         TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by         NUMBER(18),
  updated_at         TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by         NUMBER(18),
  version            NUMBER              DEFAULT 1 NOT NULL,
  CONSTRAINT eh_approval_steps_pk PRIMARY KEY (step_id),
  CONSTRAINT eh_approval_steps_seq_uk UNIQUE (report_id, cycle_no, seq),
  CONSTRAINT eh_approval_steps_report_fk FOREIGN KEY (report_id) REFERENCES eh_reports (report_id),
  CONSTRAINT eh_approval_steps_status_ck CHECK (status IN ('WAITING','PENDING','APPROVED','REJECTED','SKIPPED','CANCELLED')),
  CONSTRAINT eh_approval_steps_audit_ck CHECK (is_audit_step IN ('Y','N')),
  CONSTRAINT eh_approval_steps_reason_ck CHECK (status <> 'REJECTED' OR comment_text IS NOT NULL)  -- FR-APR-04
);
CREATE INDEX eh_approval_steps_assignee_ix ON eh_approval_steps (assigned_to, status);

CREATE TABLE eh_audit (
  audit_id    NUMBER              GENERATED ALWAYS AS IDENTITY,
  report_id   NUMBER              NOT NULL,
  reasons     CLOB,  -- matched audit rule codes
  auditor_id  NUMBER(18),
  outcome     VARCHAR2(20 CHAR),
  notes       VARCHAR2(1000 CHAR),
  acted_at    TIMESTAMP WITH TIME ZONE,
  created_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by  NUMBER(18),
  updated_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by  NUMBER(18),
  version     NUMBER              DEFAULT 1 NOT NULL,
  CONSTRAINT eh_audit_pk PRIMARY KEY (audit_id),
  CONSTRAINT eh_audit_report_uk UNIQUE (report_id),
  CONSTRAINT eh_audit_report_fk FOREIGN KEY (report_id) REFERENCES eh_reports (report_id),
  CONSTRAINT eh_audit_outcome_ck CHECK (outcome IN ('RELEASED','REJECTED')),
  CONSTRAINT eh_audit_reasons_ck CHECK (reasons IS JSON)
);

-- ─── 4. Quick Pay invoices, advances, card transactions ────────────────────────

CREATE TABLE eh_quick_pay_invoices (
  qp_invoice_id      NUMBER              GENERATED ALWAYS AS IDENTITY,
  quick_pay_id       NUMBER              NOT NULL,
  status             VARCHAR2(20 CHAR)   NOT NULL,
  invoice_number     VARCHAR2(50 CHAR),  -- QP-IPP-2026-000001 (OQ-19)
  fusion_invoice_id  NUMBER(18),
  fusion_status      VARCHAR2(30 CHAR),  -- validation / payment status as last seen (INT-09)
  payment_ref        VARCHAR2(50 CHAR),
  paid_at            TIMESTAMP WITH TIME ZONE,
  sync_error         VARCHAR2(1000 CHAR),  -- last INT-08/09 error
  excluded_reason    VARCHAR2(500 CHAR),
  requested_by       NUMBER(18),
  created_at         TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by         NUMBER(18),
  updated_at         TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by         NUMBER(18),
  version            NUMBER              DEFAULT 1 NOT NULL,
  CONSTRAINT eh_quick_pay_invoices_pk PRIMARY KEY (qp_invoice_id),
  CONSTRAINT eh_qp_invoices_qp_uk UNIQUE (quick_pay_id),                -- DB-09
  CONSTRAINT eh_qp_invoices_number_uk UNIQUE (invoice_number),
  CONSTRAINT eh_qp_invoices_qp_fk FOREIGN KEY (quick_pay_id) REFERENCES eh_quick_pays (quick_pay_id),
  CONSTRAINT eh_qp_invoices_status_ck CHECK (status IN ('INVOICE_REQUESTED','INVOICED','PAID','EXCLUDED','ERROR')),
  CONSTRAINT eh_qp_invoices_reason_ck CHECK (status <> 'EXCLUDED' OR excluded_reason IS NOT NULL)
);

CREATE TABLE eh_advances (
  advance_id      NUMBER             GENERATED ALWAYS AS IDENTITY,
  advance_number  VARCHAR2(30 CHAR),
  person_id       NUMBER(18)         NOT NULL,
  business_unit   VARCHAR2(10 CHAR)  NOT NULL,
  purpose         VARCHAR2(500 CHAR) NOT NULL,
  amount_sar      NUMBER(14,2)       NOT NULL,
  applied_sar     NUMBER(14,2)       DEFAULT 0 NOT NULL,
  refunded_sar    NUMBER(14,2)       DEFAULT 0 NOT NULL,
  status          VARCHAR2(30 CHAR)  DEFAULT 'PENDING_APPROVAL' NOT NULL,
  approver_id     NUMBER(18),
  approved_at     TIMESTAMP WITH TIME ZONE,
  disbursed_by    NUMBER(18),
  disbursed_at    TIMESTAMP WITH TIME ZONE,
  voucher_no      VARCHAR2(50 CHAR),
  fusion_ref      VARCHAR2(50 CHAR),
  created_at      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by      NUMBER(18),
  updated_at      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by      NUMBER(18),
  version         NUMBER             DEFAULT 1 NOT NULL,
  CONSTRAINT eh_advances_pk PRIMARY KEY (advance_id),
  CONSTRAINT eh_advances_number_uk UNIQUE (advance_number),
  CONSTRAINT eh_advances_person_fk FOREIGN KEY (person_id) REFERENCES eh_employees (person_id),
  CONSTRAINT eh_advances_status_ck CHECK (status IN ('PENDING_APPROVAL','APPROVED','DISBURSED','PARTIALLY_APPLIED','FULLY_APPLIED','REJECTED','REFUNDED')),
  CONSTRAINT eh_advances_amount_ck CHECK (amount_sar > 0),
  CONSTRAINT eh_advances_balance_ck CHECK (applied_sar + refunded_sar <= amount_sar)   -- DB-08
);
CREATE INDEX eh_advances_person_ix ON eh_advances (person_id, status);

CREATE TABLE eh_advance_applications (
  application_id  NUMBER       GENERATED ALWAYS AS IDENTITY,
  advance_id      NUMBER       NOT NULL,
  report_id       NUMBER       NOT NULL,
  amount_sar      NUMBER(14,2) NOT NULL,
  applied_at      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT eh_advance_applications_pk PRIMARY KEY (application_id),
  CONSTRAINT eh_adv_app_advance_fk FOREIGN KEY (advance_id) REFERENCES eh_advances (advance_id),
  CONSTRAINT eh_adv_app_report_fk FOREIGN KEY (report_id) REFERENCES eh_reports (report_id),
  CONSTRAINT eh_adv_app_amount_ck CHECK (amount_sar > 0)
);
CREATE INDEX eh_adv_app_advance_ix ON eh_advance_applications (advance_id);
CREATE INDEX eh_adv_app_report_ix ON eh_advance_applications (report_id);

-- Phase 3. Never store full card numbers.
CREATE TABLE eh_card_transactions (
  txn_id        NUMBER             GENERATED ALWAYS AS IDENTITY,
  card_last4    VARCHAR2(4 CHAR)   NOT NULL,
  person_id     NUMBER(18),
  txn_date      DATE               NOT NULL,
  posting_date  DATE,
  merchant      VARCHAR2(240 CHAR) NOT NULL,
  mcc           VARCHAR2(10 CHAR),
  amount        NUMBER(14,2)       NOT NULL,
  currency      VARCHAR2(3 CHAR)   NOT NULL,
  amount_sar    NUMBER(14,2)       NOT NULL,
  status        VARCHAR2(20 CHAR)  DEFAULT 'UNMATCHED' NOT NULL,
  file_name     VARCHAR2(255 CHAR) NOT NULL,
  file_line     NUMBER             NOT NULL,
  CONSTRAINT eh_card_transactions_pk PRIMARY KEY (txn_id),
  CONSTRAINT eh_card_txn_file_uk UNIQUE (file_name, file_line),
  CONSTRAINT eh_card_txn_status_ck CHECK (status IN ('UNMATCHED','MATCHED','ITEMIZED')),
  CONSTRAINT eh_card_txn_last4_ck CHECK (REGEXP_LIKE(card_last4, '^[0-9]{4}$'))
);
CREATE INDEX eh_card_txn_person_ix ON eh_card_transactions (person_id, status);

-- ─── 5. History, integration log, jobs, mail outbox, numbers, locks ────────────

CREATE TABLE eh_report_history (            -- append-only (DB-05)
  history_id   NUMBER            GENERATED ALWAYS AS IDENTITY,
  entity_type  VARCHAR2(20 CHAR) NOT NULL,
  entity_id    NUMBER            NOT NULL,
  event_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  actor_id     NUMBER(18),  -- NULL = system
  action       VARCHAR2(40 CHAR) NOT NULL,
  from_status  VARCHAR2(30 CHAR),
  to_status    VARCHAR2(30 CHAR),
  detail       CLOB,
  CONSTRAINT eh_report_history_pk PRIMARY KEY (history_id),
  CONSTRAINT eh_report_history_type_ck CHECK (entity_type IN ('REPORT','EXPENSE','ADVANCE','QUICK_PAY')),
  CONSTRAINT eh_report_history_detail_ck CHECK (detail IS JSON)
);
CREATE INDEX eh_report_history_entity_ix ON eh_report_history (entity_type, entity_id, history_id);

CREATE TABLE eh_setup_history (             -- append-only (DB-05, FR-SET-05)
  id          NUMBER             GENERATED ALWAYS AS IDENTITY,
  table_name  VARCHAR2(60 CHAR)  NOT NULL,
  row_key     VARCHAR2(200 CHAR) NOT NULL,
  event_at    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  actor_id    NUMBER(18),
  old_json    CLOB,
  new_json    CLOB,
  CONSTRAINT eh_setup_history_pk PRIMARY KEY (id),
  CONSTRAINT eh_setup_history_old_json_ck CHECK (old_json IS JSON),
  CONSTRAINT eh_setup_history_new_json_ck CHECK (new_json IS JSON)
);
CREATE INDEX eh_setup_history_table_ix ON eh_setup_history (table_name, id);

CREATE TABLE eh_integration_log (
  log_id          NUMBER              GENERATED ALWAYS AS IDENTITY,
  interface_code  VARCHAR2(10 CHAR)   NOT NULL,
  direction       VARCHAR2(3 CHAR)    NOT NULL,
  ref_type        VARCHAR2(30 CHAR),
  ref_id          VARCHAR2(60 CHAR),
  http_method     VARCHAR2(10 CHAR),
  url             VARCHAR2(1000 CHAR),
  request         CLOB,  -- secrets stripped
  response        CLOB,  -- truncated to 32 KB
  http_status     NUMBER(3),
  status          VARCHAR2(10 CHAR)   NOT NULL,
  retries         NUMBER              DEFAULT 0 NOT NULL,
  duration_ms     NUMBER,
  event_at        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT eh_integration_log_pk PRIMARY KEY (log_id),
  CONSTRAINT eh_integration_log_interface_ck CHECK (interface_code IN ('INT-01','INT-02','INT-03','INT-04','INT-05a','INT-05b','INT-06','INT-07','INT-08','INT-09')),
  CONSTRAINT eh_integration_log_dir_ck CHECK (direction IN ('IN','OUT')),
  CONSTRAINT eh_integration_log_status_ck CHECK (status IN ('OK','ERROR','RETRYING')),
  CONSTRAINT eh_integration_log_request_ck CHECK (request IS JSON)
);
CREATE INDEX eh_integration_log_if_ix ON eh_integration_log (interface_code, log_id);
CREATE INDEX eh_integration_log_st_ix ON eh_integration_log (status, log_id);

CREATE TABLE eh_job_runs (
  run_id        NUMBER              GENERATED ALWAYS AS IDENTITY,
  job_name      VARCHAR2(60 CHAR)   NOT NULL,
  started_at    TIMESTAMP WITH TIME ZONE NOT NULL,
  ended_at      TIMESTAMP WITH TIME ZONE,
  status        VARCHAR2(10 CHAR)   NOT NULL,
  rows_read     NUMBER,
  rows_changed  NUMBER,
  error_text    VARCHAR2(4000 CHAR),
  CONSTRAINT eh_job_runs_pk PRIMARY KEY (run_id),
  CONSTRAINT eh_job_runs_status_ck CHECK (status IN ('RUNNING','OK','ERROR','SKIPPED'))
);
CREATE INDEX eh_job_runs_job_ix ON eh_job_runs (job_name, run_id);

CREATE TABLE eh_notifications (             -- outbox (FR-NTF-01)
  notification_id  NUMBER              GENERATED ALWAYS AS IDENTITY,
  channel          VARCHAR2(10 CHAR)   NOT NULL,
  recipient_id     NUMBER(18)          NOT NULL,
  template_code    VARCHAR2(60 CHAR)   NOT NULL,
  payload          CLOB,
  status           VARCHAR2(10 CHAR)   DEFAULT 'QUEUED' NOT NULL,
  attempts         NUMBER              DEFAULT 0 NOT NULL,
  sent_at          TIMESTAMP WITH TIME ZONE,
  error_text       VARCHAR2(1000 CHAR),
  created_at       TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT eh_notifications_pk PRIMARY KEY (notification_id),
  CONSTRAINT eh_notifications_channel_ck CHECK (channel IN ('EMAIL','TEAMS','WHATSAPP')),
  CONSTRAINT eh_notifications_status_ck CHECK (status IN ('QUEUED','SENT','FAILED')),
  CONSTRAINT eh_notifications_payload_ck CHECK (payload IS JSON)
);
CREATE INDEX eh_notifications_status_ix ON eh_notifications (status, notification_id);

-- Gap-free document numbers (OQ-19), e.g. EH-AAP-2026. The row stays locked from the moment a
-- number is taken until the claim commits; a rollback gives the number back.
CREATE TABLE eh_doc_sequences (
  seq_name    VARCHAR2(60 CHAR) NOT NULL,
  last_value  NUMBER            DEFAULT 0 NOT NULL,
  CONSTRAINT eh_doc_sequences_pk PRIMARY KEY (seq_name)
);

-- Named locks for rules no single row can guard: one run per job, one administrator per approval
-- chain, one send per invoice or e-mail. holder / claimed_at are set only by a claim that outlives
-- its transaction (work outside the database); a claim left by a crash expires in the application.
CREATE TABLE eh_locks (
  lock_key    VARCHAR2(100 CHAR) NOT NULL,
  holder      VARCHAR2(40 CHAR),
  claimed_at  TIMESTAMP WITH TIME ZONE,
  CONSTRAINT eh_locks_pk PRIMARY KEY (lock_key),
  CONSTRAINT eh_locks_claim_ck CHECK ((holder IS NULL AND claimed_at IS NULL) OR (holder IS NOT NULL AND claimed_at IS NOT NULL))
);

-- ─── 6. Integrity triggers DB-01…DB-06 (DRD §5, D-24) ─────────────────────────────
-- A second layer under the same rules in server/src/modules/expense-hub/domain/integrity.js.
-- DB-07 / DB-09 are unique keys and DB-08 is a check constraint. The error numbers become API
-- errors in data/oracle/errors.js: -20001…-20004 SOD_VIOLATION, -20005 / -20006 INVALID_STATE.

-- DB-01: the approver of a step is never the claimant.
CREATE OR REPLACE TRIGGER eh_approval_steps_sod_trg
  BEFORE UPDATE OF status ON eh_approval_steps
  FOR EACH ROW
  WHEN (new.status IN ('APPROVED', 'REJECTED'))
DECLARE
  l_claimant eh_reports.person_id%TYPE;
BEGIN
  SELECT person_id INTO l_claimant FROM eh_reports WHERE report_id = :new.report_id;
  IF :new.acted_by IS NULL OR :new.acted_by = l_claimant THEN
    RAISE_APPLICATION_ERROR(-20001, 'SOD: self-approval');
  END IF;
END;
/

-- DB-02: the auditor is never the claimant.
CREATE OR REPLACE TRIGGER eh_audit_sod_trg
  BEFORE INSERT OR UPDATE OF auditor_id, outcome ON eh_audit
  FOR EACH ROW
  WHEN (new.auditor_id IS NOT NULL)
DECLARE
  l_claimant eh_reports.person_id%TYPE;
BEGIN
  SELECT person_id INTO l_claimant FROM eh_reports WHERE report_id = :new.report_id;
  IF :new.auditor_id = l_claimant THEN
    RAISE_APPLICATION_ERROR(-20002, 'SOD: self-audit');
  END IF;
END;
/

-- DB-03: the claimant never changes the audited (approved) amount of their own line. While the
-- line is unreported or on a DRAFT, the approved amount simply follows the claimed one (edits, and
-- the reset at resubmission), so the rule starts when the report leaves DRAFT.
CREATE OR REPLACE TRIGGER eh_expenses_adjust_sod_trg
  BEFORE UPDATE OF approved_amount_sar ON eh_expenses
  FOR EACH ROW
  WHEN (new.approved_amount_sar <> old.approved_amount_sar AND old.report_id IS NOT NULL)
DECLARE
  l_status eh_reports.status%TYPE;
BEGIN
  SELECT status INTO l_status FROM eh_reports WHERE report_id = :old.report_id;
  IF l_status <> 'DRAFT' AND (:new.updated_by IS NULL OR :new.updated_by = :new.person_id) THEN
    RAISE_APPLICATION_ERROR(-20003, 'SOD: claimant cannot adjust own line');
  END IF;
END;
/

-- DB-04: the advance approver and the petty cashier are never the advance owner.
CREATE OR REPLACE TRIGGER eh_advances_sod_trg
  BEFORE INSERT OR UPDATE OF approver_id, disbursed_by ON eh_advances
  FOR EACH ROW
BEGIN
  IF :new.approver_id = :new.person_id OR :new.disbursed_by = :new.person_id THEN
    RAISE_APPLICATION_ERROR(-20004, 'SOD: advance owner cannot approve or disburse');
  END IF;
END;
/

-- DB-05: history is append-only.
CREATE OR REPLACE TRIGGER eh_report_history_ro_trg
  BEFORE UPDATE OR DELETE ON eh_report_history
BEGIN
  RAISE_APPLICATION_ERROR(-20005, 'History is append-only');
END;
/

CREATE OR REPLACE TRIGGER eh_setup_history_ro_trg
  BEFORE UPDATE OR DELETE ON eh_setup_history
BEGIN
  RAISE_APPLICATION_ERROR(-20005, 'History is append-only');
END;
/

-- DB-06: amount / type / date of a line on a non-DRAFT report cannot change; a line cannot be
-- moved onto a non-DRAFT report. Audit adjustments use approved_amount_sar (not listed here).
-- Compared by value: an edit during an information request writes these columns unchanged.
CREATE OR REPLACE TRIGGER eh_expenses_lock_trg
  BEFORE UPDATE OF amount, amount_sar, currency, fx_rate, quantity, type_id, expense_date, report_id
  ON eh_expenses
  FOR EACH ROW
  WHEN (new.amount <> old.amount OR new.amount_sar <> old.amount_sar
        OR new.currency <> old.currency OR new.fx_rate <> old.fx_rate
        OR NVL(new.quantity, -1) <> NVL(old.quantity, -1)
        OR new.type_id <> old.type_id OR new.expense_date <> old.expense_date
        OR NVL(new.report_id, -1) <> NVL(old.report_id, -1))
DECLARE
  l_status eh_reports.status%TYPE;
BEGIN
  IF :old.report_id IS NOT NULL THEN
    SELECT status INTO l_status FROM eh_reports WHERE report_id = :old.report_id;
    IF l_status <> 'DRAFT' THEN
      RAISE_APPLICATION_ERROR(-20006, 'Line is locked: report is ' || l_status);
    END IF;
  END IF;
  IF :new.report_id IS NOT NULL AND (:old.report_id IS NULL OR :new.report_id <> :old.report_id) THEN
    SELECT status INTO l_status FROM eh_reports WHERE report_id = :new.report_id;
    IF l_status <> 'DRAFT' THEN
      RAISE_APPLICATION_ERROR(-20006, 'Cannot add a line to a report in status ' || l_status);
    END IF;
  END IF;
END;
/

-- ─── 7. Grants: only when the owner is not the server's database user ──────────────
-- Replace ZR_APP by ORACLE_USER and set EXPENSE_HUB_DB_SCHEMA to the owner.
-- BEGIN
--   FOR t IN (SELECT table_name FROM user_tables WHERE table_name LIKE 'EH\_%' ESCAPE '\') LOOP
--     EXECUTE IMMEDIATE 'GRANT SELECT, INSERT, UPDATE, DELETE ON ' || t.table_name || ' TO ZR_APP';
--   END LOOP;
-- END;
-- /

-- Verify: npm run db:expense-hub-preflight (tables, columns and triggers), then, while the tables
-- are still empty, node --env-file-if-exists=.env scripts/expense-hub-contract.js --target=TEST
-- (nothing it writes is committed).
