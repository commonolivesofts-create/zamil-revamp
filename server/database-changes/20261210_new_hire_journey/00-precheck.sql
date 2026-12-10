-- New-hire journey (Offer -> Orientation -> Probation).
-- Confirm the orientation Production tables exist and the new columns are absent.
SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, NULLABLE
  FROM ALL_TAB_COLUMNS
 WHERE OWNER = 'XXZP'
   AND ((TABLE_NAME = 'XXZP_NEW_HIRETRAIN_PROD_HDR_T'
         AND COLUMN_NAME IN ('HEADER_ID', 'EMPLOYEE_NUMBER', 'OFFER_HEADER_ID'))
     OR (TABLE_NAME = 'XXZP_NEW_HIRETRA_PROD_LINES_T'
         AND COLUMN_NAME IN ('DEP_LINE_ID', 'DEPARTMENT_HEAD', 'HEAD_EMP_NUMBER', 'ACTIVITY_STATUS',
                             'ACTIVITY_REMARKS', 'ACTED_BY', 'ACTED_AT')))
 ORDER BY TABLE_NAME, COLUMN_NAME;
-- Expected: HEADER_ID, EMPLOYEE_NUMBER, DEP_LINE_ID, DEPARTMENT_HEAD present; all others absent.

-- Head backfill preview (01-migration): lines whose head name resolves to one current employee,
-- and those that will stay without an employee number (submit will ask to re-pick their head).
SELECT CASE WHEN (SELECT COUNT(DISTINCT E.EMPLOYEE_NUMBER) FROM XX_DIGI_EMP_MASTER E
                   WHERE E.CURRENT_EMP_FLAG = 'Y' AND E.FULL_NAME = L.DEPARTMENT_HEAD) = 1
            THEN 'WILL_BACKFILL' ELSE 'NEEDS_REPICK' END AS OUTCOME,
       COUNT(*) AS LINES
  FROM XXZP.XXZP_NEW_HIRETRA_PROD_LINES_T L
 WHERE L.DEPARTMENT_HEAD IS NOT NULL
 GROUP BY CASE WHEN (SELECT COUNT(DISTINCT E.EMPLOYEE_NUMBER) FROM XX_DIGI_EMP_MASTER E
                      WHERE E.CURRENT_EMP_FLAG = 'Y' AND E.FULL_NAME = L.DEPARTMENT_HEAD) = 1
               THEN 'WILL_BACKFILL' ELSE 'NEEDS_REPICK' END;
