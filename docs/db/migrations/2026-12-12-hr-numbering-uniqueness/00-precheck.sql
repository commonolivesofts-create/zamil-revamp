-- Precheck: run as XXZP. Read-only.
SELECT SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA') AS current_schema FROM DUAL;

-- 1. The three tables must exist in this schema.
SELECT table_name
  FROM user_tables
 WHERE table_name IN ('XX_DIGI_TOURIST_VISA', 'XX_CON_EMPLOYEE_INFO', 'XXZPI_HR_PA_HEADER_TAB')
 ORDER BY table_name;

-- 2. Existing unique indexes on these tables (one already covering a column is reused).
SELECT i.table_name, i.index_name, i.uniqueness,
       LISTAGG(c.column_name, ', ') WITHIN GROUP (ORDER BY c.column_position) AS columns
  FROM user_indexes i
  JOIN user_ind_columns c ON c.index_name = i.index_name
 WHERE i.table_name IN ('XX_DIGI_TOURIST_VISA', 'XX_CON_EMPLOYEE_INFO', 'XXZPI_HR_PA_HEADER_TAB')
 GROUP BY i.table_name, i.index_name, i.uniqueness
 ORDER BY i.table_name, i.index_name;

-- 3. Duplicates that would stop the migration (each query must return no rows).
SELECT ref_no, COUNT(*) AS cnt
  FROM xx_digi_tourist_visa
 WHERE ref_no IS NOT NULL
 GROUP BY ref_no
HAVING COUNT(*) > 1;

SELECT emp_id, COUNT(*) AS cnt
  FROM xx_con_employee_info
 GROUP BY emp_id
HAVING COUNT(*) > 1;

SELECT employee_number, year, COUNT(*) AS cnt
  FROM xxzpi_hr_pa_header_tab
 WHERE NVL(UPPER(status), '-') <> 'REJECTED'
 GROUP BY employee_number, year
HAVING COUNT(*) > 1;

-- 4. REF_NO definition: record NULLABLE for the rollback; DATA_LENGTH must be at least 13.
SELECT column_name, data_type, data_length, nullable
  FROM user_tab_columns
 WHERE table_name = 'XX_DIGI_TOURIST_VISA'
   AND column_name IN ('ID', 'REF_NO');
