-- Workflow Manager V2 configuration schema — read-only verification.
-- Expected: 9 tables; every ZWF2_ constraint ENABLED/VALIDATED; every ZWF2_ index VALID.
SELECT COUNT(*) AS wf2_tables
  FROM user_tables
 WHERE table_name LIKE 'XX\_ZRV\_WF2\_%' ESCAPE '\';

SELECT table_name, constraint_type, COUNT(*) AS constraints,
       SUM(CASE WHEN status = 'ENABLED' AND validated = 'VALIDATED' THEN 1 ELSE 0 END) AS enabled_validated
  FROM user_constraints
 WHERE table_name LIKE 'XX\_ZRV\_WF2\_%' ESCAPE '\'
   AND constraint_name LIKE 'ZWF2\_%' ESCAPE '\'
 GROUP BY table_name, constraint_type
 ORDER BY table_name, constraint_type;

SELECT index_name, table_name, uniqueness, status
  FROM user_indexes
 WHERE index_name LIKE 'ZWF2\_%' ESCAPE '\'
 ORDER BY table_name, index_name;
