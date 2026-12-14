-- Rollback: restores the five-status check. Run as XXZP after rolling the application back.
-- Stops while any round is WITHDRAWN or SUPERSEDED, so no history is rewritten.

DECLARE
  v_rows PLS_INTEGER;
BEGIN
  IF SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA') <> 'XXZP' THEN
    RAISE_APPLICATION_ERROR(-20311, 'Connect as XXZP before rolling back');
  END IF;

  SELECT COUNT(*)
    INTO v_rows
    FROM xx_zrv_wf2_instances
   WHERE status IN ('WITHDRAWN', 'SUPERSEDED');
  IF v_rows > 0 THEN
    RAISE_APPLICATION_ERROR(
      -20312,
      v_rows || ' rounds are WITHDRAWN or SUPERSEDED; rollback would invalidate them');
  END IF;

  EXECUTE IMMEDIATE 'ALTER TABLE xx_zrv_wf2_instances DROP CONSTRAINT zwf2_ck_ins_1';
  EXECUTE IMMEDIATE q'[ALTER TABLE xx_zrv_wf2_instances ADD CONSTRAINT zwf2_ck_ins_1 CHECK (status IN ('IN_PROCESS', 'RETURNED', 'APPROVED', 'REJECTED', 'CANCELLED'))]';
END;
/
