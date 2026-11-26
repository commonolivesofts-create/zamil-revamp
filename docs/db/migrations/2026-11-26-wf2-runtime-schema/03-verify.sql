-- Workflow Manager V2 runtime schema — read-only verification.
-- Expected: 17 WF2 tables in total (9 configuration + 8 runtime); every ZWF2_ constraint of the
-- runtime tables ENABLED/VALIDATED; every index VALID.
SELECT COUNT(*) AS wf2_tables
  FROM user_tables
 WHERE table_name LIKE 'XX\_ZRV\_WF2\_%' ESCAPE '\';

SELECT table_name, constraint_type, COUNT(*) AS constraints,
       SUM(CASE WHEN status = 'ENABLED' AND validated = 'VALIDATED' THEN 1 ELSE 0 END) AS enabled_validated
  FROM user_constraints
 WHERE table_name IN ('XX_ZRV_WF2_INSTANCES', 'XX_ZRV_WF2_STAGES', 'XX_ZRV_WF2_TASKS',
                      'XX_ZRV_WF2_ACTIONS', 'XX_ZRV_WF2_RFIS', 'XX_ZRV_WF2_FYIS',
                      'XX_ZRV_WF2_OUTBOX', 'XX_ZRV_WF2_EXCEPTIONS')
 GROUP BY table_name, constraint_type
 ORDER BY table_name, constraint_type;

SELECT index_name, table_name, uniqueness, status
  FROM user_indexes
 WHERE table_name IN ('XX_ZRV_WF2_INSTANCES', 'XX_ZRV_WF2_STAGES', 'XX_ZRV_WF2_TASKS',
                      'XX_ZRV_WF2_ACTIONS', 'XX_ZRV_WF2_RFIS', 'XX_ZRV_WF2_FYIS',
                      'XX_ZRV_WF2_OUTBOX', 'XX_ZRV_WF2_EXCEPTIONS')
 ORDER BY table_name, index_name;
