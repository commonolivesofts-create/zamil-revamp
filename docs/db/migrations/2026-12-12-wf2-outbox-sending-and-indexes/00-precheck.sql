-- Precheck: run as XXZP. Read-only.
SELECT SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA') AS current_schema FROM DUAL;

-- Expect ZWF2_CK_OBX_1 with PENDING, SENT, FAILED, CANCELLED.
SELECT constraint_name, search_condition_vc
  FROM user_constraints
 WHERE table_name = 'XX_ZRV_WF2_OUTBOX' AND constraint_name = 'ZWF2_CK_OBX_1';

-- Expect no rows (the indexes do not exist yet; existing ones are skipped by the migration).
SELECT index_name, table_name
  FROM user_indexes
 WHERE index_name IN ('ZWF2_IX_INS_SUBMITTER', 'ZWF2_IX_TSK_DONE', 'ZWF2_IX_RFI_BY');

-- Table sizes, to plan the index builds.
SELECT table_name, num_rows, last_analyzed
  FROM user_tables
 WHERE table_name IN ('XX_ZRV_WF2_INSTANCES', 'XX_ZRV_WF2_TASKS', 'XX_ZRV_WF2_RFIS', 'XX_ZRV_WF2_OUTBOX');
