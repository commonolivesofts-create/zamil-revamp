/*
 * Workflow Manager V2 — M1 form registry and overview API, through the real Express app,
 * authentication, CSRF, RBAC guards and Joi validation, over the in-memory V2 repositories.
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import { BASE, setupWf2 } from './helpers/wf2Setup.js';

const FORM = {
  formCode: 'PERSONNEL_REQUISITION',
  formName: 'Personnel Requisition',
  moduleCode: 'HR_FORMS',
  businessOwner: 'HR Recruitment',
  detailRoute: '/hr/requisitions/:requisitionId',
  description: 'Request to hire a new employee.',
  triggerEvents: ['SUBMIT', 'RESUBMIT'],
};

const fakeHandler = (formCode) => ({
  formCode,
  canView: async () => true,
  applyStatus: async () => {},
});

describe('workflow manager V2 — form registry (M1)', () => {
  let f;
  beforeEach(async () => {
    f = await setupWf2({ handlers: [fakeHandler('PERSONNEL_REQUISITION')] });
  });

  const create = async (body = FORM) => {
    const res = await f.send('post', '/forms', body);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.data;
  };

  it('requires authentication and the V2 permission (default deny)', async () => {
    assert.equal((await request(f.app).get(`${BASE}/forms`)).status, 401);
    assert.equal((await f.get('/forms', 'nobody')).status, 403);
    assert.equal((await f.get('/forms', 'viewer')).status, 200);
    assert.equal((await f.send('post', '/forms', FORM, 'viewer')).status, 403);
  });

  it('rejects writes without the CSRF token', async () => {
    const res = await request(f.app)
      .post(`${BASE}/forms`)
      .set('Cookie', f.sessions.admin.cookie)
      .send(FORM);
    assert.equal(res.status, 403);
  });

  it('registers a form once and lists it', async () => {
    const form = await create();
    assert.equal(form.formCode, 'PERSONNEL_REQUISITION');
    assert.deepEqual(form.triggerEvents, ['SUBMIT', 'RESUBMIT']);
    assert.equal(form.isActive, true);
    assert.equal(form.runtimeEnabled, false);
    assert.equal(form.handlerRegistered, true);
    assert.equal(form.rowVersion, 1);

    const duplicate = await f.send('post', '/forms', FORM);
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.error.code, 'FORM_CODE_EXISTS');

    const list = await f.get('/forms?search=requisition');
    assert.equal(list.status, 200);
    assert.equal(list.body.pagination.total, 1);
    assert.equal(list.body.data[0].moduleName, 'HR Forms');
  });

  it('validates module, code, route and events', async () => {
    const cases = [
      { ...FORM, moduleCode: 'WORKFLOW_MANAGER_V2' },
      { ...FORM, moduleCode: 'WORKFLOW_MANAGER' },
      { ...FORM, moduleCode: 'RETIRED_MODULE' },
      { ...FORM, moduleCode: 'UNKNOWN' },
      { ...FORM, formCode: 'lower_case' },
      { ...FORM, detailRoute: 'https://evil.example/x' },
      { ...FORM, triggerEvents: [] },
      { ...FORM, triggerEvents: ['APPROVE'] },
      { ...FORM, unexpected: true },
    ];
    for (const body of cases) {
      const res = await f.send('post', '/forms', body);
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    assert.equal(f.wf2.state().forms.length, 0);
  });

  it('updates with optimistic locking', async () => {
    const form = await create();
    const rest = { ...FORM };
    delete rest.formCode;
    const ok = await f.send('put', `/forms/${form.formId}`, {
      ...rest,
      formName: 'Personnel Requisition (HR)',
      rowVersion: 1,
    });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.data.formName, 'Personnel Requisition (HR)');
    assert.equal(ok.body.data.rowVersion, 2);

    const staleRes = await f.send('put', `/forms/${form.formId}`, { ...rest, rowVersion: 1 });
    assert.equal(staleRes.status, 409);
    assert.equal(staleRes.body.error.code, 'STALE_RECORD');

    const missing = await f.send('put', '/forms/999', { ...rest, rowVersion: 1 });
    assert.equal(missing.status, 404);
  });

  it('deactivates and reactivates a form', async () => {
    const form = await create();
    const off = await f.send('post', `/forms/${form.formId}/deactivate`, { rowVersion: 1 });
    assert.equal(off.status, 200);
    assert.equal(off.body.data.isActive, false);
    const on = await f.send('post', `/forms/${form.formId}/activate`, { rowVersion: 2 });
    assert.equal(on.body.data.isActive, true);
  });

  it('refuses live execution until the form is ready and single-engine is confirmed', async () => {
    const form = await create();
    const res = await f.send('post', `/forms/${form.formId}/runtime/enable`, { rowVersion: 1 });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'RUNTIME_NOT_READY');
    const reasons = res.body.error.details.map((d) => d.message);
    assert.ok(reasons.includes('NO_PUBLISHED_WORKFLOW'));
    assert.ok(reasons.includes('SINGLE_ENGINE_NOT_CONFIRMED'));
    assert.ok(!reasons.includes('FORM_HANDLER_NOT_REGISTERED'));

    const other = await create({ ...FORM, formCode: 'TRANSFER_REQUEST' });
    const res2 = await f.send('post', `/forms/${other.formId}/runtime/enable`, {
      rowVersion: 1,
      confirmation: true,
    });
    const reasons2 = res2.body.error.details.map((d) => d.message);
    // No code handler: the generic connection serves it once its data mapping is published.
    assert.ok(reasons2.includes('MAPPING_NOT_PUBLISHED'));
    assert.ok(!reasons2.includes('FORM_HANDLER_NOT_REGISTERED'));
    assert.equal(
      f.wf2.state().forms.every((x) => !x.runtimeEnabled),
      true,
    );
  });

  it('turns a failed write into a rollback with no partial change', async () => {
    const form = await create();
    f.wf2.failNext('updateForm');
    const rest = { ...FORM };
    delete rest.formCode;
    const res = await f.send('put', `/forms/${form.formId}`, { ...rest, rowVersion: 1 });
    assert.equal(res.status, 500);
    assert.equal(f.wf2.state().forms[0].rowVersion, 1);
  });

  it('lists only non-protected active modules', async () => {
    const res = await f.get('/lookups/modules');
    assert.equal(res.status, 200);
    const codes = res.body.data.map((m) => m.moduleCode);
    assert.ok(codes.includes('HR_FORMS'));
    for (const hidden of [
      'WORKFLOW_MANAGER',
      'WORKFLOW_MANAGER_V2',
      'SECURITY_ADMINISTRATION',
      'RETIRED_MODULE',
    ]) {
      assert.ok(!codes.includes(hidden), hidden);
    }
  });

  it('offers catalogue resources as form codes, with their name and module', async () => {
    const hr = f.store.state.rbac.modules.find((m) => m.moduleCode === 'HR_FORMS');
    const security = f.store.state.rbac.modules.find(
      (m) => m.moduleCode === 'SECURITY_ADMINISTRATION',
    );
    f.rbac.addResource(hr, 'PERSONNEL_REQUISITION', { resourceName: 'Personnel Requisition' });
    f.rbac.addResource(hr, 'EXAMPLE_FORM', { resourceName: 'Example Form' });
    f.rbac.addResource(hr, 'bad-code', { resourceName: 'Not a valid code' });
    f.rbac.addResource(security, 'ROLES', { resourceName: 'Roles' });
    const form = await create();

    const res = await f.get('/lookups/form-codes');
    assert.equal(res.status, 200);
    const byCode = Object.fromEntries(res.body.data.map((item) => [item.formCode, item]));
    assert.deepEqual(byCode.EXAMPLE_FORM, {
      formCode: 'EXAMPLE_FORM',
      formName: 'Example Form',
      moduleCode: 'HR_FORMS',
      moduleName: 'HR Forms',
      registeredFormId: null,
    });
    assert.equal(byCode.PERSONNEL_REQUISITION.registeredFormId, form.formId);
    assert.ok(!byCode['bad-code'], 'codes the registry would refuse are not offered');
    assert.ok(!byCode.ROLES, 'protected modules are hidden');
  });

  it('reports persisted overview counts', async () => {
    await create();
    const res = await f.get('/overview', 'viewer');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.forms.total, 1);
    assert.equal(res.body.data.forms.runtimeEnabled, 0);
    assert.equal(res.body.data.pendingReviews, 0);
  });
});
