-- Verify: run as XXZP after 01-migration.sql. Read-only.
-- Expect the condition to list the seven statuses, including WITHDRAWN and SUPERSEDED.
SELECT constraint_name, status, validated, search_condition_vc
  FROM user_constraints
 WHERE table_name = 'XX_ZRV_WF2_INSTANCES'
   AND constraint_name = 'ZWF2_CK_INS_1';

-- The one-running-round index is unchanged (expect ZWF2_UX_INS_ACTIVE, UNIQUE).
SELECT index_name, uniqueness, status
  FROM user_indexes
 WHERE table_name = 'XX_ZRV_WF2_INSTANCES'
   AND index_name = 'ZWF2_UX_INS_ACTIVE';
