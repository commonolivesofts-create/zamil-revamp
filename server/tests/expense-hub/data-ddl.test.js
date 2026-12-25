// database-changes/20261224_expensehub_tables must stay in step with the code: the same tables as
// the memory store, and CHECK lists equal to the shared constants. Column names are compared in
// data-oracle.test.js.
import {
  ADVANCE_STATUSES,
  APPROVAL_CHAINS,
  ASSIGNABLE_ROLES,
  AUDIT_OUTCOMES,
  AUDIT_RULE_CODES,
  BUSINESS_UNITS,
  CARD_TXN_STATUSES,
  COA_SEGMENTS,
  EXPENSE_CATEGORIES,
  HISTORY_ENTITY_TYPES,
  INTEGRATION_LOG_STATUSES,
  INTERFACE_CODES,
  JOB_RUN_STATUSES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_STATUSES,
  POLICY_LEVELS,
  QUICK_PAY_INVOICE_STATUSES,
  REPORT_STATUSES,
  STEP_STATUSES,
  VIOLATION_LEVELS,
} from '../../src/modules/expense-hub/shared/index.js';

import { describe, expect, it } from './support/spec.js';
import {
  checkList,
  ddlTables,
  foreignKeys,
  indexedColumns,
  migrationSql,
  rollbackSql,
} from './support/ddl.js';
import { ORACLE_ONLY_TABLES, TABLES } from '../../src/modules/expense-hub/data/memory/state.js';

const BUSINESS_UNIT_STORAGE_VALUES = ['AAP', 'PKG', 'APP', 'IPP', 'FPP'];
const MODEL_TABLES = [...Object.values(TABLES), ...ORACLE_ONLY_TABLES].sort();
/** Oracle SQL reserved words (V$RESERVED_WORDS, reserved = 'Y') that could pass for a column. */
const RESERVED = new Set(
  `ACCESS ADD ALL ALTER AND ANY AS ASC AUDIT BETWEEN BY CHAR CHECK CLUSTER COLUMN COLUMN_VALUE
  COMMENT COMPRESS CONNECT CREATE CURRENT DATE DECIMAL DEFAULT DELETE DESC DISTINCT DROP ELSE
  EXCLUSIVE EXISTS FILE FLOAT FOR FROM GRANT GROUP HAVING IDENTIFIED IMMEDIATE IN INCREMENT INDEX
  INITIAL INSERT INTEGER INTERSECT INTO IS LEVEL LIKE LOCK LONG MAXEXTENTS MINUS MLSLABEL MODE
  MODIFY NESTED_TABLE_ID NOAUDIT NOCOMPRESS NOT NOWAIT NULL NUMBER OF OFFLINE ON ONLINE OPTION OR
  ORDER PCTFREE PRIOR PUBLIC RAW RENAME RESOURCE REVOKE ROW ROWID ROWNUM ROWS SELECT SESSION SET
  SHARE SIZE SMALLINT START SUCCESSFUL SYNONYM SYSDATE TABLE THEN TO TRIGGER UID UNION UNIQUE UPDATE
  USER VALIDATE VALUES VARCHAR VARCHAR2 VIEW WHENEVER WHERE WITH`.split(/\s+/),
);

describe('Oracle DDL ↔ model', () => {
  it('creates exactly the tables of the memory store and the Oracle-only ones', () => {
    expect([...ddlTables.keys()].sort()).toEqual(MODEL_TABLES);
  });

  it('has no sign-in table (decision E4)', () => {
    expect(ddlTables.has('EH_USERS')).toBe(false);
    expect(/REFERENCES eh_users/i.test(migrationSql)).toBe(false);
  });

  it('drops every table in the rollback, children before parents', () => {
    const dropped = [...rollbackSql.matchAll(/'(EH_\w+)'/g)].map((m) => m[1]);
    expect([...dropped].sort()).toEqual(MODEL_TABLES);
    for (const { table, parent } of foreignKeys) {
      expect(dropped.indexOf(table) < dropped.indexOf(parent), `${table} → ${parent}`).toBe(true);
    }
  });

  it('uses no reserved word as a column name', () => {
    for (const [table, { columns }] of ddlTables) {
      for (const column of columns.keys()) {
        expect(RESERVED.has(column), `${table}.${column}`).toBe(false);
      }
    }
  });

  it('creates parents first, on existing columns, and indexes every foreign key', () => {
    const order = [...ddlTables.keys()];
    expect(foreignKeys.length).toBeGreaterThan(10);
    for (const { table, column, parent, parentColumn } of foreignKeys) {
      const label = `${table}.${column}`;
      expect(order.indexOf(parent) < order.indexOf(table), label).toBe(true);
      expect(ddlTables.get(table).columns.has(column), label).toBe(true);
      expect(ddlTables.get(parent).columns.has(parentColumn), label).toBe(true);
      expect(
        indexedColumns(table).some((columns) => columns[0] === column),
        `${label} has an index`,
      ).toBe(true);
    }
  });

  it('indexes and keys name existing columns', () => {
    for (const [table, { columns }] of ddlTables) {
      for (const column of indexedColumns(table).flat()) {
        expect(columns.has(column), `${table}.${column}`).toBe(true);
      }
    }
  });

  it.each([
    ['eh_employees_bu_ck', BUSINESS_UNIT_STORAGE_VALUES],
    ['eh_coa_values_segment_ck', COA_SEGMENTS],
    ['eh_role_assignments_role_ck', ASSIGNABLE_ROLES],
    ['eh_expense_types_category_ck', EXPENSE_CATEGORIES],
    ['eh_approval_rules_chain_ck', APPROVAL_CHAINS],
    ['eh_audit_rules_code_ck', AUDIT_RULE_CODES],
    ['eh_reports_status_ck', REPORT_STATUSES],
    ['eh_expenses_policy_ck', POLICY_LEVELS],
    ['eh_violations_level_ck', VIOLATION_LEVELS],
    ['eh_approval_steps_status_ck', STEP_STATUSES],
    ['eh_audit_outcome_ck', AUDIT_OUTCOMES],
    ['eh_qp_invoices_status_ck', QUICK_PAY_INVOICE_STATUSES],
    ['eh_advances_status_ck', ADVANCE_STATUSES],
    ['eh_card_txn_status_ck', CARD_TXN_STATUSES],
    ['eh_report_history_type_ck', HISTORY_ENTITY_TYPES],
    ['eh_integration_log_interface_ck', INTERFACE_CODES],
    ['eh_integration_log_status_ck', INTEGRATION_LOG_STATUSES],
    ['eh_job_runs_status_ck', JOB_RUN_STATUSES],
    ['eh_notifications_channel_ck', NOTIFICATION_CHANNELS],
    ['eh_notifications_status_ck', NOTIFICATION_STATUSES],
  ])('%s matches the shared list', (constraint, values) => {
    expect(checkList(constraint)).toEqual([...values]);
  });

  it('keeps historical BU codes readable in every constrained BU column', () => {
    for (const constraint of [
      'eh_employees_bu_ck',
      'eh_quick_pays_bu_ck',
      'eh_role_assignments_bu_ck',
      'eh_reports_bu_ck',
      'eh_user_bu_scope_bu_ck',
    ]) {
      expect(checkList(constraint)).toEqual(BUSINESS_UNIT_STORAGE_VALUES);
    }
    expect(checkList('eh_system_options_bu_ck')).toEqual(['*', ...BUSINESS_UNIT_STORAGE_VALUES]);
    expect(BUSINESS_UNITS).toEqual(['AAP', 'PKG', 'APP']);
  });

  it('defines the integrity triggers DB-01…DB-06', () => {
    for (const n of ['20001', '20002', '20003', '20004', '20005', '20006']) {
      expect(migrationSql).toContain(`RAISE_APPLICATION_ERROR(-${n}`);
    }
  });
});
