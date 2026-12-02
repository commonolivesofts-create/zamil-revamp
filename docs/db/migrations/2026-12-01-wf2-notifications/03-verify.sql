-- Expected: 18 WF2 tables; the notification table, declared constraints, and indexes are valid.
SELECT COUNT(*) AS wf2_tables
  FROM user_tables
 WHERE table_name LIKE 'XX_ZRV_WF2_%';

SELECT table_name
  FROM user_tables
 WHERE table_name = 'XX_ZRV_WF2_NOTIFICATIONS';

SELECT constraint_name, constraint_type, status, validated
  FROM user_constraints
 WHERE table_name = 'XX_ZRV_WF2_NOTIFICATIONS'
 ORDER BY constraint_name;

SELECT index_name, status
  FROM user_indexes
 WHERE table_name = 'XX_ZRV_WF2_NOTIFICATIONS'
 ORDER BY index_name;
