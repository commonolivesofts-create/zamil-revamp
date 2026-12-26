// FR-SET-02: whether the line managers can approve someone's claims. Workflow Manager V2 refuses a
// submission when a manager in the line has left or cannot sign in, so it is told in advance here.
// The answer is the engine's own: its resolver runs on the manager levels of the published workflow,
// over people read in one query instead of one per manager. Read-only.
import oracledb from 'oracledb';
import { logger as mainLogger } from '../../../shared/logger/index.js';
import * as defaultForms from '../../workflow-manager-v2/forms/forms.repository.js';
import { createResolverEngine } from '../../workflow-manager-v2/resolvers/resolverEngine.js';
import {
  blockingIssues,
  effectiveBindings,
} from '../../workflow-manager-v2/runtime/submissionModel.js';
import { selectRoute } from '../../workflow-manager-v2/workflows/workflowModel.js';
import * as defaultWorkflows from '../../workflow-manager-v2/workflows/workflows.repository.js';
import { CLAIM_FORM_CODE } from './claimWorkflow.js';

const PEOPLE_TTL_MS = 60_000;
const DESIGN_TTL_MS = 10 * 60_000;

/** Every current employee, as resolver.repository.js reads them (a few hundred rows). */
export async function currentEmployees(connection) {
  const { rows } = await connection.execute(
    `SELECT e.employee_number, e.full_name, e.person_id, e.supervisor_id,
            (SELECT MAX(account.user_id) FROM xx_zrv_users account
              WHERE account.employee_number = e.employee_number
                AND account.account_status = 'ACTIVE') AS user_id
       FROM xx_digi_emp_master e
      WHERE e.current_emp_flag = 'Y'`,
    {},
    {
      outFormat: oracledb.OUT_FORMAT_OBJECT,
      fetchArraySize: 1000,
      fetchInfo: { USER_ID: { type: oracledb.STRING } },
    },
  );
  return rows.map((row) => ({
    employeeNumber: row.EMPLOYEE_NUMBER,
    fullName: row.FULL_NAME ?? null,
    personId: row.PERSON_ID ?? null,
    supervisorPersonId: row.SUPERVISOR_ID ?? null,
    userId: row.USER_ID ?? null,
  }));
}

const groupBy = (people, key) => {
  const groups = new Map();
  for (const person of people) {
    const value = String(person[key]);
    groups.set(value, [...(groups.get(value) ?? []), person]);
  }
  return (_connection, value) => groups.get(String(value)) ?? [];
};

/** The value of `load()`, shared for `ttlMs`; a failure is not kept. */
function remembered(ttlMs, now, load) {
  let entry = null;
  return () => {
    if (!entry || entry.expiresAt <= now()) {
      const started = { expiresAt: now() + ttlMs, value: load() };
      entry = started;
      started.value.catch(() => {
        if (entry === started) entry = null;
      });
    }
    return entry.value;
  };
}

/**
 * @param {object} deps
 * @param {object} deps.data data layer on the database
 * @param {{ forms?: object, workflows?: object }} [deps.repositories] of Workflow Manager V2
 * @param {(connection: object) => Promise<object[]>} [deps.readPeople]
 */
export function createManagerCheck({
  data,
  clock = () => new Date(),
  logger = mainLogger,
  repositories = {},
  readPeople = currentEmployees,
}) {
  const { forms = defaultForms, workflows = defaultWorkflows } = repositories;
  const now = () => clock().getTime();
  const read = (fn) => data.read((r) => r.onConnection(fn));

  const people = remembered(PEOPLE_TTL_MS, now, async () => {
    const found = await read(readPeople);
    return createResolverEngine({
      repository: {
        employeesByNumber: groupBy(found, 'employeeNumber'),
        employeesByPersonId: groupBy(found, 'personId'),
      },
    });
  });
  const bindings = remembered(DESIGN_TTL_MS, now, () =>
    read(async (c) => {
      const form = await forms.findFormByCode(c, CLAIM_FORM_CODE);
      return form ? workflows.publishedBindingsForForms(c, [form.formId]) : [];
    }),
  );

  /** `{ engine, bindings }`, or null when they cannot be read: the check is then left out. */
  async function load() {
    try {
      const [engine, published] = await Promise.all([people(), bindings()]);
      return { engine, bindings: published };
    } catch (error) {
      logger.warn({ err: error }, 'ExpenseHub: line managers not checked');
      return null;
    }
  }

  async function checkOne({ engine, bindings: published }, { personNumber, businessUnit }) {
    const candidates = effectiveBindings(published, {
      eventCode: 'SUBMIT',
      scopeValue: businessUnit ?? null,
      at: clock(),
    });
    if (candidates.length !== 1) return null;
    const { config } = candidates[0];
    const byRole = { REQUESTER: personNumber, ORGANIZATION: businessUnit };
    const values = Object.fromEntries(config.fields.map((f) => [f.key, byRole[f.role] ?? null]));
    const levels = (selectRoute(config, values)?.levels ?? []).filter((level) =>
      level.approvers.every((approver) => approver.type === 'SUPERVISOR'),
    );
    const ctx = { values, fields: config.fields, scopeValue: businessUnit ?? null };
    const resolved = [];
    for (const level of levels) {
      resolved.push(await engine.resolveLevel(null, { ...level, fyi: [] }, ctx));
    }
    const issues = blockingIssues(resolved);
    return {
      ok: issues.length === 0,
      levels: levels.length,
      problems: [...new Set(issues.map((issue) => issue.message))],
      // Accounts are Security Administration's; everything else is employee master data.
      contact: issues[0]?.code === 'APPROVER_NO_ACCOUNT' ? 'ADMIN' : 'HR',
    };
  }

  return {
    /** Starts reading what check() needs, to run beside other work. Never fails. */
    load,

    /**
     * personNumber → `{ ok, levels, problems, contact }` for `[{ personNumber, businessUnit }]`.
     * People are missing from it when the approval route cannot be told.
     */
    async check(employees) {
      const loaded = await load();
      const found = new Map();
      if (!loaded) return found;
      for (const employee of employees) {
        const result = await checkOne(loaded, employee);
        if (result) found.set(employee.personNumber, result);
      }
      return found;
    },
  };
}
