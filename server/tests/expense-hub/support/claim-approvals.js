// The real Workflow Manager V2 engine for the claims of a test store: its services over the
// in-memory repositories of tests/helpers/wf2Fakes.js, set up by the same script as TEST
// (scripts/expense-hub-workflow-setup.js), with the claim's own form handler. A claim and its
// request change together, on both stores: the engine joins the transactions of the data layer,
// and its rows are put back when one rolls back.
import { setUp } from '../../../scripts/expense-hub-workflow-setup.js';
import {
  CLAIM_FORM_CODE,
  createClaimWorkflow,
} from '../../../src/modules/expense-hub/approvals/claimWorkflow.js';
import { registerClaimHandler } from '../../../src/modules/expense-hub/approvals/claimHandler.js';
import { SCHEMA } from '../../../src/modules/expense-hub/data/oracle/schema.js';
import { createFormsService } from '../../../src/modules/workflow-manager-v2/forms/forms.service.js';
import { createFormHandlerRegistry } from '../../../src/modules/workflow-manager-v2/integration/formHandlers.js';
import { createMappingService } from '../../../src/modules/workflow-manager-v2/mapping/mapping.service.js';
import { createPublication } from '../../../src/modules/workflow-manager-v2/publication/publication.service.js';
import { createResolverEngine } from '../../../src/modules/workflow-manager-v2/resolvers/resolverEngine.js';
import { createApprovalsService } from '../../../src/modules/workflow-manager-v2/runtime/approvals.service.js';
import { createSubmissionService } from '../../../src/modules/workflow-manager-v2/runtime/submission.service.js';
import {
  createWorkflowCompatibility,
  createWorkflowsService,
} from '../../../src/modules/workflow-manager-v2/workflows/workflows.service.js';
import { createAuthStore } from '../../helpers/authFakes.js';
import { installWf2 } from '../../helpers/wf2Fakes.js';
import { ROLE_GRANTS, rolesOf } from './access.js';
import { ddlTables } from './ddl.js';

const CEO = '1001';
/** Records approval decisions as an administrator of Workflow Manager V2 would. */
export const WORKFLOW_ADMIN = 'wf2-admin';

const quiet = () => {};
const logger = { info: quiet, warn: quiet, error: quiet, debug: quiet };

/** The rows the published mapping reads, through the repositories of either store. */
const SOURCES = {
  EH_REPORTS: ['reports', async (r, id) => [await r.reports.get(id)]],
  EH_EMPLOYEES: ['employees', async (r, id) => [await r.employees.get(id)]],
  EH_EXPENSES: ['expenses', (r, id) => r.expenses.listByReport(id)],
};

function toRow(entity, row, columns) {
  const byName = new Map(
    Object.entries(SCHEMA[entity].columns).map(([prop, c]) => [c.name.toUpperCase(), [prop, c]]),
  );
  return Object.fromEntries(
    columns.map((name) => {
      const [prop, { type }] = byName.get(name);
      const value = row[prop] ?? null;
      return [name, type === 'sar' && value !== null ? Number(value) / 100 : value];
    }),
  );
}

/**
 * @param {object} deps
 * @param {object} deps.data either data layer
 * @param {() => Date} [deps.clock]
 * @param {object} deps.authorizationService
 * @param {Function|null} [deps.notifyReady]
 */
export function createClaimApprovals({
  data,
  clock = () => new Date(),
  authorizationService,
  notifyReady = null,
}) {
  const store = createAuthStore();
  store.state.rbac = { modules: [{ moduleCode: 'EXPENSE_HUB', isActive: true }] };
  const wf2 = installWf2(store);
  const { repositories } = wf2;
  const repository = {
    ...repositories.runtime,
    // The double leaves out two columns of the instance that the claim page needs.
    async recordTimeline(...args) {
      const cycles = await repositories.runtime.recordTimeline(...args);
      return cycles.map((cycle) => {
        const { rowVersion, completedAt } = wf2
          .state()
          .instances.find((i) => i.instanceId === cycle.instanceId);
        return { ...cycle, rowVersion, completedAt: completedAt ?? null };
      });
    },
  };

  const transaction = data.withTransaction.bind(data);
  data.withTransaction = (fn) =>
    transaction(async (r) => {
      const before = structuredClone(store.state.wf2);
      try {
        return await fn(r);
      } catch (error) {
        store.state.wf2 = before;
        throw error;
      }
    });
  const db = {
    withConnection: (_pool, fn) => data.read((r) => r.onConnection(fn)),
    withTransaction: (_pool, fn) => data.withTransaction((r) => r.onConnection(fn)),
  };

  const dictionary = {
    ...repositories.dictionary,
    fetchRows: (connection, { object, columns, where }) =>
      data.on(connection, async (r) => {
        const [entity, find] = SOURCES[object];
        const rows = await find(r, Number(where[0].value));
        return rows.filter(Boolean).map((row) => toRow(entity, row, columns));
      }),
  };
  for (const object of Object.keys(SOURCES)) {
    const columns = [...ddlTables.get(object).columns].map(([name, { type }]) => ({
      name,
      dataType: type,
    }));
    wf2.addObject(object, {
      columns,
      uniqueKeys: [{ name: 'PK', kind: 'PRIMARY', columns: [columns[0].name] }],
    });
  }
  for (const roleCode of Object.keys(ROLE_GRANTS)) {
    wf2.addRole({ roleCode, roleName: roleCode, memberCount: 1 });
  }

  const handlers = createFormHandlerRegistry();
  const { forms, mappings, workflows, templates, delegations, directory } = repositories;
  const common = { ...db, logger, clock };
  const engine = {
    ...common,
    repository,
    workflows,
    templates,
    delegations,
    resolver: createResolverEngine({ repository: repositories.resolver }),
    handlers,
    recordException: async () => {},
  };
  const runtime = createSubmissionService({ ...engine, forms, mappings, dictionary });
  const approvals = createApprovalsService({
    ...engine,
    canRecover: async (actor) => actor.userId === WORKFLOW_ADMIN,
  });
  registerClaimHandler({
    registry: handlers,
    data,
    clock,
    workflow: createClaimWorkflow(runtime),
    authorizationService,
    notifyReady,
    accountOf: async (_connection, userId) =>
      data.read(async (r) => {
        const employee = await r.employees.getByPersonNumber(userId);
        return { employeeNumber: employee ? userId : null, name: 'Workflow administrator' };
      }),
  });

  const actor = (userId) => ({ userId, employeeNumber: userId });
  const people = [];

  return {
    runtime,
    handlers,
    wf2,
    service: approvals,
    actor,
    /** The employee master the engine resolves people from; a change applies at once. */
    people,

    /** Accounts for the people of the store, then the form, mapping and workflow, live. */
    async start() {
      for (const person of await data.read((r) => r.employees.list())) {
        const { personNumber: employeeNumber, fullName, personId, supervisorId } = person;
        store.addEmployee({ employeeNumber, fullName });
        store.addUser(employeeNumber, { userId: employeeNumber });
        const roles = rolesOf(employeeNumber);
        const entry = {
          employeeNumber,
          fullName,
          personId,
          supervisorPersonId: supervisorId,
          userId: employeeNumber,
          roles: Object.keys(roles),
          roleUnits: roles,
        };
        people.push(entry);
        wf2.addPerson(entry);
      }
      const publication = createPublication({ versions: repositories.versions });
      const { form } = await setUp(
        {
          forms: createFormsService({
            ...common,
            repository: forms,
            mappings,
            dictionary,
            handlers,
          }),
          mappings: createMappingService({
            ...common,
            repository: mappings,
            dictionary,
            forms,
            publication,
            workflowCompatibility: createWorkflowCompatibility({ repository: workflows, forms }),
          }),
          workflows: createWorkflowsService({
            ...common,
            repository: workflows,
            directory,
            forms,
            mappings,
            dictionary,
            resolver: engine.resolver,
            templates,
            delegations,
            publication,
          }),
        },
        { apply: true, goLive: true, ceo: [CEO], actor: actor(WORKFLOW_ADMIN), print: quiet },
      );
      return form;
    },

    /** The Go-live switch of the form. */
    setLive(live) {
      store.state.wf2.forms.find((f) => f.formCode === CLAIM_FORM_CODE).runtimeEnabled = live;
    },

    /** The people deciding on the claim now, in task order. */
    async holders(reportId) {
      const cycles = await data.read((r) => createClaimWorkflow(runtime).history(r, reportId));
      return (cycles.at(-1)?.tasks ?? []).filter((t) => t.status === 'OPEN');
    },

    /** Someone decides on their task in Workflow Manager V2, as the claim page does. */
    async decide(personNumber, reportId, action = 'APPROVE', comment = null) {
      const tasks = await this.holders(reportId);
      const task = tasks.find((t) => t.holderUserId === personNumber) ?? tasks[0];
      return approvals.decide(actor(personNumber), task.taskId, {
        action,
        comment,
        rowVersion: task.rowVersion,
      });
    },

    /** The claimant withdraws the request; WORKFLOW_ADMIN cancels it. */
    async cancel(userId, reportId, comment = 'Not needed any more') {
      const cycles = await data.read((r) => createClaimWorkflow(runtime).history(r, reportId));
      const { instanceId, rowVersion } = cycles.at(-1);
      return approvals.cancelRequest(actor(userId), instanceId, { comment, rowVersion });
    },
  };
}
