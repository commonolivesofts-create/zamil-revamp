-- Rollback of 01-migration.sql (owner XXZP; replace it if ATTENDANCE_DB_SCHEMA names another).
-- Removes the primary keys and indexes, and the sequence default where the script created one.
-- Not undone: an identity column stays an identity column (the standalone app and CI3 still work:
-- they pass explicit ids), and renumbered duplicate ids keep their new values (the migration
-- printed old -> new; put them back by hand only if a report needs the old ids).
-- The merged server needs the database to generate ids: switch ATTENDANCE_MODULE_ENABLED off (or
-- keep contractors on the standalone app) before running this on a table without an identity.
SET SERVEROUTPUT ON

DECLARE
  c_owner CONSTANT VARCHAR2(30) := 'XXZP';

  PROCEDURE drop_if_exists(p_sql VARCHAR2, p_exists NUMBER, p_label VARCHAR2) IS
  BEGIN
    IF p_exists > 0 THEN
      EXECUTE IMMEDIATE p_sql;
      DBMS_OUTPUT.PUT_LINE(p_label || ' dropped');
    END IF;
  END;

  FUNCTION n(p_sql VARCHAR2) RETURN NUMBER IS
    l_n NUMBER;
  BEGIN
    EXECUTE IMMEDIATE p_sql INTO l_n;
    RETURN l_n;
  END;
BEGIN
  drop_if_exists('DROP INDEX ' || c_owner || '.XX_CON_EMPLOYEE_INFO_N1',
    n('SELECT COUNT(*) FROM ALL_INDEXES WHERE OWNER = ''' || c_owner ||
      ''' AND INDEX_NAME = ''XX_CON_EMPLOYEE_INFO_N1'''), 'XX_CON_EMPLOYEE_INFO_N1');
  drop_if_exists('DROP INDEX ' || c_owner || '.XX_CONTRACTOR_INFO_N1',
    n('SELECT COUNT(*) FROM ALL_INDEXES WHERE OWNER = ''' || c_owner ||
      ''' AND INDEX_NAME = ''XX_CONTRACTOR_INFO_N1'''), 'XX_CONTRACTOR_INFO_N1');

  drop_if_exists('ALTER TABLE ' || c_owner || '.XX_CON_EMPLOYEE_INFO DROP CONSTRAINT XX_CON_EMPLOYEE_INFO_PK DROP INDEX',
    n('SELECT COUNT(*) FROM ALL_CONSTRAINTS WHERE OWNER = ''' || c_owner ||
      ''' AND CONSTRAINT_NAME = ''XX_CON_EMPLOYEE_INFO_PK'''), 'XX_CON_EMPLOYEE_INFO_PK');
  drop_if_exists('ALTER TABLE ' || c_owner || '.XX_CONTRACTOR_INFO DROP CONSTRAINT XX_CONTRACTOR_INFO_PK DROP INDEX',
    n('SELECT COUNT(*) FROM ALL_CONSTRAINTS WHERE OWNER = ''' || c_owner ||
      ''' AND CONSTRAINT_NAME = ''XX_CONTRACTOR_INFO_PK'''), 'XX_CONTRACTOR_INFO_PK');

  -- Sequence defaults (only on the plain-NUMBER path; identity columns have no such sequence).
  IF n('SELECT COUNT(*) FROM ALL_SEQUENCES WHERE SEQUENCE_OWNER = ''' || c_owner ||
       ''' AND SEQUENCE_NAME = ''XX_CON_EMPLOYEE_INFO_S''') > 0 THEN
    EXECUTE IMMEDIATE 'ALTER TABLE ' || c_owner || '.XX_CON_EMPLOYEE_INFO MODIFY EMP_ID DEFAULT NULL';
    EXECUTE IMMEDIATE 'DROP SEQUENCE ' || c_owner || '.XX_CON_EMPLOYEE_INFO_S';
    DBMS_OUTPUT.PUT_LINE('XX_CON_EMPLOYEE_INFO_S and the EMP_ID default dropped');
  END IF;
  IF n('SELECT COUNT(*) FROM ALL_SEQUENCES WHERE SEQUENCE_OWNER = ''' || c_owner ||
       ''' AND SEQUENCE_NAME = ''XX_CONTRACTOR_INFO_S''') > 0 THEN
    EXECUTE IMMEDIATE 'ALTER TABLE ' || c_owner || '.XX_CONTRACTOR_INFO MODIFY CON_ID DEFAULT NULL';
    EXECUTE IMMEDIATE 'DROP SEQUENCE ' || c_owner || '.XX_CONTRACTOR_INFO_S';
    DBMS_OUTPUT.PUT_LINE('XX_CONTRACTOR_INFO_S and the CON_ID default dropped');
  END IF;
END;
/
