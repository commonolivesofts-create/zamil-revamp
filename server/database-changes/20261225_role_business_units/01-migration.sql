-- Business-unit limit on a role assignment (Security Administration).
--   NULL        the role applies to every business unit (every existing assignment)
--   'AAP,PKG'   its permissions count only for those units, in modules that work per unit
-- Modules read it with the permission (authorization service); Workflow Manager V2 uses it when a
-- level is approved by a role. Additive: the server works with and without the column, so it can be
-- applied before or after the deployment.
-- Business-unit codes: server/src/modules/access-control/businessUnits.js.
ALTER TABLE xx_zrv_user_roles ADD (
  business_units VARCHAR2(200)
    CONSTRAINT ck_zrv_ur_business_units
    CHECK (REGEXP_LIKE(business_units, '^[A-Z0-9_]+(,[A-Z0-9_]+)*$'))
);

COMMENT ON COLUMN xx_zrv_user_roles.business_units IS
  'Business units this assignment covers, comma separated; empty = all business units';

SELECT column_name, data_type, char_length, nullable
  FROM user_tab_columns
 WHERE table_name = 'XX_ZRV_USER_ROLES' AND column_name = 'BUSINESS_UNITS';
