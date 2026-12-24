-- Roll back the consolidated celebration tables introduced by this package.
-- This permanently deletes celebration email and wish history; run only with explicit approval.
DROP TABLE xx_zrv_emp_celebration_wishes CASCADE CONSTRAINTS PURGE;
DROP TABLE xx_zrv_emp_celebration_emails CASCADE CONSTRAINTS PURGE;

-- The 3 ad-hoc tables are NOT recreated by this rollback. Re-run the earlier
-- 2026-12-21/2026-12-22 migration packages if you need them back.