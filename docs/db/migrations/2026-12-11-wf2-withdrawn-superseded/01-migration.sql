-- Workflow Manager V2: allow WITHDRAWN and SUPERSEDED approval rounds.
-- Run as XXZP in TEST after reviewing 00-precheck.sql. Changes one check constraint; no rows.

DECLARE
  v_schema_name VARCHAR2(128);
  v_constraint  PLS_INTEGER;
BEGIN
  v_schema_name := SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA');
  IF v_schema_name <> 'XXZP' THEN
    RAISE_APPLICATION_ERROR(-20301, 'Connect as XXZP before applying this migration');
  END IF;

  SELECT COUNT(*)
    INTO v_constraint
    FROM user_constraints
   WHERE table_name = 'XX_ZRV_WF2_INSTANCES'
     AND constraint_name = 'ZWF2_CK_INS_1';
  IF v_constraint <> 1 THEN
    RAISE_APPLICATION_ERROR(-20302, 'Expected constraint ZWF2_CK_INS_1 on XX_ZRV_WF2_INSTANCES');
  END IF;

  EXECUTE IMMEDIATE 'ALTER TABLE xx_zrv_wf2_instances DROP CONSTRAINT zwf2_ck_ins_1';
  EXECUTE IMMEDIATE q'[ALTER TABLE xx_zrv_wf2_instances ADD CONSTRAINT zwf2_ck_ins_1 CHECK (status IN ('IN_PROCESS', 'RETURNED', 'APPROVED', 'REJECTED', 'CANCELLED', 'WITHDRAWN', 'SUPERSEDED'))]';
END;
/
