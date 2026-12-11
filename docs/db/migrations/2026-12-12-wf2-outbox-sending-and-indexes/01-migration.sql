-- Workflow Manager V2: outbox SENDING status and worklist indexes.
-- Run as XXZP in TEST after reviewing 00-precheck.sql. No rows are changed.

DECLARE
  v_count PLS_INTEGER;

  PROCEDURE create_index_once(p_name VARCHAR2, p_ddl VARCHAR2) IS
    v_exists PLS_INTEGER;
  BEGIN
    SELECT COUNT(*) INTO v_exists FROM user_indexes WHERE index_name = p_name;
    IF v_exists = 0 THEN
      EXECUTE IMMEDIATE p_ddl;
    END IF;
  END;
BEGIN
  IF SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA') <> 'XXZP' THEN
    RAISE_APPLICATION_ERROR(-20321, 'Connect as XXZP before applying this migration');
  END IF;

  SELECT COUNT(*)
    INTO v_count
    FROM user_constraints
   WHERE table_name = 'XX_ZRV_WF2_OUTBOX' AND constraint_name = 'ZWF2_CK_OBX_1';
  IF v_count <> 1 THEN
    RAISE_APPLICATION_ERROR(-20322, 'Expected constraint ZWF2_CK_OBX_1 on XX_ZRV_WF2_OUTBOX');
  END IF;

  EXECUTE IMMEDIATE 'ALTER TABLE xx_zrv_wf2_outbox DROP CONSTRAINT zwf2_ck_obx_1';
  EXECUTE IMMEDIATE q'[ALTER TABLE xx_zrv_wf2_outbox ADD CONSTRAINT zwf2_ck_obx_1 CHECK (status IN ('PENDING', 'SENDING', 'SENT', 'FAILED', 'CANCELLED'))]';

  create_index_once('ZWF2_IX_INS_SUBMITTER',
    'CREATE INDEX zwf2_ix_ins_submitter ON xx_zrv_wf2_instances (submitted_by, submitted_at)');
  create_index_once('ZWF2_IX_TSK_DONE',
    'CREATE INDEX zwf2_ix_tsk_done ON xx_zrv_wf2_tasks (completed_by, status, completed_at)');
  create_index_once('ZWF2_IX_RFI_BY',
    'CREATE INDEX zwf2_ix_rfi_by ON xx_zrv_wf2_rfis (asked_by_user_id, status)');
END;
/
