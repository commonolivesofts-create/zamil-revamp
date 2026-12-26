-- Quality & Technical permissions. Expected before the migration: MODULE 0, SUPER_ADMINISTRATOR 1.
SELECT 'MODULE' AS kind, COUNT(*) AS found FROM xx_zrv_app_modules WHERE module_code = 'QUALITY_TECHNICAL'
UNION ALL
SELECT 'SUPER_ADMINISTRATOR', COUNT(*) FROM xx_zrv_roles
 WHERE role_code = 'SUPER_ADMINISTRATOR' AND is_active = 1;
