// Lives here, not in client/tests: it runs server code, whose packages the client job does not install.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as server from '../../src/modules/expense-hub/shared/index.js';
import * as schemas from '../../src/modules/expense-hub/validation/schemas.js';
import { validateOption } from '../../src/modules/expense-hub/setup/setup.service.js';
import { SYSTEM_OPTIONS } from '../../src/modules/expense-hub/data/seed/setup-data.js';
import * as setup from '../../../client/src/features/expense-hub/pages/setup/setupModel.js';
import * as types from '../../../client/src/features/expense-hub/pages/setup/expenseTypeModel.js';
import * as audit from '../../../client/src/features/expense-hub/pages/setup/auditRuleModel.js';
import * as options from '../../../client/src/features/expense-hub/pages/setup/optionModel.js';
import * as history from '../../../client/src/features/expense-hub/pages/setup/historyModel.js';

const same = (actual, expected) => assert.deepEqual([...actual].sort(), [...expected].sort());

test('the lists are the same as the server module', () => {
  same(setup.BUSINESS_UNITS, server.BUSINESS_UNITS);
  same(Object.keys(types.CATEGORY_LABEL), server.EXPENSE_CATEGORIES);
  same(Object.keys(types.LIMIT_ACTION_LABEL), server.LIMIT_ACTIONS);
  same(Object.keys(audit.AUDIT_RULES), server.AUDIT_RULE_CODES);
  // The history filter may only ask for tables the server knows.
  for (const table of Object.keys(history.SETUP_LABEL))
    assert.ok(server.SETUP_TABLES.includes(table), table);
  same(
    Object.keys(options.OPTIONS),
    new Set(
      SYSTEM_OPTIONS.map((row) => row.optionKey).filter((key) => !options.REPLACED.includes(key)),
    ),
  );
});

/* ---- problems of a refused save ---- */

test('a refused save goes to its field, the form, or a reload', () => {
  const refused = (code, message, details = [], status = 400) => ({
    status,
    code,
    message,
    details,
  });
  const field = { field: 'name', message: 'Enter a name' };
  assert.deepEqual(
    setup.saveProblem(refused('VALIDATION', 'Check the fields', [field]), ['name']),
    {
      stale: false,
      fields: { name: 'Enter a name' },
      message: '',
    },
  );
  // The setup service names no field for its own checks: the text must still be shown.
  assert.equal(
    setup.saveProblem(refused('VALIDATION', 'The code MEALS is already used'), ['typeCode'])
      .message,
    'The code MEALS is already used',
  );
  assert.match(
    setup.saveProblem(refused('VALIDATION', 'Check', [field]), ['typeCode']).message,
    /Enter a name/,
  );
  const conflict = setup.saveProblem(refused('VERSION_CONFLICT', 'raw', [], 409));
  assert.deepEqual([conflict.stale, conflict.message], [true, setup.STALE]);
  assert.equal(setup.saveProblem(refused('NOT_FOUND', 'Rule not found', [], 404)).stale, true);
});

test('typed amounts become what the API stores', () => {
  assert.equal(setup.amountIn('1,500.5'), '1500.50');
  assert.equal(setup.amountIn(' '), null);
  assert.equal(setup.amountIn('0'), '0.00');
  for (const bad of ['abc', '-5', '1.234']) assert.equal(setup.amountIn(bad), undefined, bad);
  assert.equal(setup.amountOut('500.00'), '500');
  assert.equal(setup.amountOut(null), '');
});

/* ---- expense types ---- */

const storedType = {
  typeId: 1,
  typeCode: 'MEALS',
  name: 'Meals',
  nameAr: null,
  category: 'STANDARD',
  naturalAccount: '55210',
  defaultLimitSar: '350.00',
  limitAction: 'BLOCK',
  receiptOverSar: '50.00',
  justificationReq: false,
  attendeesReq: true,
  vatEligible: true,
  unit: null,
  unitRateSar: null,
  icon: 'utensils',
  sortOrder: 10,
  isPlaceholder: true,
  active: true,
  version: 4,
  updatedAt: '2026-10-18T07:00:00.000Z',
};

test('an unchanged expense type sends every editable field back as it is', () => {
  for (const type of [
    storedType,
    { ...storedType, receiptOverSar: null, defaultLimitSar: null, nameAr: 'وجبات' },
    { ...storedType, category: 'MILEAGE', unit: 'KM', unitRateSar: '0.7500' },
  ]) {
    const body = types.typeBody(types.typeDraft(type), type);
    assert.deepEqual(types.typeProblems(types.typeDraft(type), false), {});
    const parsed = schemas.expenseTypeUpdateSchema.parse(body);
    for (const key of Object.keys(parsed)) {
      if (key === 'unitRateSar') assert.equal(Number(parsed[key]), Number(type[key]));
      else assert.equal(parsed[key], type[key], key);
    }
  }
});

test('a new expense type passes the server schema, with receipts always needed', () => {
  const draft = types.typeDraft(null);
  assert.deepEqual(Object.keys(types.typeProblems(draft, true)).sort(), [
    'name',
    'naturalAccount',
    'typeCode',
  ]);
  const values = { ...draft, typeCode: 'GIFTS', name: ' Gifts ', naturalAccount: '55201' };
  assert.deepEqual(types.typeProblems(values, true), {});
  const parsed = schemas.expenseTypeCreateSchema.parse(types.typeBody(values, null));
  assert.equal(parsed.name, 'Gifts');
  assert.equal(server.parseSar(parsed.receiptOverSar), 0);
});

test('mileage needs a rate and a standard type drops it', () => {
  const values = { ...types.typeDraft(storedType), category: 'MILEAGE' };
  assert.ok(types.typeProblems(values, false).unitRateSar);
  assert.ok(types.typeProblems({ ...values, unitRateSar: '0' }, false).unitRateSar);
  const back = { ...values, unitRateSar: '0.75', category: 'STANDARD' };
  const body = types.typeBody(back, storedType);
  assert.deepEqual([body.unit, body.unitRateSar], [null, null]);
});

test('expense type filters, texts and account choices', () => {
  assert.equal(types.matchType(storedType, { status: 'placeholder' }), true);
  assert.equal(types.matchType(storedType, { status: 'inactive' }), false);
  assert.equal(types.matchType(storedType, { category: 'MILEAGE' }), false);
  assert.equal(types.receiptText({ receiptOverSar: null }), 'Never');
  assert.equal(types.receiptText({ receiptOverSar: '0.00' }), 'Always');
  assert.equal(types.receiptText(storedType), 'Above SAR 50.00');
  const accounts = [
    { value: '55210', description: 'Meals', enabled: true },
    { value: '55999', description: 'Closed', enabled: false },
    { value: '21510', description: 'Liability', enabled: true },
  ];
  assert.deepEqual(
    types.accountChoices(accounts, '').map((choice) => choice.value),
    ['55210'],
  );
  assert.equal(types.accountChoices(accounts, '55999')[0].value, '55999');
});

/* ---- audit rules ---- */

test('audit rule parameters: SAR, percent or none', () => {
  assert.deepEqual(audit.readParam('ANY_WARNING', 'ignored'), { value: null });
  assert.deepEqual(audit.readParam('TOTAL_GT', '3,000'), { value: 3000 });
  assert.deepEqual(audit.readParam('RANDOM_PCT', '0'), { value: 0 });
  for (const bad of ['', '101', 'x']) assert.ok(audit.readParam('RANDOM_PCT', bad).problem, bad);
  assert.ok(audit.readParam('TOTAL_GT', '1000001').problem);
  schemas.auditRuleUpdateSchema.parse({ paramNumber: 3000, active: true, version: 1 });
});

/* ---- options ---- */

test('every stored option is shown exactly once, unknown ones under General, replaced ones not', () => {
  const rows = [
    ...SYSTEM_OPTIONS,
    { optionKey: 'NEW_ONE', businessUnit: '*', valueType: 'STRING', description: 'Something new' },
  ];
  const groups = options.optionGroups(rows);
  const shown = [
    ...groups.flatMap((group) => group.rows),
    ...options.unitTable(rows).flatMap((line) => line.cells.filter(Boolean)),
  ].map(options.optionId);
  same(
    shown,
    rows.filter((row) => !options.REPLACED.includes(row.optionKey)).map(options.optionId),
  );
  assert.deepEqual(
    options.optionGroups([
      { optionKey: 'CEO_THRESHOLD_SAR', businessUnit: '*', valueType: 'NUMBER', optionValue: '1' },
    ]),
    [],
    'a row left from before the workflow is not a setting any more',
  );
  assert.ok(groups[0].rows.some((row) => row.optionKey === 'NEW_ONE'));
  assert.equal(options.describeOption(rows.at(-1)).label, 'Something new');
});

test('the stored option values pass the page check and the server check', () => {
  for (const row of SYSTEM_OPTIONS) {
    assert.equal(options.optionProblem(row, row.optionValue), '', row.optionKey);
    assert.equal(validateOption(row, row.optionValue), null, row.optionKey);
  }
  const vat = SYSTEM_OPTIONS.find((row) => row.optionKey === 'VAT_RATE');
  const trips = SYSTEM_OPTIONS.find((row) => row.optionKey === 'TRIP_ABSENCE_TYPES');
  assert.ok(options.optionProblem(vat, 'x'));
  assert.ok(options.optionProblem(trips, 'Business Trip'));
});

/* ---- history ---- */

test('history says what changed in words', () => {
  const entry = {
    tableName: 'EH_EXPENSE_TYPES',
    rowKey: 'MEALS',
    oldJson: { name: 'Meals', defaultLimitSar: null, active: 'Y', limitAction: 'WARN' },
    newJson: { name: 'Meals', defaultLimitSar: 35000, active: 'N', limitAction: 'WARN' },
  };
  assert.deepEqual(history.changeLines(entry), [
    'Default limit: None to SAR 350.00',
    'Active: Yes to No',
  ]);
  assert.equal(history.recordText(entry), 'Meals (MEALS)');
  assert.equal(history.actionOf(entry), 'CHANGED');
  assert.equal(
    history.recordText({
      tableName: 'EH_SYSTEM_OPTIONS',
      rowKey: 'ACCT_INPUT_VAT|PKG',
      oldJson: {},
      newJson: {},
    }),
    'Input VAT, PKG',
  );
});

test('changes to the settings that are gone can still be read', () => {
  const scope = {
    tableName: 'EH_USER_BU_SCOPE',
    rowKey: '7',
    oldJson: { personId: 300, businessUnit: null },
    newJson: null,
  };
  assert.equal(history.actionOf(scope), 'REMOVED');
  assert.equal(history.recordText(scope), 'Person 300, All business units');
  assert.equal(history.tableLabel('EH_USER_BU_SCOPE'), 'Business-unit scope');
  const role = {
    tableName: 'EH_ROLE_ASSIGNMENTS',
    rowKey: '3',
    oldJson: null,
    newJson: { personId: 300, roleCode: 'ACCOUNTANT', startDate: '2026-01-01', isBackup: 'Y' },
  };
  assert.equal(history.recordText(role), 'Person 300, Accountant');
  assert.ok(history.changeLines(role).includes('Start date: None to 1 Jan 2026'));
  const rule = {
    tableName: 'EH_APPROVAL_RULES',
    rowKey: '4',
    oldJson: { chainCode: 'CEO_CLAIMANT', stepName: 'Finance', approverSource: 'SUPERVISOR' },
    newJson: { chainCode: 'CEO_CLAIMANT', stepName: 'Finance', approverSource: 'ROLE' },
  };
  assert.equal(history.recordText(rule), "Finance, the CEO's own claims");
  assert.deepEqual(history.changeLines(rule), ['Approver: Line manager to Role holder']);
});
