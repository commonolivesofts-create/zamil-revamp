-- G1-approved additive schema change for Personnel Requisition (form 1060).
-- Apply only after 00-precheck.sql confirms the table exists and all ten columns are absent.
-- All columns are nullable so existing requisitions remain valid.
ALTER TABLE XXZPI_PER_REQUISITIONS_ALL
  ADD (
    HIRING_CASE_ID            VARCHAR2(100 BYTE),
    REQUISITION_TYPE          VARCHAR2(30 BYTE),
    HEADCOUNT                 NUMBER(3),
    EMPLOYMENT_TYPE           VARCHAR2(30 BYTE),
    JOB_GRADE                 VARCHAR2(50 BYTE),
    WORK_LOCATION             VARCHAR2(100 BYTE),
    SALARY_MIN                NUMBER(15,2),
    SALARY_MAX                NUMBER(15,2),
    SAUDIZATION_REQUIRED      VARCHAR2(20 BYTE),
    SAUDIZATION_JUSTIFICATION VARCHAR2(1000 BYTE)
  );
