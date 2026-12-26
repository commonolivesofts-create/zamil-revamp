-- Read-only precheck for 01-migration.sql. Connect as the owner of the TH_* tables: the server's
-- database user (ORACLE_USER), or the schema named by TRAINING_HUB_DB_SCHEMA.
SET SERVEROUTPUT ON

-- 1. Where am I, and which version? (12.2 or later.)
SELECT USER AS owner, SYS_CONTEXT('USERENV', 'DB_NAME') AS db_name FROM dual;
SELECT product, version FROM product_component_version;

-- 2. The Training Hub tables that already exist (none in a new schema, 24 in the schema of the
--    standalone hub, besides TH_USERS, TH_USER_ROLES and TH_SCHEMA_MIGRATIONS), and whether they
--    hold data. The migration adds what is missing and changes nothing that is there.
DECLARE
  l_count PLS_INTEGER;
BEGIN
  FOR t IN (SELECT table_name FROM user_tables
             WHERE table_name LIKE 'TH\_%' ESCAPE '\' ORDER BY table_name) LOOP
    EXECUTE IMMEDIATE 'SELECT COUNT(*) FROM ' || t.table_name INTO l_count;
    DBMS_OUTPUT.PUT_LINE(RPAD(t.table_name, 32) || l_count || ' rows');
  END LOOP;
END;
/

-- 3. Expect no rows: a view, synonym or invalid object with a TH_ name would be in the way.
SELECT object_type, object_name, status
  FROM user_objects
 WHERE object_name LIKE 'TH\_%' ESCAPE '\'
   AND (object_type NOT IN ('TABLE', 'INDEX') OR status <> 'VALID');

-- 4. Expect CREATE TABLE (direct or through a role).
SELECT privilege FROM session_privs WHERE privilege = 'CREATE TABLE';

-- 5. Expect AL32UTF8: names and descriptions can be in Arabic.
SELECT value AS character_set FROM nls_database_parameters WHERE parameter = 'NLS_CHARACTERSET';

-- 6. A quota on the default tablespace (or UNLIMITED TABLESPACE).
SELECT u.default_tablespace, q.max_bytes
  FROM user_users u
  LEFT JOIN user_ts_quotas q ON q.tablespace_name = u.default_tablespace;
SELECT privilege FROM session_privs WHERE privilege = 'UNLIMITED TABLESPACE';
