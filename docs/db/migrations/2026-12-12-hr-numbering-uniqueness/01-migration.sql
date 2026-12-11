-- HR numbering and uniqueness: run as XXZP in TEST after reviewing 00-precheck.sql.
-- Adds three unique indexes (skipped when already covered) and lets REF_NO be NULL for the
-- instant between insert and reference assignment. No row is changed.

DECLARE
  v_count PLS_INTEGER;

  PROCEDURE require_table(p_table VARCHAR2) IS
    v_found PLS_INTEGER;
  BEGIN
    SELECT COUNT(*) INTO v_found FROM user_tables WHERE table_name = p_table;
    IF v_found <> 1 THEN
      RAISE_APPLICATION_ERROR(-20401, 'Expected table XXZP.' || p_table);
    END IF;
  END;

  -- Whether a UNIQUE index (any name) has exactly these columns, in order.
  FUNCTION covered(p_table VARCHAR2, p_columns VARCHAR2) RETURN BOOLEAN IS
    v_hits PLS_INTEGER;
  BEGIN
    SELECT COUNT(*)
      INTO v_hits
      FROM (SELECT i.index_name,
                   LISTAGG(c.column_name, ',') WITHIN GROUP (ORDER BY c.column_position) AS cols
              FROM user_indexes i
              JOIN user_ind_columns c ON c.index_name = i.index_name
             WHERE i.table_name = p_table
               AND i.uniqueness = 'UNIQUE'
             GROUP BY i.index_name)
     WHERE cols = p_columns;
    RETURN v_hits > 0;
  END;

  FUNCTION index_exists(p_index VARCHAR2) RETURN BOOLEAN IS
    v_hits PLS_INTEGER;
  BEGIN
    SELECT COUNT(*) INTO v_hits FROM user_indexes WHERE index_name = p_index;
    RETURN v_hits > 0;
  END;
BEGIN
  IF SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA') <> 'XXZP' THEN
    RAISE_APPLICATION_ERROR(-20400, 'Connect as XXZP before applying this migration');
  END IF;
  require_table('XX_DIGI_TOURIST_VISA');
  require_table('XX_CON_EMPLOYEE_INFO');
  require_table('XXZPI_HR_PA_HEADER_TAB');

  -- Refuse on existing duplicates: they need a business decision, not a silent fix.
  SELECT COUNT(*) INTO v_count
    FROM (SELECT ref_no FROM xx_digi_tourist_visa WHERE ref_no IS NOT NULL
           GROUP BY ref_no HAVING COUNT(*) > 1);
  IF v_count > 0 THEN
    RAISE_APPLICATION_ERROR(-20402, v_count || ' duplicate tourist visa REF_NO values; see precheck');
  END IF;

  SELECT COUNT(*) INTO v_count
    FROM (SELECT emp_id FROM xx_con_employee_info GROUP BY emp_id HAVING COUNT(*) > 1);
  IF v_count > 0 THEN
    RAISE_APPLICATION_ERROR(-20403, v_count || ' duplicate contractor EMP_ID values; see precheck');
  END IF;

  SELECT COUNT(*) INTO v_count
    FROM (SELECT employee_number, year FROM xxzpi_hr_pa_header_tab
           WHERE NVL(UPPER(status), '-') <> 'REJECTED'
           GROUP BY employee_number, year HAVING COUNT(*) > 1);
  IF v_count > 0 THEN
    RAISE_APPLICATION_ERROR(-20404, v_count || ' duplicate appraisals (employee, year); see precheck');
  END IF;

  SELECT COUNT(*) INTO v_count
    FROM user_tab_columns
   WHERE table_name = 'XX_DIGI_TOURIST_VISA' AND column_name = 'REF_NO' AND data_length < 13;
  IF v_count > 0 THEN
    RAISE_APPLICATION_ERROR(-20405, 'XX_DIGI_TOURIST_VISA.REF_NO must hold at least 13 characters');
  END IF;

  -- Tourist visa reference: nullable for the instant between insert and assignment, then unique.
  SELECT COUNT(*) INTO v_count
    FROM user_tab_columns
   WHERE table_name = 'XX_DIGI_TOURIST_VISA' AND column_name = 'REF_NO' AND nullable = 'N';
  IF v_count = 1 THEN
    EXECUTE IMMEDIATE 'ALTER TABLE xx_digi_tourist_visa MODIFY (ref_no NULL)';
  END IF;
  IF NOT covered('XX_DIGI_TOURIST_VISA', 'REF_NO')
     AND NOT index_exists('XX_DIGI_TOURIST_VISA_UX_REF') THEN
    EXECUTE IMMEDIATE 'CREATE UNIQUE INDEX xx_digi_tourist_visa_ux_ref ON xx_digi_tourist_visa (ref_no)';
  END IF;

  -- Contractor employee id (MAX+1 in the application; the index turns a race into a retry).
  IF NOT covered('XX_CON_EMPLOYEE_INFO', 'EMP_ID')
     AND NOT index_exists('XX_CON_EMPLOYEE_INFO_UX_EMP') THEN
    EXECUTE IMMEDIATE 'CREATE UNIQUE INDEX xx_con_employee_info_ux_emp ON xx_con_employee_info (emp_id)';
  END IF;

  -- One non-rejected appraisal per employee and year (rejected rows are not indexed).
  IF NOT index_exists('XXZPI_HR_PA_HEADER_UX1') THEN
    EXECUTE IMMEDIATE q'[CREATE UNIQUE INDEX xxzpi_hr_pa_header_ux1 ON xxzpi_hr_pa_header_tab (
      CASE WHEN NVL(UPPER(status), '-') <> 'REJECTED' THEN employee_number END,
      CASE WHEN NVL(UPPER(status), '-') <> 'REJECTED' THEN year END)]';
  END IF;
END;
/
