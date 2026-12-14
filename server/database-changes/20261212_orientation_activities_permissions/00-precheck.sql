-- Precheck for Orientation Activities RBAC resource & permissions (application schema).
SELECT m.module_id, m.module_code, m.is_active,
       r.resource_id, r.resource_code, r.is_active AS resource_active,
       p.permission_id, p.action_code, p.is_active AS permission_active
  FROM xx_zrv_app_modules m
  LEFT JOIN xx_zrv_resources r
    ON r.module_id = m.module_id AND r.resource_code = 'ORIENTATION_ACTIVITIES'
  LEFT JOIN xx_zrv_permissions p
    ON p.resource_id = r.resource_id
 WHERE m.module_code = 'HR'
 ORDER BY p.action_code;
