import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FORM,
  MAPPING,
  WORKFLOW,
  buildBindings,
  buildDesign,
  parseArguments,
  setUp,
} from '../scripts/expense-hub-workflow-setup.js';
import { formCreateBodySchema } from '../src/modules/workflow-manager-v2/forms/forms.validation.js';
import { mappingConfigSchema } from '../src/modules/workflow-manager-v2/mapping/mapping.validation.js';
import {
  designSchema,
  workflowCreateBodySchema,
} from '../src/modules/workflow-manager-v2/workflows/workflows.validation.js';
import {
  selectRoute,
  validateDesign,
} from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';

const valid = (schema, value) => assert.equal(schema.validate(value).error, undefined);

describe('Expense Hub workflow setup script', () => {
  it('writes a form, mapping and workflow the Workflow Manager V2 pages would accept', () => {
    valid(formCreateBodySchema, FORM);
    valid(mappingConfigSchema, MAPPING);
    valid(workflowCreateBodySchema, WORKFLOW);
    const design = buildDesign(['2280']);
    valid(designSchema, design);
    assert.deepEqual(
      validateDesign(design, WORKFLOW.designMode).filter((f) => f.severity === 'ERROR'),
      [],
    );
    const keys = MAPPING.fields.map((f) => f.key);
    for (const { fieldMap } of buildBindings('7')) {
      for (const [own, mapped] of Object.entries(fieldMap)) {
        assert.ok(design.fields.some((f) => f.key === own));
        assert.ok(keys.includes(mapped));
      }
    }
  });

  it('sends a claim through the managers, except the claim of the CEO', () => {
    const design = buildDesign(['2280']);
    const names = (requester) => selectRoute(design, { requester }).levels.map((l) => l.id);
    assert.deepEqual(names('2280'), ['financeManager', 'accountant']);
    assert.deepEqual(names('2172'), [
      'manager1',
      'manager2',
      'manager3',
      'manager4',
      'manager5',
      'financeManager',
      'accountant',
    ]);
    const levels = design.routes.flatMap((r) => r.levels);
    assert.ok(levels.every((l) => l.excludeRequester));
    const [first, ...above] = levels.filter((l) => l.id.startsWith('manager'));
    assert.equal(first.approvers[0].optional, false);
    assert.ok(above.every((l) => l.approvers[0].optional));
  });

  it('needs the TEST target and the CEO, and goes live only together with --apply', () => {
    assert.deepEqual(parseArguments(['--target=TEST', '--ceo=2280', '--apply']), {
      apply: true,
      goLive: false,
      ceo: ['2280'],
    });
    for (const argv of [
      ['--ceo=2280'],
      ['--target=TEST'],
      ['--target=TEST', '--ceo=2280', '--go-live'],
      ['--target=TEST', '--ceo=22 80'],
      ['--target=PROD', '--ceo=2280'],
    ]) {
      assert.throws(() => parseArguments(argv), { name: 'TargetRefused' });
    }
  });

  const fake = ({ form = null, mappings = [], versions = null, runtimeEnabled = false } = {}) => {
    const calls = [];
    const call = (name, result) => async () => (calls.push(name), result);
    const saved = { formId: '7', formCode: FORM.formCode, rowVersion: 1, runtimeEnabled };
    const workflow = {
      workflowId: '3',
      versions: versions ?? [{ workflowVersionId: '4', lifecycleState: 'DRAFT', rowVersion: 1 }],
    };
    return {
      calls,
      services: {
        forms: {
          listForms: async () => ({ items: form ? [saved] : [] }),
          getForm: async () => saved,
          createForm: call('createForm', saved),
          setRuntime: call('setRuntime', saved),
        },
        mappings: {
          listMappings: async () => mappings,
          getMapping: async () => ({ mappingId: '9', rowVersion: 1, findings: [] }),
          createMapping: call('createMapping', { mappingId: '9' }),
          transition: call('publishMapping'),
        },
        workflows: {
          listWorkflows: async () => ({
            items: versions ? [{ workflowId: '3', workflowCode: WORKFLOW.workflowCode }] : [],
          }),
          getWorkflow: async () => workflow,
          createWorkflow: call('createWorkflow', workflow),
          updateVersion: call('updateVersion', { rowVersion: 2, findings: [] }),
          transition: call('publishWorkflow'),
        },
      },
    };
  };
  const options = { ceo: ['2280'], actor: { userId: '1' }, print: () => {} };

  it('writes nothing in a dry run', async () => {
    const { calls, services } = fake();
    await setUp(services, { ...options, apply: false, goLive: false });
    assert.deepEqual(calls, []);
  });

  it('creates and publishes what is missing, and goes live only when asked', async () => {
    const parts = [
      'createForm',
      'createMapping',
      'publishMapping',
      'createWorkflow',
      'updateVersion',
      'publishWorkflow',
    ];
    const first = fake();
    await setUp(first.services, { ...options, apply: true, goLive: false });
    assert.deepEqual(first.calls, parts);
    const second = fake();
    await setUp(second.services, { ...options, apply: true, goLive: true });
    assert.deepEqual(second.calls, [...parts, 'setRuntime']);
  });

  it('never changes what administrators already published', async () => {
    const { calls, services } = fake({
      form: true,
      mappings: [{ lifecycleState: 'PUBLISHED' }],
      versions: [{ lifecycleState: 'PUBLISHED' }],
      runtimeEnabled: true,
    });
    await setUp(services, { ...options, apply: true, goLive: true });
    assert.deepEqual(calls, []);
  });
});
