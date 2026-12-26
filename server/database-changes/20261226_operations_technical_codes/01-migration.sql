-- Renames the module codes and permission namespace to match the client registry and API:
--   PRODUCTION_PLANNING -> OPERATIONS (permissions OPERATIONS.*)
--   QUALITY_TECHNICAL   -> TECHNICAL  (permissions TECHNICAL.*)
--   role QUALITY_TECHNICAL_APPROVER -> TECHNICAL_APPROVER
-- Resources, permissions, grants and role memberships join by numeric ids, so they stay
-- attached to the renamed module and role. Workflow forms store module_code as text and are
-- updated too; legacy XX_ZRV_WF_FORMS is updated only when that table has MODULE_CODE.
-- Idempotent. Run 00-precheck.sql first and 03-verify.sql after.
UPDATE xx_zrv_app_modules
   SET module_code = 'OPERATIONS'
 WHERE module_code = 'PRODUCTION_PLANNING';

UPDATE xx_zrv_app_modules
   SET module_code = 'TECHNICAL'
 WHERE module_code = 'QUALITY_TECHNICAL';

UPDATE xx_zrv_wf2_forms
   SET module_code = 'OPERATIONS',
       updated_at = SYSTIMESTAMP,
       row_version = row_version + 1
 WHERE module_code = 'PRODUCTION_PLANNING';

UPDATE xx_zrv_wf2_forms
   SET module_code = 'TECHNICAL',
       updated_at = SYSTIMESTAMP,
       row_version = row_version + 1
 WHERE module_code = 'QUALITY_TECHNICAL';

UPDATE xx_zrv_roles
   SET role_code = 'TECHNICAL_APPROVER'
 WHERE role_code = 'QUALITY_TECHNICAL_APPROVER';

DECLARE
  v_cols NUMBER;
BEGIN
  SELECT COUNT(*) INTO v_cols
    FROM user_tab_cols
   WHERE table_name = 'XX_ZRV_WF_FORMS' AND column_name = 'MODULE_CODE';
  IF v_cols > 0 THEN
    EXECUTE IMMEDIATE 'UPDATE xx_zrv_wf_forms SET module_code = ''OPERATIONS'' WHERE module_code = ''PRODUCTION_PLANNING''';
    EXECUTE IMMEDIATE 'UPDATE xx_zrv_wf_forms SET module_code = ''TECHNICAL'' WHERE module_code = ''QUALITY_TECHNICAL''';
  END IF;
END;
/

COMMIT;
