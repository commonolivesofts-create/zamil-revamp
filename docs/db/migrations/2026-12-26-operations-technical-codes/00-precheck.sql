-- Read-only precheck before renaming module codes and the permission namespace.
-- Expected before the migration:
--   PRODUCTION_PLANNING and QUALITY_TECHNICAL exist; OPERATIONS and TECHNICAL do not.
--   Role QUALITY_TECHNICAL_APPROVER exists; TECHNICAL_APPROVER does not.
-- Also reports workflow forms still attached to the old module codes and any V2 workflow
-- configuration JSON that mentions the old role code directly.
SELECT 'MODULE' AS kind, module_code AS code, module_name AS name
  FROM xx_zrv_app_modules
 WHERE module_code IN ('PRODUCTION_PLANNING', 'QUALITY_TECHNICAL', 'OPERATIONS', 'TECHNICAL')
UNION ALL
SELECT 'ROLE', role_code, role_name
  FROM xx_zrv_roles
 WHERE role_code IN ('QUALITY_TECHNICAL_APPROVER', 'TECHNICAL_APPROVER')
UNION ALL
SELECT 'WF2_FORM', form_code, module_code
  FROM xx_zrv_wf2_forms
 WHERE module_code IN ('PRODUCTION_PLANNING', 'QUALITY_TECHNICAL')
UNION ALL
SELECT 'WF2_ROLE_REF',
       TO_CHAR(COUNT(*)),
       'V2 workflow versions whose config_json mentions QUALITY_TECHNICAL_APPROVER'
  FROM xx_zrv_wf2_workflow_versions
 WHERE DBMS_LOB.INSTR(config_json, 'QUALITY_TECHNICAL_APPROVER') > 0;
