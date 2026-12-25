// ExpenseHub merge preflight (`npm run db:expense-hub-preflight`): read-only checks that the
// database the server points at (ORACLE_LOW_ALIAS) is ready for EXPENSE_HUB_MODULE_ENABLED with
// EXPENSE_HUB_DATA_MODE=oracle. It runs only SELECT statements:
//   1. the EH_* tables exist and can be read with the EXPENSE_HUB_DB_SCHEMA prefix;
//   2. they have the columns the server uses (data/oracle/schema.js), and no required extra ones;
//   3. the integrity triggers DB-02…DB-06 are there and enabled;
//   4. the write privileges, when another schema owns the tables;
//   5. the setup is loaded (options, audit rules, expense types, employees);
//   6. the EXPENSE_HUB permissions and roles in Security Administration;
//   7. the claim form is live in Workflow Manager V2, which approves the claims, and each of its
//      e-mails has a template.
// Exit code 0 when nothing fails; 1 when a check fails. Warnings never fail the run.
import { pathToFileURL } from 'node:url';
import oracledb from 'oracledb';
import { oracleErrorCode } from './lib/safeErrors.js';
import { SCHEMA, ownerPrefix } from '../src/modules/expense-hub/data/oracle/schema.js';
import { CLAIM_FORM_CODE } from '../src/modules/expense-hub/approvals/claimWorkflow.js';
import { PERMISSIONS as P } from '../src/modules/expense-hub/shared/permissions.js';
import { TEMPLATE_EVENTS } from '../src/modules/workflow-manager-v2/templates/templateModel.js';

const MODULE_CODE = 'EXPENSE_HUB';
const DDL = 'database-changes/20261224_expensehub_tables/01-migration.sql';
const WRITE_PRIVILEGES = Object.freeze(['INSERT', 'UPDATE', 'DELETE']);

const FINANCE_VIEWS = [
  P.HUB_VIEW,
  P.CLAIMS_VIEW,
  P.FINANCE_DASHBOARD_VIEW,
  P.PREREQUISITES_VIEW,
  P.INTEGRATIONS_VIEW,
];

/** Claims are decided, and withdrawn by the claimant, in Workflow Manager V2. */
const WORKLIST_VIEW = 'WORKFLOW_MANAGER_V2.WORKLIST:VIEW';

/** Roles and permissions as database-changes/20261216_expensehub_roles grants them. */
export const ROLES = Object.freeze({
  EXPENSE_HUB_USER: [P.HUB_VIEW, WORKLIST_VIEW],
  EXPENSE_HUB_FIN_APPROVER: [P.HUB_VIEW, WORKLIST_VIEW],
  EXPENSE_HUB_ACCOUNTANT: [...FINANCE_VIEWS, P.AUDIT_MANAGE, WORKLIST_VIEW],
  EXPENSE_HUB_FINANCE_AP: [...FINANCE_VIEWS, P.PAYABLES_MANAGE, P.QUICK_PAYS_MANAGE],
  EXPENSE_HUB_ADMIN: [
    P.HUB_VIEW,
    P.PREREQUISITES_VIEW,
    P.SETUP_VIEW,
    P.SETUP_MANAGE,
    P.INTEGRATIONS_VIEW,
    P.INTEGRATIONS_RUN,
  ],
});

/** Triggers of 01-migration.sql, section 6. */
export const TRIGGERS = Object.freeze([
  'EH_AUDIT_SOD_TRG',
  'EH_EXPENSES_ADJUST_SOD_TRG',
  'EH_ADVANCES_SOD_TRG',
  'EH_REPORT_HISTORY_RO_TRG',
  'EH_SETUP_HISTORY_RO_TRG',
  'EH_EXPENSES_LOCK_TRG',
]);

/** The e-mails of a claim. Its workflow has no FYI people and no time limits (reminders). */
export const MAIL_EVENTS = Object.freeze(
  TEMPLATE_EVENTS.filter((event) => !['FYI', 'REMINDER', 'ESCALATED'].includes(event)),
);

/** Tables the module cannot work without a first load of, and what loads them. */
const SETUP = Object.freeze({
  EH_SYSTEM_OPTIONS: 'scripts/expense-hub-seed-setup.js',
  EH_AUDIT_RULES: 'scripts/expense-hub-seed-setup.js',
  EH_EMPLOYEES: 'the sync-hcm job (Integrations page)',
  EH_EXPENSE_TYPES: 'Setup, Expense types',
});

/** Refuses anything but a single SELECT: this script must never change the database. */
export function assertReadOnly(sql) {
  const text = String(sql).trim();
  if (!/^SELECT\s/i.test(text) || text.includes(';') || /\bFOR\s+UPDATE\b/i.test(text)) {
    throw new Error('expense-hub preflight: only single SELECT statements are allowed');
  }
  return text;
}

function createReport(log) {
  const report = { failed: 0, warned: 0, passed: 0 };
  const line = (label, counter) => (message) => {
    report[counter] += 1;
    log(`  ${label}  ${message}`);
  };
  return Object.assign(report, {
    ok: line('PASS', 'passed'),
    warn: line('WARN', 'warned'),
    fail: line('FAIL', 'failed'),
    section: (title) => log(`\n${title}`),
    info: (message) => log(`        ${message}`),
  });
}

/** Error text without values: the Oracle code, else the error name. */
const reason = (error) => oracleErrorCode(error) ?? error?.name ?? 'Error';

const grouped = (rows, key, value) => {
  const map = new Map();
  for (const row of rows) map.set(row[key], (map.get(row[key]) ?? new Set()).add(row[value]));
  return map;
};

/**
 * @param {{ execute: Function }} connection an open connection (LOW pool)
 * @param {{ schema?: string|null, log?: (line: string) => void }} [options]
 * @returns {Promise<{ failed: number, warned: number, passed: number }>}
 */
export async function runExpenseHubPreflight(
  connection,
  { schema = null, log = console.log } = {},
) {
  const report = createReport(log);
  const query = async (sql, binds = {}) => {
    const result = await connection.execute(assertReadOnly(sql), binds, {
      outFormat: oracledb.OUT_FORMAT_OBJECT,
    });
    return result?.rows ?? [];
  };

  const [{ U: user }] = await query('SELECT USER AS u FROM dual');
  const prefix = ownerPrefix(schema);
  const owner = prefix ? prefix.slice(0, -1) : user;
  report.info(
    `connected as ${user}; EXPENSE_HUB_DB_SCHEMA=${prefix ? owner : '(empty: own schema)'}`,
  );
  const defs = Object.values(SCHEMA);

  report.section('1. Tables (EH_*)');
  const readable = new Set();
  const problems = [];
  for (const { table } of defs) {
    try {
      await query(`SELECT 1 FROM ${prefix}${table} WHERE 1=0`);
      readable.add(table);
    } catch (error) {
      problems.push([table, reason(error)]);
    }
  }
  if (readable.size) report.ok(`${readable.size} of ${defs.length} tables readable`);
  if (!readable.size && problems.every(([, code]) => code === 'ORA-00942')) {
    report.fail(`none of the ${defs.length} tables exists (${owner}): run ${DDL}`);
  } else {
    for (const [table, code] of problems) report.fail(`${prefix}${table}: not readable (${code})`);
  }

  if (readable.size) {
    await checkColumns({ report, query, owner, defs, readable });
    await checkTriggers({ report, query, owner });
    await checkPrivileges({ report, query, owner, user, readable });
    await checkSetup({ report, query, prefix, readable });
  } else {
    report.info('columns, triggers, privileges and setup: not checked without the tables');
  }

  await checkSecurity({ report, query });
  await checkApprovals({ report, query });
  return { failed: report.failed, warned: report.warned, passed: report.passed };
}

async function checkColumns({ report, query, owner, defs, readable }) {
  report.section('2. Columns');
  const rows = await query(
    `SELECT table_name, column_name, nullable,
            CASE WHEN default_length > 0 THEN 'Y' ELSE 'N' END AS has_default
       FROM all_tab_columns
      WHERE owner = :owner AND table_name LIKE 'EH\\_%' ESCAPE '\\'`,
    { owner },
  );
  const found = grouped(rows, 'TABLE_NAME', 'COLUMN_NAME');
  let complete = 0;
  for (const def of defs.filter((d) => readable.has(d.table))) {
    const expected = Object.values(def.columns).map((c) => c.name.toUpperCase());
    const present = found.get(def.table) ?? new Set();
    const missing = expected.filter((name) => !present.has(name));
    // An extra NOT NULL column without a default would refuse every insert.
    const blocking = rows
      .filter(
        (r) =>
          r.TABLE_NAME === def.table &&
          !expected.includes(r.COLUMN_NAME) &&
          r.NULLABLE === 'N' &&
          r.HAS_DEFAULT !== 'Y',
      )
      .map((r) => r.COLUMN_NAME);
    if (missing.length) report.fail(`${def.table}: missing ${missing.join(', ')}`);
    if (blocking.length) report.fail(`${def.table}: unknown required ${blocking.join(', ')}`);
    if (!missing.length && !blocking.length) complete += 1;
  }
  if (complete) report.ok(`${complete} tables have every column the server uses`);
}

async function checkTriggers({ report, query, owner }) {
  report.section('3. Integrity triggers');
  const rows = await query(
    `SELECT t.trigger_name, t.status, o.status AS validity
       FROM all_triggers t
       LEFT JOIN all_objects o
         ON o.owner = t.owner AND o.object_name = t.trigger_name AND o.object_type = 'TRIGGER'
      WHERE t.table_owner = :owner AND t.trigger_name LIKE 'EH\\_%' ESCAPE '\\'`,
    { owner },
  );
  const found = new Map(rows.map((r) => [r.TRIGGER_NAME, r]));
  let good = 0;
  for (const name of TRIGGERS) {
    const trigger = found.get(name);
    if (!trigger) report.fail(`${name}: missing`);
    else if (trigger.STATUS !== 'ENABLED') report.fail(`${name}: ${trigger.STATUS}`);
    else if (trigger.VALIDITY === 'INVALID') report.fail(`${name}: does not compile`);
    else good += 1;
  }
  if (good) report.ok(`${good} of ${TRIGGERS.length} triggers enabled`);
}

async function checkPrivileges({ report, query, owner, user, readable }) {
  report.section('4. Write privileges');
  if (owner === user) {
    report.ok('the tables are the server user\u2019s own: every privilege is implicit');
    return;
  }
  const rows = await query(
    `SELECT table_name, privilege FROM all_tab_privs
      WHERE table_schema = :owner AND table_name LIKE 'EH\\_%' ESCAPE '\\'
        AND grantee IN (USER, 'PUBLIC')
     UNION
     SELECT table_name, privilege FROM role_tab_privs
      WHERE owner = :owner AND table_name LIKE 'EH\\_%' ESCAPE '\\' AND column_name IS NULL`,
    { owner },
  );
  const held = grouped(rows, 'TABLE_NAME', 'PRIVILEGE');
  let complete = 0;
  for (const table of readable) {
    const missing = WRITE_PRIVILEGES.filter((p) => !held.get(table)?.has(p));
    if (missing.length) report.fail(`${table}: missing ${missing.join(', ')}`);
    else complete += 1;
  }
  if (complete) report.ok(`${complete} of ${readable.size} tables fully granted`);
}

async function checkSetup({ report, query, prefix, readable }) {
  report.section('5. Setup and people');
  for (const [table, source] of Object.entries(SETUP)) {
    if (!readable.has(table)) continue;
    const [{ TOTAL: total }] = await query(`SELECT COUNT(*) AS total FROM ${prefix}${table}`);
    if (Number(total) > 0) report.ok(`${table}: ${total} rows`);
    else report.warn(`${table} is empty: load it with ${source}`);
  }
}

async function checkSecurity({ report, query }) {
  report.section('6. Security Administration (EXPENSE_HUB)');
  const catalogue = await query(
    `SELECT m.module_code || '.' || res.resource_code || ':' || p.action_code AS perm_key,
            CASE WHEN p.is_active = 1 AND res.is_active = 1 AND m.is_active = 1 THEN 1 ELSE 0 END AS active
       FROM xx_zrv_permissions p
       JOIN xx_zrv_resources res ON res.resource_id = p.resource_id
       JOIN xx_zrv_app_modules m ON m.module_id = res.module_id
      WHERE m.module_code = :moduleCode`,
    { moduleCode: MODULE_CODE },
  );
  const registered = new Map(catalogue.map((r) => [r.PERM_KEY, Number(r.ACTIVE) === 1]));
  const expected = Object.values(P);
  const missing = expected.filter((k) => !registered.has(k));
  const inactive = expected.filter((k) => registered.get(k) === false);
  if (missing.length) report.fail(`permissions not registered: ${missing.join(', ')}`);
  if (inactive.length) report.warn(`permissions inactive: ${inactive.join(', ')}`);
  if (!missing.length && !inactive.length) {
    report.ok(`${expected.length} permissions registered and active`);
  }

  const roles = await query(
    `SELECT r.role_code, r.is_active,
            CASE WHEN p.permission_id IS NULL THEN NULL
                 ELSE m.module_code || '.' || res.resource_code || ':' || p.action_code END AS perm_key
       FROM xx_zrv_roles r
       LEFT JOIN xx_zrv_role_permissions rp ON rp.role_id = r.role_id
       LEFT JOIN xx_zrv_permissions p ON p.permission_id = rp.permission_id
       LEFT JOIN xx_zrv_resources res ON res.resource_id = p.resource_id
       LEFT JOIN xx_zrv_app_modules m ON m.module_id = res.module_id
      WHERE r.role_code LIKE 'EXPENSE\\_HUB\\_%' ESCAPE '\\'`,
  );
  const grants = grouped(roles, 'ROLE_CODE', 'PERM_KEY');
  let complete = 0;
  for (const [code, expectedKeys] of Object.entries(ROLES)) {
    const held = grants.get(code);
    if (!held) {
      report.fail(`role ${code} is missing (database-changes/20261216_expensehub_roles)`);
      continue;
    }
    const lacking = expectedKeys.filter((k) => !held.has(k));
    const extra = [...held].filter((k) => k && !expectedKeys.includes(k));
    if (roles.some((r) => r.ROLE_CODE === code && Number(r.IS_ACTIVE) !== 1)) {
      report.warn(`role ${code} is inactive`);
    }
    if (lacking.length) report.warn(`role ${code}: not granted ${lacking.join(', ')}`);
    if (extra.length) report.warn(`role ${code}: also grants ${extra.join(', ')}`);
    if (!lacking.length && !extra.length) complete += 1;
  }
  if (complete)
    report.ok(`${complete} of ${Object.keys(ROLES).length} roles with the expected permissions`);
}

async function checkApprovals({ report, query }) {
  report.section('7. Approvals (Workflow Manager V2)');
  const [form] = await query(
    `SELECT is_active, runtime_enabled FROM xx_zrv_wf2_forms WHERE form_code = :formCode`,
    { formCode: CLAIM_FORM_CODE },
  );
  if (form && form.IS_ACTIVE === 'Y' && form.RUNTIME_ENABLED === 'Y') {
    report.ok(`form ${CLAIM_FORM_CODE} is live`);
  } else {
    report.warn(
      `form ${CLAIM_FORM_CODE} is ${form ? 'not live' : 'not registered'}: no claim can be submitted ` +
        '(scripts/expense-hub-workflow-setup.js)',
    );
  }

  const templates = await query(
    `SELECT DISTINCT t.event_code
       FROM xx_zrv_wf2_templates t
       JOIN xx_zrv_wf2_template_versions v
         ON v.template_id = t.template_id AND v.lifecycle_state = 'PUBLISHED'
      WHERE t.is_active = 'Y' AND JSON_VALUE(v.config_json, '$.isGlobal') = 'true'`,
  );
  const covered = new Set(templates.map((row) => row.EVENT_CODE));
  const silent = MAIL_EVENTS.filter((event) => !covered.has(event));
  if (silent.length) {
    report.warn(
      `no published global e-mail template for ${silent.join(', ')}: claims send no e-mail then, ` +
        'unless their workflow names a template of its own (Workflow Manager V2, E-mail templates)',
    );
  } else {
    report.ok(`all ${MAIL_EVENTS.length} claim e-mails have a published global template`);
  }
}

/** Summary line and exit code. */
export function summarize({ failed, warned, passed }) {
  return {
    line: `${failed ? 'NOT READY' : 'READY'}: ${passed} pass, ${warned} warning(s), ${failed} failure(s)`,
    exitCode: failed ? 1 : 0,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { config } = await import('../src/config/index.js');
  const { closeDatabase, createPool, POOLS, withConnection } =
    await import('../src/database/oracle.js');
  console.log(`ExpenseHub preflight (read-only) on ${config.database.pools.LOW.alias}`);
  let result = { failed: 1, warned: 0, passed: 0 };
  try {
    await createPool(POOLS.LOW);
    result = await withConnection(POOLS.LOW, (connection) =>
      runExpenseHubPreflight(connection, { schema: config.expenseHub?.dbSchema ?? null }),
    );
  } catch (error) {
    console.log(`\n  FAIL  ${reason(error)}`);
  } finally {
    await closeDatabase();
  }
  const { line, exitCode } = summarize(result);
  console.log(`\n${line}`);
  process.exitCode = exitCode;
}
