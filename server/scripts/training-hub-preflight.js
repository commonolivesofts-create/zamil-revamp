// Training Hub merge preflight (`npm run db:training-hub-preflight`): read-only checks that the
// database the server points at is ready for TRAINING_HUB_MODULE_ENABLED. It runs only SELECTs:
//   1. which schema owns the TH_* tables (TRAINING_HUB_DB_SCHEMA, or every owner visible);
//   2. the server user's SELECT/INSERT/UPDATE/DELETE on each table the module uses;
//   3. every column of the module's table model exists in Oracle (drift between hub and merge);
//   4. the TRAINING_HUB permissions in Security Administration;
//   5. the Workflow Manager V2 TRAINING_REQUEST form, its runtime switch, and that every role
//      step of its published workflow has an active member;
//   6. how many active Training Hub employees have an active Zamil account;
//   7. routing by permission: who holds the DUTY permissions, and that every pending legacy
//      approval step routed to a hub role has someone who can decide it.
// Exit code 0 when nothing blocks; 1 when a check fails. Warnings never fail the run.
import oracledb from 'oracledb';
import { config } from '../src/config/index.js';
import { closeDatabase, createPool, POOLS, withConnection } from '../src/database/oracle.js';
import { T, toSnake } from '../src/modules/training-hub/data/tables.js';
import { roleMembers } from '../src/modules/workflow-manager-v2/resolvers/resolver.repository.js';
import {
  createTrainingHubStore,
  trainingHubTablePrefix,
} from '../src/modules/training-hub/data/trainingHub.store.js';
import {
  MODULE_CODE,
  PERMISSIONS,
  DUTY,
} from '../src/modules/training-hub/trainingHub.constants.js';

const NEEDED = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];
const TH_LIKE = `table_name LIKE 'TH\\_%' ESCAPE '\\'`;
let failed = 0;
let warned = 0;
const ok = (message) => console.log(`  OK    ${message}`);
const fail = (message) => {
  failed++;
  console.log(`  FAIL  ${message}`);
};
const warn = (message) => {
  warned++;
  console.log(`  WARN  ${message}`);
};
const section = (title) => console.log(`\n${title}`);

async function query(connection, sql, binds = {}) {
  const result = await connection.execute(sql, binds, { outFormat: oracledb.OUT_FORMAT_OBJECT });
  return result.rows ?? [];
}

async function owners(connection) {
  section('1. TH_* table owner');
  const rows = await query(
    connection,
    `SELECT owner, COUNT(*) AS n FROM all_tables WHERE ${TH_LIKE} GROUP BY owner ORDER BY owner`,
  );
  const [{ U: user }] = await query(connection, 'SELECT USER AS u FROM dual');
  const configured = config.trainingHub?.dbSchema?.toUpperCase() ?? null;
  for (const r of rows) console.log(`        ${r.OWNER}: ${r.N} TH_* tables visible`);
  if (!rows.length) {
    fail(`no TH_* tables are visible to ${user}: grants are missing or the tables do not exist`);
    return { user, owner: null };
  }
  if (configured) {
    if (rows.some((r) => r.OWNER === configured)) ok(`TRAINING_HUB_DB_SCHEMA=${configured}`);
    else fail(`TRAINING_HUB_DB_SCHEMA=${configured} owns no visible TH_* table`);
    return { user, owner: configured };
  }
  if (rows.length === 1) {
    const owner = rows[0].OWNER;
    if (owner === user)
      ok(`the tables are the server user's own (${user}); no schema setting needed`);
    else warn(`TRAINING_HUB_DB_SCHEMA is not set; set it to ${owner}`);
    return { user, owner };
  }
  fail(`several owners have TH_* tables; set TRAINING_HUB_DB_SCHEMA to the hub's`);
  return { user, owner: null };
}

async function grants(connection, { user, owner }) {
  section(`2. Privileges of ${user} on ${owner}.TH_*`);
  if (owner === user) return ok('owner of the tables: every privilege is implicit');
  const rows = await query(
    connection,
    `SELECT table_name, privilege FROM all_tab_privs
      WHERE table_schema = :owner AND ${TH_LIKE} AND grantee IN (USER, 'PUBLIC')
     UNION
     SELECT table_name, privilege FROM role_tab_privs
      WHERE owner = :owner AND ${TH_LIKE} AND column_name IS NULL`,
    { owner },
  );
  const held = new Map();
  for (const r of rows)
    held.set(r.TABLE_NAME, (held.get(r.TABLE_NAME) ?? new Set()).add(r.PRIVILEGE));
  let complete = 0;
  for (const def of Object.values(T)) {
    const table = `TH_${def.name}`;
    const missing = NEEDED.filter((p) => !held.get(table)?.has(p));
    if (missing.length) fail(`${table}: missing ${missing.join(', ')}`);
    else complete++;
  }
  if (complete) ok(`${complete} of ${Object.keys(T).length} tables fully granted`);
}

async function columns(connection, { owner }) {
  section('3. Columns of the table model');
  const rows = await query(
    connection,
    `SELECT table_name, column_name FROM all_tab_columns WHERE owner = :owner AND ${TH_LIKE}`,
    { owner },
  );
  const present = new Map();
  for (const r of rows) {
    present.set(r.TABLE_NAME, (present.get(r.TABLE_NAME) ?? new Set()).add(r.COLUMN_NAME));
  }
  let clean = 0;
  for (const def of Object.values(T)) {
    const table = `TH_${def.name}`;
    const have = present.get(table);
    if (!have) {
      fail(`${table}: table not found`);
      continue;
    }
    const missing = Object.keys(def.cols)
      .map(toSnake)
      .filter((c) => !have.has(c));
    if (missing.length) fail(`${table}: missing column(s) ${missing.join(', ')}`);
    else clean++;
  }
  if (clean) ok(`${clean} tables match the model`);
}

async function rbac(connection) {
  section('4. Security Administration');
  const rows = await query(
    connection,
    `SELECT m.module_code || '.' || res.resource_code || ':' || p.action_code AS perm_key,
            CASE WHEN p.is_active = 1 AND res.is_active = 1 AND m.is_active = 1 THEN 1 ELSE 0 END AS active
       FROM xx_zrv_permissions p
       JOIN xx_zrv_resources res ON res.resource_id = p.resource_id
       JOIN xx_zrv_app_modules m ON m.module_id = res.module_id
      WHERE m.module_code = :moduleCode`,
    { moduleCode: MODULE_CODE },
  );
  const registered = new Map(rows.map((r) => [r.PERM_KEY, r.ACTIVE === 1]));
  const expected = Object.values(PERMISSIONS);
  const missing = expected.filter((k) => !registered.has(k));
  const inactive = expected.filter((k) => registered.get(k) === false);
  if (missing.length)
    fail(`permissions not registered: ${missing.join(', ')} (npm run db:rbac-register)`);
  if (inactive.length) warn(`permissions inactive: ${inactive.join(', ')}`);
  if (!missing.length && !inactive.length)
    ok(`${expected.length} TRAINING_HUB permissions registered and active`);
}

/**
 * Work routed to a group goes to the holders of a DUTY permission (there are no Training Hub
 * roles): legacy role steps to REQUESTS:MANAGE, skill-profile reviews to POSITIONS:APPROVE.
 * Uses the module's own store query, so the check is exactly what the server will do.
 */
async function duties(owner) {
  section('7. Routing to permission holders');
  const store = createTrainingHubStore({
    withConnection,
    withTransaction: () => {
      throw new Error('read-only');
    },
    schema: owner,
    poolName: POOLS.LOW,
  });
  const held = await store.permissionHolders(Object.values(DUTY));
  for (const [duty, key] of Object.entries(DUTY)) {
    const n = new Set(held.filter((h) => h.permission === key).map((h) => h.personId)).size;
    console.log(`        ${duty} (${key}): ${n} active employee(s)`);
  }
  const holdersOf = (key) => held.filter((h) => h.permission === key).length;

  const steps = await store.find('approvalSteps', { statusCode: 'PENDING' });
  const roleSteps = steps.filter((st) => st.approverPersonId === null && st.roleCode);
  console.log(
    `        ${steps.length} pending legacy step(s), ${roleSteps.length} routed to a hub role (finish before the local engine is removed)`,
  );
  if (roleSteps.length && !holdersOf(DUTY.LEGACY_STEPS)) {
    fail(`${roleSteps.length} legacy role step(s) pending, and nobody holds ${DUTY.LEGACY_STEPS}`);
  } else ok('every pending legacy role step has someone who can decide it');
  if (!holdersOf(DUTY.PROFILE_REVIEW)) {
    warn(`nobody holds ${DUTY.PROFILE_REVIEW}: submitted skill profiles notify no one`);
  }
}

async function workflow(connection) {
  section('5. Workflow Manager V2 (TRAINING_REQUEST)');
  const rows = await query(
    connection,
    `SELECT is_active, runtime_enabled FROM xx_zrv_wf2_forms WHERE form_code = 'TRAINING_REQUEST'`,
  );
  if (!rows.length) return fail('form TRAINING_REQUEST is not registered in xx_zrv_wf2_forms');
  const [f] = rows;
  if (f.IS_ACTIVE === 'Y' && f.RUNTIME_ENABLED === 'Y')
    ok('registered, active and runtime enabled');
  else
    warn(
      `registered but is_active=${f.IS_ACTIVE}, runtime_enabled=${f.RUNTIME_ENABLED}: new requests cannot be submitted`,
    );

  // Role steps of the published workflow resolve through Security Administration roles (the
  // resolver's own query): a role with no active member stops every request at that step.
  const versions = await query(
    connection,
    `SELECT v.workflow_version_id, v.config_json
       FROM xx_zrv_wf2_bindings b
       JOIN xx_zrv_wf2_workflow_versions v ON v.workflow_version_id = b.workflow_version_id
       JOIN xx_zrv_wf2_forms f ON f.form_id = b.form_id
      WHERE f.form_code = 'TRAINING_REQUEST' AND v.lifecycle_state = 'PUBLISHED'`,
  );
  if (!versions.length) return fail('no published workflow is bound to TRAINING_REQUEST');
  for (const v of versions) {
    const config = await readText(v.CONFIG_JSON);
    const codes = [
      ...new Set([...config.matchAll(/"roleCode"\s*:\s*"([^"]+)"/g)].map((m) => m[1])),
    ];
    for (const code of codes) {
      const people = await roleMembers(connection, code);
      if (people.length) {
        ok(
          `workflow version ${v.WORKFLOW_VERSION_ID}: role ${code} has ${people.length} approver(s)`,
        );
      } else {
        fail(
          `workflow version ${v.WORKFLOW_VERSION_ID}: role ${code} has no active member (WF2 ROLE_EMPTY): every request stops at that step`,
        );
      }
    }
  }
}

/** CLOB or string to string. */
async function readText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value.getData === 'function') return String(await value.getData());
  return String(value);
}

async function people(connection, { owner }) {
  section('6. Employees linked to Zamil accounts');
  const [r] = await query(
    connection,
    `SELECT COUNT(*) AS total,
            COUNT(u.user_id) AS linked
       FROM ${trainingHubTablePrefix(owner)}EMPLOYEES t
       LEFT JOIN xx_zrv_users u ON u.employee_number = t.person_number AND u.account_status = 'ACTIVE'
      WHERE t.active_flag = 'Y'`,
  );
  console.log(
    `        ${r.LINKED} of ${r.TOTAL} active Training Hub employees have an active Zamil account`,
  );
  if (!r.TOTAL) warn('TH_EMPLOYEES has no active employee: run the Fusion sync first');
  else if (!r.LINKED)
    fail('no active employee matches a Zamil account (person_number = employee_number)');
  else ok('accounts link by employee number');
}

console.log(`Training Hub preflight (read-only) on ${config.database.pools.LOW.alias}`);
try {
  await createPool(POOLS.LOW);
  const target = await withConnection(POOLS.LOW, async (connection) => {
    const target = await owners(connection);
    if (target.owner) {
      await grants(connection, target);
      await columns(connection, target);
    }
    await rbac(connection);
    await workflow(connection);
    if (target.owner) await people(connection, target);
    return target;
  });
  // The store opens its own connections, outside the one above.
  if (target.owner) await duties(target.owner === target.user ? null : target.owner);
} catch (error) {
  failed++;
  console.log(
    `\n  FAIL  ${[error.code, String(error.message).split('\n')[0]].filter(Boolean).join(' ')}`,
  );
} finally {
  await closeDatabase();
}
console.log(`\n${failed ? 'NOT READY' : 'READY'}: ${failed} failure(s), ${warned} warning(s)`);
process.exitCode = failed ? 1 : 0;
