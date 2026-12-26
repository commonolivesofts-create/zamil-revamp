// Sets up the approval of Expense Hub claims in Workflow Manager V2, on TEST:
//
//   node --env-file-if-exists=.env scripts/expense-hub-workflow-setup.js --target=TEST --ceo=<number>
//   … --apply              registers the form, publishes its mapping and workflow
//   … --apply --go-live    also switches the form live
//
// Without --apply nothing is written. --ceo names the employee nobody is above: their own claims
// skip the line-manager levels.
//
// It writes through the Workflow Manager V2 services, so the same checks run as in its pages. Each
// part is created only when it is missing: a published mapping or workflow is never changed here,
// because administrators own it from then on (Workflow Manager V2 → Workflows).
// EXPENSE_HUB_WORKFLOW_ACTOR is the user id recorded as the author; it must be an active account
// (the bootstrap administrator, 1, by default).
// Design: docs/expensehub/merge/WORKFLOW-AND-ACCESS.md.
import { pathToFileURL } from 'node:url';
import { TargetRefused, assertTestDatabase, parseTestTarget } from './lib/testTarget.js';

export const FORM = Object.freeze({
  formCode: 'EXPENSE_CLAIM',
  formName: 'Expense Claim',
  moduleCode: 'EXPENSE_HUB',
  businessOwner: 'Finance',
  detailRoute: '/hr/expense-hub/reports/:reportId',
  description: 'Employee expense report. Approved here; audited and paid in Expense Hub.',
  triggerEvents: ['SUBMIT', 'RESUBMIT'],
});

const field = (key, label, source, column, type, role = null) => ({
  key,
  label,
  source,
  column,
  type,
  role,
});

export const MAPPING = Object.freeze({
  mode: 'ADVANCED',
  main: { object: 'EH_REPORTS', key: ['REPORT_ID'], keyAttested: false },
  lookups: [
    {
      id: 'claimant',
      label: 'Claimant',
      parent: 'main',
      object: 'EH_EMPLOYEES',
      join: [{ parentColumn: 'PERSON_ID', column: 'PERSON_ID' }],
      required: true,
    },
  ],
  lines: [
    {
      id: 'expenses',
      label: 'Expenses',
      object: 'EH_EXPENSES',
      join: [{ parentColumn: 'REPORT_ID', column: 'REPORT_ID' }],
      orderBy: [{ column: 'LINE_NO', dir: 'ASC' }],
      maxRows: 200,
    },
  ],
  fields: [
    field('requester', 'Employee number', 'claimant', 'PERSON_NUMBER', 'STRING', 'REQUESTER'),
    field('claimantName', 'Employee', 'claimant', 'FULL_NAME', 'STRING'),
    field('reportNumber', 'Claim number', 'main', 'REPORT_NUMBER', 'STRING', 'RECORD_REFERENCE'),
    field('purpose', 'Purpose', 'main', 'PURPOSE', 'STRING', 'TITLE'),
    field('reportDate', 'Claim date', 'main', 'REPORT_DATE', 'DATE', 'REQUEST_DATE'),
    field('businessUnit', 'Business unit', 'main', 'BUSINESS_UNIT', 'STRING', 'ORGANIZATION'),
    field('totalSar', 'Total (SAR)', 'main', 'TOTAL_SAR', 'NUMBER', 'AMOUNT'),
    field('expenseDate', 'Date', 'expenses', 'EXPENSE_DATE', 'DATE'),
    field('merchant', 'Merchant', 'expenses', 'MERCHANT', 'STRING'),
    field('expenseDescription', 'Description', 'expenses', 'DESCRIPTION', 'STRING'),
    field('expenseAmount', 'Amount (SAR)', 'expenses', 'AMOUNT_SAR', 'NUMBER'),
  ],
  // Returned, withdrawn and cancelled claims become drafts again; the claim's own handler does that.
  status: {
    column: 'STATUS',
    values: {
      DRAFT: 'DRAFT',
      IN_PROCESS: 'PENDING_APPROVAL',
      APPROVED: 'READY_FOR_PAYMENT',
      REJECTED: 'REJECTED',
      RETURNED: null,
      CANCELLED: null,
    },
  },
  scope: { type: 'FIELD', field: 'businessUnit' },
});

export const WORKFLOW = Object.freeze({
  workflowCode: 'EXPENSE_CLAIM_APPROVAL',
  workflowName: 'Expense Claim approval',
  description: 'Line managers up to the top, the Finance Manager, then the Accountant (audit).',
  designMode: 'ADVANCED',
});

/** Mapped header fields the workflow uses, under the same keys. */
const WORKFLOW_FIELDS = [
  'requester',
  'claimantName',
  'reportNumber',
  'purpose',
  'reportDate',
  'businessUnit',
  'totalSar',
];

const level = (id, name, approver, extra = {}) => ({
  id,
  name,
  mode: 'ANY',
  quorum: null,
  rejectionPolicy: 'FIRST_REJECTION',
  // A manager who is also the Finance Manager or Accountant decides at both levels, as before.
  skipIfSameAsPrevious: false,
  // Nobody approves their own claim (their manager does instead).
  excludeRequester: true,
  approvers: [approver],
  fyi: [],
  actions: ['APPROVE', 'REJECT', 'RETURN', 'RFI', 'FORWARD'],
  commentRequired: ['REJECT', 'RETURN', 'FORWARD'],
  sla: { dueHours: null, reminderEveryHours: null, escalateAfterHours: null, escalateTo: null },
  ...extra,
});

/** The deepest supervisor level Workflow Manager V2 follows. */
const MANAGER_LEVELS = 5;

const managers = () =>
  Array.from({ length: MANAGER_LEVELS }, (_, i) =>
    level(`manager${i + 1}`, i ? `Line manager, level ${i + 1}` : 'Line manager', {
      type: 'SUPERVISOR',
      depth: i + 1,
      field: 'requester',
      // The first manager must exist; above that the chain ends at the top of the company.
      optional: i > 0,
    }),
  );

const finance = () => [
  level('financeManager', 'Finance Manager', {
    type: 'ROLE',
    roleCode: 'EXPENSE_HUB_FIN_APPROVER',
  }),
  level('accountant', 'Accountant', { type: 'ROLE', roleCode: 'EXPENSE_HUB_ACCOUNTANT' }),
];

/**
 * @param {string[]} topEmployees employee numbers with nobody above them, whose own claims skip
 *   the line-manager levels
 */
export function buildDesign(topEmployees) {
  const standard = {
    id: 'standard',
    name: 'Standard claim',
    condition: null,
    levels: [...managers(), ...finance()],
  };
  const top = {
    id: 'topOfCompany',
    name: 'Claim of the CEO',
    condition: {
      op: 'AND',
      rules: [{ field: 'requester', operator: 'IN', value: null, values: topEmployees }],
    },
    levels: finance(),
  };
  return {
    fields: WORKFLOW_FIELDS.map((key) => {
      const { label, type, role } = MAPPING.fields.find((f) => f.key === key);
      return { key, label, type, role };
    }),
    routes: topEmployees.length ? [top, standard] : [standard],
    noMatch: 'EXCEPTION',
    emails: {},
    emailOverrides: [],
  };
}

export const buildBindings = (formId) =>
  FORM.triggerEvents.map((eventCode) => ({
    formId,
    eventCode,
    scopeKey: '*',
    fieldMap: Object.fromEntries(WORKFLOW_FIELDS.map((key) => [key, key])),
  }));

const CEO = /^--ceo=([A-Za-z0-9-]{1,60})$/;

/** `--ceo=<employee number>` (repeatable) names who has nobody above them. */
export function parseArguments(argv) {
  const ceo = argv.flatMap((arg) => CEO.exec(arg)?.[1] ?? []);
  const flags = parseTestTarget(
    argv.filter((arg) => !CEO.test(arg)),
    ['--apply', '--go-live'],
  );
  if (!ceo.length) throw new TargetRefused('--ceo=<employee number> is required');
  if (flags.has('--go-live') && !flags.has('--apply')) {
    throw new TargetRefused('--go-live needs --apply');
  }
  return { apply: flags.has('--apply'), goLive: flags.has('--go-live'), ceo };
}

const problems = (findings) => findings.map((f) => `    ${f.severity} ${f.path}: ${f.message}`);

/**
 * @param {object} services { forms, mappings, workflows } of Workflow Manager V2
 * @param {{ apply: boolean, goLive: boolean, ceo: string[], actor: object, print: Function }} options
 */
export async function setUp(services, { apply, goLive, ceo, actor, print }) {
  const { forms, mappings, workflows } = services;
  const found = await forms.listForms({ page: 1, pageSize: 10, search: FORM.formCode });
  let form = found.items.find((f) => f.formCode === FORM.formCode) ?? null;
  print(form ? `Form ${FORM.formCode}: registered` : `Form ${FORM.formCode}: to register`);
  if (!form) {
    if (!apply) {
      print('Mapping and workflow: to create after the form');
      return { form: null };
    }
    form = await forms.createForm(actor, FORM);
  }

  const versions = await mappings.listMappings(form.formId);
  if (versions.some((m) => m.lifecycleState === 'PUBLISHED')) print('Data mapping: published');
  else if (!apply) print('Data mapping: to publish');
  else {
    const draft =
      versions.find((m) => m.lifecycleState === 'DRAFT') ??
      (await mappings.createMapping(actor, form.formId, { config: MAPPING }));
    const current = await mappings.getMapping(form.formId, draft.mappingId);
    problems(current.findings).forEach((line) => print(line));
    await mappings.transition(actor, form.formId, draft.mappingId, 'PUBLISH_DIRECT', {
      rowVersion: current.rowVersion,
      comment: null,
    });
    print('Data mapping: published now');
  }

  const listed = await workflows.listWorkflows({
    page: 1,
    pageSize: 10,
    search: WORKFLOW.workflowCode,
    sortBy: 'WORKFLOW_NAME',
    sortDir: 'ASC',
  });
  const existing = listed.items.find((w) => w.workflowCode === WORKFLOW.workflowCode);
  let workflow = existing ? await workflows.getWorkflow(existing.workflowId) : null;
  if (workflow?.versions.some((v) => v.lifecycleState === 'PUBLISHED'))
    print('Workflow: published');
  else if (!apply) print('Workflow: to publish');
  else {
    workflow ??= await workflows.createWorkflow(actor, WORKFLOW);
    const draft = workflow.versions.find((v) => v.lifecycleState === 'DRAFT');
    const saved = await workflows.updateVersion(
      actor,
      workflow.workflowId,
      draft.workflowVersionId,
      {
        designMode: WORKFLOW.designMode,
        config: buildDesign(ceo),
        bindings: buildBindings(form.formId),
        effectiveFrom: null,
        effectiveTo: null,
        rowVersion: draft.rowVersion,
      },
    );
    problems(saved.findings).forEach((line) => print(line));
    await workflows.transition(
      actor,
      workflow.workflowId,
      draft.workflowVersionId,
      'PUBLISH_DIRECT',
      { rowVersion: saved.rowVersion, comment: null },
    );
    print('Workflow: published now');
  }

  form = await forms.getForm(form.formId);
  if (form.runtimeEnabled) print('Live: yes');
  else if (!goLive) print('Live: no (submitting a claim is refused until it is)');
  else {
    await forms.setRuntime(actor, form.formId, true, {
      rowVersion: form.rowVersion,
      confirmation: true,
      note: 'Expense Hub has no approval engine of its own any more.',
    });
    print('Live: switched on now');
  }
  return { form };
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const { config } = await import('../src/config/index.js');
  const { closeDatabase, createPool, POOLS, withConnection } =
    await import('../src/database/oracle.js');
  const wf2 = '../src/modules/workflow-manager-v2';
  const { createFormsService } = await import(`${wf2}/forms/forms.service.js`);
  const { createMappingService } = await import(`${wf2}/mapping/mapping.service.js`);
  const { createWorkflowCompatibility, createWorkflowsService } = await import(
    `${wf2}/workflows/workflows.service.js`
  );
  const { createFormHandlerRegistry } = await import(`${wf2}/integration/formHandlers.js`);
  // The server registers the real handler; here it only says that the form has one.
  const refuse = () => Promise.reject(new Error('The setup script does not run approvals.'));
  const handlers = createFormHandlerRegistry([
    { formCode: FORM.formCode, canView: refuse, applyStatus: refuse },
  ]);
  try {
    await createPool(POOLS.LOW);
    const name = await withConnection(POOLS.LOW, (c) => assertTestDatabase(c, config.env));
    const actor = { userId: process.env.EXPENSE_HUB_WORKFLOW_ACTOR || '1' };
    console.log(`${options.apply ? 'Apply' : 'Dry run'} on ${name} as user ${actor.userId}`);
    await setUp(
      {
        forms: createFormsService({ handlers }),
        mappings: createMappingService({ workflowCompatibility: createWorkflowCompatibility({}) }),
        workflows: createWorkflowsService({}),
      },
      { ...options, actor, print: (line) => console.log(`  ${line}`) },
    );
    if (!options.apply) console.log('Nothing was written. Add --apply to write.');
  } finally {
    await closeDatabase();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof TargetRefused ? `Refused: ${error.message}` : error);
    process.exitCode = 1;
  }
}
