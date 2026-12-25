-- Expected: the 2 consolidated tables exist with valid constraints and indexes;
-- the 3 ad-hoc tables are gone.
SELECT table_name
  FROM user_tables
 WHERE table_name IN (
        'XX_ZRV_EMP_CELEBRATION_EMAILS',
        'XX_ZRV_EMP_CELEBRATION_WISHES',
        'XX_ZRV_EMP_BIRTHDAY_EMAILS',
        'XX_ZRV_EMP_ANNIVERSARY_EMAILS',
        'XX_ZRV_EMP_BIRTHDAY_WISHES'
      )
 ORDER BY table_name;

SELECT constraint_name, constraint_type, status, validated
  FROM user_constraints
 WHERE table_name IN ('XX_ZRV_EMP_CELEBRATION_EMAILS', 'XX_ZRV_EMP_CELEBRATION_WISHES')
 ORDER BY table_name, constraint_name;

SELECT table_name, index_name, status
  FROM user_indexes
 WHERE table_name IN ('XX_ZRV_EMP_CELEBRATION_EMAILS', 'XX_ZRV_EMP_CELEBRATION_WISHES')
 ORDER BY table_name, index_name;