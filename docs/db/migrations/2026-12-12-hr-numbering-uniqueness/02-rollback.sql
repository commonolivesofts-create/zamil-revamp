-- Rollback: run as XXZP after rolling the application back. Drops only this package's indexes.
-- Set v_restore_ref_not_null := TRUE only if 00-precheck showed REF_NO with NULLABLE = 'N'.

DECLARE
  v_restore_ref_not_null BOOLEAN := FALSE;
  v_nulls PLS_INTEGER;

  PROCEDURE drop_if_exists(p_index VARCHAR2) IS
    v_hits PLS_INTEGER;
  BEGIN
    SELECT COUNT(*) INTO v_hits FROM user_indexes WHERE index_name = p_index;
    IF v_hits = 1 THEN
      EXECUTE IMMEDIATE 'DROP INDEX ' || p_index;
    END IF;
  END;
BEGIN
  IF SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA') <> 'XXZP' THEN
    RAISE_APPLICATION_ERROR(-20411, 'Connect as XXZP before rolling back');
  END IF;

  drop_if_exists('XX_DIGI_TOURIST_VISA_UX_REF');
  drop_if_exists('XX_CON_EMPLOYEE_INFO_UX_EMP');
  drop_if_exists('XXZPI_HR_PA_HEADER_UX1');

  IF v_restore_ref_not_null THEN
    SELECT COUNT(*) INTO v_nulls FROM xx_digi_tourist_visa WHERE ref_no IS NULL;
    IF v_nulls > 0 THEN
      RAISE_APPLICATION_ERROR(
        -20412,
        v_nulls || ' tourist visa letters have no REF_NO; NOT NULL not restored');
    END IF;
    EXECUTE IMMEDIATE 'ALTER TABLE xx_digi_tourist_visa MODIFY (ref_no NOT NULL)';
  END IF;
END;
/
