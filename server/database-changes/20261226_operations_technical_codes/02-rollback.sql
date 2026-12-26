-- Restores the previous module, role and workflow-form codes.
-- Run only while the application code uses the old codes again.
UPDATE xx_zrv_roles
   SET role_code = 'QUALITY_TECHNICAL_APPROVER'
 WHERE role_code = 'TECHNICAL_APPROVER';

UPDATE xx_zrv_wf2_forms
   SET module_code = 'QUALITY_TECHNICAL',
       updated_at = SYSTIMESTAMP,
       row_version = row_version + 1
 WHERE module_code = 'TECHNICAL';

UPDATE xx_zrv_wf2_forms
   SET module_code = 'PRODUCTION_PLANNING',
       updated_at = SYSTIMESTAMP,
       row_version = row_version + 1
 WHERE module_code = 'OPERATIONS';

UPDATE xx_zrv_app_modules
   SET module_code = 'QUALITY_TECHNICAL'
 WHERE module_code = 'TECHNICAL';

UPDATE xx_zrv_app_modules
   SET module_code = 'PRODUCTION_PLANNING'
 WHERE module_code = 'OPERATIONS';

DECLARE
  v_cols NUMBER;
BEGIN
  SELECT COUNT(*) INTO v_cols
    FROM user_tab_cols
   WHERE table_name = 'XX_ZRV_WF_FORMS' AND column_name = 'MODULE_CODE';
  IF v_cols > 0 THEN
    EXECUTE IMMEDIATE 'UPDATE xx_zrv_wf_forms SET module_code = ''QUALITY_TECHNICAL'' WHERE module_code = ''TECHNICAL''';
    EXECUTE IMMEDIATE 'UPDATE xx_zrv_wf_forms SET module_code = ''PRODUCTION_PLANNING'' WHERE module_code = ''OPERATIONS''';
  END IF;
END;
/

COMMIT;
