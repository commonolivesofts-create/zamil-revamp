-- Verify: run as XXZP after 01-migration.sql. Read-only.
-- Expect each guarded column covered by a UNIQUE, VALID index (this package's name, or an
-- existing unique index the migration reused).
SELECT i.table_name, i.index_name, i.uniqueness, i.status, i.index_type,
       LISTAGG(c.column_name, ', ') WITHIN GROUP (ORDER BY c.column_position) AS columns
  FROM user_indexes i
  JOIN user_ind_columns c ON c.index_name = i.index_name
 WHERE i.table_name IN ('XX_DIGI_TOURIST_VISA', 'XX_CON_EMPLOYEE_INFO', 'XXZPI_HR_PA_HEADER_TAB')
   AND i.uniqueness = 'UNIQUE'
 GROUP BY i.table_name, i.index_name, i.uniqueness, i.status, i.index_type
 ORDER BY i.table_name, i.index_name;

-- The appraisal index expressions: expect the two CASE expressions on STATUS.
SELECT index_name, column_position, column_expression
  FROM user_ind_expressions
 WHERE index_name = 'XXZPI_HR_PA_HEADER_UX1'
 ORDER BY column_position;

-- REF_NO is nullable (NULLABLE = 'Y').
SELECT column_name, nullable, data_length
  FROM user_tab_columns
 WHERE table_name = 'XX_DIGI_TOURIST_VISA' AND column_name = 'REF_NO';
