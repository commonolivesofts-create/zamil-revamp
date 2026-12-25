-- Employee celebrations (birthday/anniversary emails and wishes) — read-only precheck.
-- Expected: connected to TEST as XXZP; the 3 ad-hoc tables exist from the earlier
-- 2026-12-21/2026-12-22 packages and the 2 consolidated tables do not.
SELECT USER AS current_user, SYS_CONTEXT('USERENV', 'DB_NAME') AS db_name FROM dual;

SELECT table_name
  FROM user_tables
 WHERE table_name IN (
        'XX_ZRV_EMP_BIRTHDAY_EMAILS',
        'XX_ZRV_EMP_ANNIVERSARY_EMAILS',
        'XX_ZRV_EMP_BIRTHDAY_WISHES',
        'XX_ZRV_EMP_CELEBRATION_EMAILS',
        'XX_ZRV_EMP_CELEBRATION_WISHES'
      )
 ORDER BY table_name;