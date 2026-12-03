-- Workflow Manager V2 in-app notifications — read-only precheck.
-- Expected: connected to TEST as XXZP; the existing 17 WF2 tables exist and the new table does not.
SELECT USER AS current_user, SYS_CONTEXT('USERENV', 'DB_NAME') AS db_name FROM dual;

SELECT COUNT(*) AS wf2_tables
  FROM user_tables
 WHERE table_name LIKE 'XX_ZRV_WF2_%';

SELECT table_name
  FROM user_tables
 WHERE table_name = 'XX_ZRV_WF2_NOTIFICATIONS';
