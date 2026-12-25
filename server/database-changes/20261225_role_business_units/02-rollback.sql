-- Rollback: every limited assignment becomes unlimited. Check who that affects first:
SELECT u.employee_number, r.role_code, ur.business_units
  FROM xx_zrv_user_roles ur
  JOIN xx_zrv_users u ON u.user_id = ur.user_id
  JOIN xx_zrv_roles r ON r.role_id = ur.role_id
 WHERE ur.business_units IS NOT NULL AND ur.is_active = 1;

ALTER TABLE xx_zrv_user_roles DROP COLUMN business_units;
