-- New-hire journey. Run after 00-precheck on TEST first.
-- All columns are nullable: legacy CI3 screens and existing rows are unaffected.
ALTER TABLE XXZP.XXZP_NEW_HIRETRAIN_PROD_HDR_T ADD (OFFER_HEADER_ID NUMBER);
CREATE INDEX XXZP.XXZP_NHT_PROD_HDR_OFFER_N1 ON XXZP.XXZP_NEW_HIRETRAIN_PROD_HDR_T (OFFER_HEADER_ID);

ALTER TABLE XXZP.XXZP_NEW_HIRETRA_PROD_LINES_T ADD (
  HEAD_EMP_NUMBER  NUMBER,
  ACTIVITY_STATUS  VARCHAR2(20),
  ACTIVITY_REMARKS VARCHAR2(1000),
  ACTED_BY         NUMBER,
  ACTED_AT         DATE
);
CREATE INDEX XXZP.XXZP_NHT_PROD_LINES_HEAD_N1
  ON XXZP.XXZP_NEW_HIRETRA_PROD_LINES_T (HEAD_EMP_NUMBER, ACTIVITY_STATUS);

-- Backfill: existing lines stored only the head's name. Where that name matches exactly one
-- current employee, record the employee number so older Draft / Rejected schedules can still be
-- submitted (submit now requires a head employee number on every activity). Names typed by hand
-- that match nobody (or several people) stay NULL; submit then names those activities.
UPDATE XXZP.XXZP_NEW_HIRETRA_PROD_LINES_T L
   SET L.HEAD_EMP_NUMBER = (
         SELECT MIN(E.EMPLOYEE_NUMBER) FROM XX_DIGI_EMP_MASTER E
          WHERE E.CURRENT_EMP_FLAG = 'Y' AND E.FULL_NAME = L.DEPARTMENT_HEAD
         HAVING COUNT(DISTINCT E.EMPLOYEE_NUMBER) = 1)
 WHERE L.HEAD_EMP_NUMBER IS NULL
   AND L.DEPARTMENT_HEAD IS NOT NULL;
COMMIT;
