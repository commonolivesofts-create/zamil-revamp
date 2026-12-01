/*
 * Workflow Manager V2 — deleting deactivated forms and workflows. Only one no approval request
 * ever used can go (with its own set-up: mappings, versions, bindings); a used one is kept for
 * the approval history. Active ones must be deactivated first.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { setupLiveForm } from './helpers/wf2Live.js';

const levels = () => [{ ...defaultLevel('l1', 'Direct supervisor') }];

describe('V2 delete forms and workflows', () => {
  it('deletes a deactivated, unused form with its mapping and bindings', async () => {
    const { f, ok, form } = await setupLiveForm({ levels, generic: true });
    const active = await f.send('delete', `/forms/${form.formId}`);
    assert.equal(active.status, 409);
    assert.equal(active.body.error.code, 'FORM_ACTIVE');

    const current = ok(await f.get(`/forms/${form.formId}`));
    ok(
      await f.send('post', `/forms/${form.formId}/deactivate`, { rowVersion: current.rowVersion }),
    );
    assert.equal(
      (await f.send('delete', `/forms/${form.formId}`, undefined, 'viewer')).status,
      403,
    );
    assert.deepEqual(ok(await f.send('delete', `/forms/${form.formId}`)), {
      formId: form.formId,
      deleted: true,
    });
    const s = f.wf2.state();
    assert.equal(s.forms.length, 0);
    assert.equal(s.mappings.length, 0);
    assert.equal(s.bindings.length, 0);
    assert.equal(s.workflows.length, 1, 'the workflow itself stays');
    assert.equal((await f.get(`/forms/${form.formId}`)).status, 404);
  });

  it('keeps a form and a workflow that approval requests used', async () => {
    const { f, ok, form, submit } = await setupLiveForm({ levels, generic: true });
    await submit(1);
    const current = ok(await f.get(`/forms/${form.formId}`));
    ok(
      await f.send('post', `/forms/${form.formId}/deactivate`, { rowVersion: current.rowVersion }),
    );
    const res = await f.send('delete', `/forms/${form.formId}`);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'FORM_IN_USE');
    assert.match(res.body.error.message, /used by 1 approval request,/);

    const workflow = f.wf2.state().workflows[0];
    workflow.isActive = false;
    const wf = await f.send('delete', `/workflows/${workflow.workflowId}`);
    assert.equal(wf.status, 409);
    assert.equal(wf.body.error.code, 'WORKFLOW_IN_USE');
    assert.equal(f.wf2.state().forms.length, 1);
    assert.equal(f.wf2.state().workflows.length, 1);
  });

  it('deletes a deactivated, unused workflow with all its versions', async () => {
    const { f, ok } = await setupLiveForm({ levels, generic: true });
    const spare = ok(
      await f.send('post', '/workflows', { workflowCode: 'SPARE', workflowName: 'Spare' }),
      201,
    );
    const active = await f.send('delete', `/workflows/${spare.workflowId}`);
    assert.equal(active.body.error.code, 'WORKFLOW_ACTIVE');
    const current = ok(await f.get(`/workflows/${spare.workflowId}`));
    ok(
      await f.send('post', `/workflows/${spare.workflowId}/deactivate`, {
        rowVersion: current.rowVersion,
      }),
    );
    ok(await f.send('delete', `/workflows/${spare.workflowId}`));
    const s = f.wf2.state();
    assert.equal(s.workflows.length, 1);
    assert.ok(s.workflowVersions.every((v) => v.workflowId !== spare.workflowId));
    // The code is free again.
    ok(await f.send('post', '/workflows', { workflowCode: 'SPARE', workflowName: 'Again' }), 201);
  });
});
