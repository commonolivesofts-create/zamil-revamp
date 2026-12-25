-- Rollback of 01-migration.sql: drops every ExpenseHub table with its data, indexes and triggers.
-- Connect as the owner of the tables. Switch EXPENSE_HUB_MODULE_ENABLED off first (the standalone
-- ExpenseHub does not use these tables). Receipt files on the server disk are not touched.
-- After go-live the tables hold claims and the history of payments: export them first.
SET SERVEROUTPUT ON

DECLARE
  TYPE names IS TABLE OF VARCHAR2(30);
  -- Children before parents.
  l_tables names := names(
    'EH_LOCKS',
    'EH_DOC_SEQUENCES',
    'EH_NOTIFICATIONS',
    'EH_JOB_RUNS',
    'EH_INTEGRATION_LOG',
    'EH_SETUP_HISTORY',
    'EH_REPORT_HISTORY',
    'EH_CARD_TRANSACTIONS',
    'EH_ADVANCE_APPLICATIONS',
    'EH_ADVANCES',
    'EH_QUICK_PAY_INVOICES',
    'EH_AUDIT',
    'EH_APPROVAL_STEPS',
    'EH_RECEIPTS',
    'EH_POLICY_VIOLATIONS',
    'EH_EXPENSES',
    'EH_REPORTS',
    'EH_DELEGATIONS',
    'EH_AUDIT_RULES',
    'EH_APPROVAL_RULES',
    'EH_SYSTEM_OPTIONS',
    'EH_EXPENSE_TYPES',
    'EH_USER_BU_SCOPE',
    'EH_ROLE_ASSIGNMENTS',
    'EH_RATES',
    'EH_QUICK_PAYS',
    'EH_BUSINESS_TRIPS',
    'EH_COA_VALUES',
    'EH_EMPLOYEES'
  );
  l_count NUMBER;
BEGIN
  FOR i IN 1 .. l_tables.COUNT LOOP
    SELECT COUNT(*) INTO l_count FROM user_tables WHERE table_name = l_tables(i);
    IF l_count > 0 THEN
      EXECUTE IMMEDIATE 'DROP TABLE ' || l_tables(i) || ' CASCADE CONSTRAINTS PURGE';
      DBMS_OUTPUT.PUT_LINE(l_tables(i) || ' dropped');
    END IF;
  END LOOP;
END;
/
