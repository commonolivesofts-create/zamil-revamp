-- Precheck: business-unit limit on role assignments (Security Administration).
-- Expect no row: the column does not exist yet.
SELECT column_name, data_type, char_length
  FROM user_tab_columns
 WHERE table_name = 'XX_ZRV_USER_ROLES' AND column_name = 'BUSINESS_UNITS';

-- Assignments that exist now; the migration leaves every one of them unlimited, as today.
SELECT COUNT(*) AS assignments FROM xx_zrv_user_roles;
