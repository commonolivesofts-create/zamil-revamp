// API §10 setup endpoints: access, validation, business rules, history (FR-SET-01/04/05).
import request from 'supertest';
import { describe, expect, it } from './support/spec.js';
import { H, seededApp, signedIn } from './support/test-utils.js';
import { RETIRED_OPTIONS } from '../../src/modules/expense-hub/shared/index.js';

const newType = {
  typeCode: 'parking',
  name: 'Parking',
  nameAr: null,
  category: 'STANDARD',
  naturalAccount: '55240',
  defaultLimitSar: '50',
  limitAction: 'WARN',
  receiptOverSar: '0',
  justificationReq: false,
  attendeesReq: false,
  vatEligible: true,
  unit: null,
  unitRateSar: null,
  icon: 'parking-meter',
  sortOrder: 45,
  isPlaceholder: true,
  active: true,
};

const issuePaths = (res) => res.body.error.details.issues.map((i) => i.path);

describe('access (default deny)', () => {
  it('401 signed out, 403 for non-admins, 200 for the admin', async () => {
    const { app } = await seededApp();
    await request(app).get('/api/v1/setup/expense-types').expect(401);
    const accountant = await signedIn(app, '1005');
    await accountant.get('/api/v1/setup/expense-types').expect(403);
    await accountant.get('/api/v1/setup/options').expect(403);
    await accountant.post('/api/v1/setup/expense-types').set(H).send({}).expect(403);
    const admin = await signedIn(app, '1009');
    await admin.get('/api/v1/setup/expense-types').expect(200);
  });
});

describe('expense types (FR-POL-01)', () => {
  it('creates a type, upper-cases the code and records history', async () => {
    const { app } = await seededApp();
    const admin = await signedIn(app, '1009');
    const res = await admin.post('/api/v1/setup/expense-types').set(H).send(newType).expect(201);
    expect(res.body).toMatchObject({
      typeCode: 'PARKING',
      defaultLimitSar: '50.00',
      receiptOverSar: '0.00',
      version: 1,
    });

    const list = (await admin.get('/api/v1/setup/expense-types')).body;
    expect(list.items.map((t) => t.typeCode)).toContain('PARKING');

    const history = (await admin.get('/api/v1/admin/setup-history')).body;
    expect(history.items[0]).toMatchObject({
      tableName: 'EH_EXPENSE_TYPES',
      rowKey: 'PARKING',
      actor: { fullName: 'Yousef Al-Malki' },
      oldJson: null,
    });
    expect(history.items[0]?.newJson).not.toHaveProperty('version');
  });

  it('rejects a duplicate code, an unknown account and an invalid category set-up', async () => {
    const { app } = await seededApp();
    const admin = await signedIn(app, '1009');
    const dup = await admin
      .post('/api/v1/setup/expense-types')
      .set(H)
      .send({ ...newType, typeCode: 'MEALS' })
      .expect(400);
    expect(issuePaths(dup)).toEqual(['typeCode']);
    const account = await admin
      .post('/api/v1/setup/expense-types')
      .set(H)
      .send({ ...newType, naturalAccount: '99999' })
      .expect(400);
    expect(issuePaths(account)).toEqual(['naturalAccount']);
    const mileage = await admin
      .post('/api/v1/setup/expense-types')
      .set(H)
      .send({ ...newType, typeCode: 'KM2', category: 'MILEAGE' })
      .expect(400);
    expect(issuePaths(mileage)).toEqual(expect.arrayContaining(['unit', 'unitRateSar']));
  });

  it('updates with optimistic locking (API §1)', async () => {
    const { app } = await seededApp();
    const admin = await signedIn(app, '1009');
    const meals = (await admin.get('/api/v1/setup/expense-types')).body.items.find(
      (t) => t.typeCode === 'MEALS',
    );
    const { typeId, ...fields } = meals;
    delete fields.typeCode;
    delete fields.updatedAt;
    const ok = await admin
      .patch(`/api/v1/setup/expense-types/${typeId}`)
      .set(H)
      .send({ ...fields, defaultLimitSar: '175.5' })
      .expect(200);
    expect(ok.body).toMatchObject({ defaultLimitSar: '175.50', version: 2 });
    const stale = await admin
      .patch(`/api/v1/setup/expense-types/${typeId}`)
      .set(H)
      .send({ ...fields, defaultLimitSar: '200' })
      .expect(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
  });
});

describe('system options (FR-SET-01)', () => {
  async function option(admin, key, bu = '*') {
    const list = (await admin.get('/api/v1/setup/options')).body;
    return list.items.find((o) => o.optionKey === key && o.businessUnit === bu);
  }

  it('validates by key and keeps history', async () => {
    const { app } = await seededApp();
    const admin = await signedIn(app, '1009');
    const stale = await option(admin, 'RATE_STALE_DAYS');
    await admin
      .patch('/api/v1/setup/options/RATE_STALE_DAYS/*')
      .set(H)
      .send({ optionValue: 'lots', version: stale.version })
      .expect(400);
    const ok = await admin
      .patch('/api/v1/setup/options/RATE_STALE_DAYS/*')
      .set(H)
      .send({ optionValue: '10', version: stale.version })
      .expect(200);
    expect(ok.body).toMatchObject({ optionValue: '10', version: 2 });

    const acct = await option(admin, 'ACCT_INPUT_VAT', 'PKG');
    const wrongBu = await admin
      .patch('/api/v1/setup/options/ACCT_INPUT_VAT/PKG')
      .set(H)
      .send({ optionValue: 'IPP.001.110.13410.000.000000', version: acct.version })
      .expect(400);
    expect(wrongBu.body.error.message).toMatch(/must be FPP/); // PKG retains the historical COA company segment.

    const history = (await admin.get('/api/v1/admin/setup-history?table=EH_SYSTEM_OPTIONS')).body;
    expect(history.items).toHaveLength(1);
    expect(history.items[0]).toMatchObject({
      rowKey: 'RATE_STALE_DAYS|*',
      oldJson: { optionValue: '7' },
      newJson: { optionValue: '10' },
    });
  });
});

describe('options of the former approval engine', () => {
  it('are neither shown nor changed, whether or not their rows are still stored', async () => {
    const { app, data } = await seededApp();
    const row = { optionKey: 'CEO_THRESHOLD_SAR', businessUnit: '*' };
    await data.withTransaction((r) =>
      r.systemOptions.insert(
        { ...row, optionValue: '5000', valueType: 'NUMBER', description: 'x' },
        { actorId: null },
      ),
    );
    const admin = await signedIn(app, '1009');
    const { items } = (await admin.get('/api/v1/setup/options').expect(200)).body;
    expect(items.length).toBeGreaterThan(10);
    for (const key of RETIRED_OPTIONS) expect(items.map((o) => o.optionKey)).not.toContain(key);
    await admin
      .patch('/api/v1/setup/options/CEO_THRESHOLD_SAR/*')
      .set(H)
      .send({ optionValue: '7500', version: 1 })
      .expect(404);
    expect((await data.read((r) => r.systemOptions.get(row))).optionValue).toBe('5000');
  });

  it('nor are there routes for approval rules, roles or business-unit scope', async () => {
    const { app } = await seededApp();
    const admin = await signedIn(app, '1009');
    for (const path of ['setup/approval-rules', 'setup/role-assignments', 'setup/bu-scope']) {
      await admin.get(`/api/v1/${path}`).expect(404);
    }
    for (const path of ['approvals/inbox', 'dashboards/approver', 'ref/employees?q=al']) {
      await admin.get(`/api/v1/${path}`).expect(404);
    }
  });
});

describe('what the setup screens rely on', () => {
  it('names the field of a refused value and leaves no history for an unchanged save', async () => {
    const { app } = await seededApp();
    const admin = await signedIn(app, '1009');
    const rule = (await admin.get('/api/v1/setup/audit-rules').expect(200)).body.items.find(
      (r) => r.ruleCode === 'RANDOM_PCT',
    );
    const save = (patch, status) =>
      admin
        .patch('/api/v1/setup/audit-rules/RANDOM_PCT')
        .set(H)
        .send({
          paramNumber: rule.paramNumber,
          active: rule.active,
          version: rule.version,
          ...patch,
        })
        .expect(status);
    const refused = await save({ paramNumber: 150 }, 400);
    expect(refused.body.error.details.fields).toEqual({
      paramNumber: 'Enter a percentage between 0 and 100',
    });
    await save({}, 200);
    const history = await admin.get('/api/v1/admin/setup-history').expect(200);
    expect(history.body.items).toHaveLength(0);
  });
});

describe('audit rules (FR-AUD-01, OQ-33)', () => {
  it('validates the parameter per rule', async () => {
    const { app } = await seededApp();
    const admin = await signedIn(app, '1009');
    await admin
      .patch('/api/v1/setup/audit-rules/RANDOM_PCT')
      .set(H)
      .send({ paramNumber: 150, active: true, version: 1 })
      .expect(400);
    await admin
      .patch('/api/v1/setup/audit-rules/ANY_WARNING')
      .set(H)
      .send({ paramNumber: 5, active: true, version: 1 })
      .expect(400);
    const ok = await admin
      .patch('/api/v1/setup/audit-rules/TOTAL_GT')
      .set(H)
      .send({ paramNumber: 2500, active: true, version: 1 })
      .expect(200);
    expect(ok.body).toMatchObject({ ruleCode: 'TOTAL_GT', paramNumber: 2500, version: 2 });
  });
});

describe('reference data (API §3)', () => {
  it('serves enabled COA values to any signed-in user', async () => {
    const { app } = await seededApp();
    const employee = await signedIn(app, '1011');
    const res = await employee.get('/api/v1/ref/coa?segment=LOCATION').expect(200);
    expect(res.body.items.map((v) => v.value)).toEqual(['001', '002', '003']);
    const all = await employee
      .get('/api/v1/ref/coa?segment=LOCATION&includeDisabled=true')
      .expect(200);
    expect(all.body.items).toHaveLength(4);
  });
});
