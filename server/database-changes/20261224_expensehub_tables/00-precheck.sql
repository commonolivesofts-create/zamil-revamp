-- Read-only precheck for 01-migration.sql. Connect as the future owner of the EH_* tables: the
-- server's database user (ORACLE_USER), or the schema for EXPENSE_HUB_DB_SCHEMA.

-- 1. Where am I, and which version? (19c or later; the scripts use nothing newer.)
SELECT USER AS owner, SYS_CONTEXT('USERENV', 'DB_NAME') AS db_name FROM dual;
SELECT product, version FROM product_component_version;

-- 2. Expect no rows: 01-migration.sql refuses to run when an EH_ table exists.
SELECT object_type, object_name, status
  FROM user_objects
 WHERE object_name LIKE 'EH\_%' ESCAPE '\'
 ORDER BY object_type, object_name;

-- 3. Expect CREATE TABLE and CREATE TRIGGER (direct or through a role).
SELECT privilege FROM session_privs WHERE privilege IN ('CREATE TABLE', 'CREATE TRIGGER');

-- 4. Expect AL32UTF8: names and descriptions can be in Arabic.
SELECT value AS character_set FROM nls_database_parameters WHERE parameter = 'NLS_CHARACTERSET';

-- 5. A quota on the default tablespace (or UNLIMITED TABLESPACE).
SELECT u.default_tablespace, q.max_bytes
  FROM user_users u
  LEFT JOIN user_ts_quotas q ON q.tablespace_name = u.default_tablespace;
SELECT privilege FROM session_privs WHERE privilege = 'UNLIMITED TABLESPACE';
