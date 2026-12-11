-- Verify: run as XXZP after 01-migration.sql. Read-only.
-- Expect the check to allow PENDING, SENDING, SENT, FAILED, CANCELLED.
SELECT constraint_name, status, validated, search_condition_vc
  FROM user_constraints
 WHERE table_name = 'XX_ZRV_WF2_OUTBOX' AND constraint_name = 'ZWF2_CK_OBX_1';

-- Expect three VALID indexes with these columns.
SELECT i.index_name, i.status, c.column_name, c.column_position
  FROM user_indexes i
  JOIN user_ind_columns c ON c.index_name = i.index_name
 WHERE i.index_name IN ('ZWF2_IX_INS_SUBMITTER', 'ZWF2_IX_TSK_DONE', 'ZWF2_IX_RFI_BY')
 ORDER BY i.index_name, c.column_position;
