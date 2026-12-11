-- Rollback: run as XXZP after rolling the application back.
-- Stops while any outbox row is SENDING (it would violate the restored check).

DECLARE
  v_rows PLS_INTEGER;

  PROCEDURE drop_index_if_present(p_name VARCHAR2) IS
    v_exists PLS_INTEGER;
  BEGIN
    SELECT COUNT(*) INTO v_exists FROM user_indexes WHERE index_name = p_name;
    IF v_exists = 1 THEN
      EXECUTE IMMEDIATE 'DROP INDEX ' || p_name;
    END IF;
  END;
BEGIN
  IF SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA') <> 'XXZP' THEN
    RAISE_APPLICATION_ERROR(-20331, 'Connect as XXZP before rolling back');
  END IF;

  SELECT COUNT(*) INTO v_rows FROM xx_zrv_wf2_outbox WHERE status = 'SENDING';
  IF v_rows > 0 THEN
    RAISE_APPLICATION_ERROR(-20332, v_rows || ' outbox rows are SENDING; let them finish first');
  END IF;

  EXECUTE IMMEDIATE 'ALTER TABLE xx_zrv_wf2_outbox DROP CONSTRAINT zwf2_ck_obx_1';
  EXECUTE IMMEDIATE q'[ALTER TABLE xx_zrv_wf2_outbox ADD CONSTRAINT zwf2_ck_obx_1 CHECK (status IN ('PENDING', 'SENT', 'FAILED', 'CANCELLED'))]';

  drop_index_if_present('ZWF2_IX_INS_SUBMITTER');
  drop_index_if_present('ZWF2_IX_TSK_DONE');
  drop_index_if_present('ZWF2_IX_RFI_BY');
END;
/
