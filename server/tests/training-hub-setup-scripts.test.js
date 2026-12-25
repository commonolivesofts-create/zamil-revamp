// The Training Hub operator scripts: first setup, Fusion check and employee sync. No database and
// no Fusion call here.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkEmployeeReports } from '../scripts/training-hub-fusion-check.js';
import { planSync, previewSync } from '../scripts/training-hub-fusion-sync.js';
import { planSeed, seedLines } from '../scripts/training-hub-seed-setup.js';
import {
  SKILLS,
  buildProfiles,
  describeMaster,
  seedMaster,
} from '../src/modules/training-hub/data/seed/masterData.js';
import { RULE_ORDER } from '../src/modules/training-hub/domain/eligibility.js';
import { FusionError } from '../src/modules/training-hub/integrations/fusion/bip.js';
import { SETTINGS } from '../src/modules/training-hub/trainingHub.constants.js';
import { memoryStore } from './helpers/trainingHubFakes.js';

const now = new Date('2027-01-10T06:00:00Z');
const empty = () => ({
  categories: [],
  skills: [],
  positions: [],
  positionJobs: [],
  positionSkills: [],
  positionSkillsApproved: [],
  rules: [],
  settings: [],
});

test('the seed is a dry run unless --apply is given, and only against TEST', () => {
  assert.deepEqual(planSeed(['--target=TEST']), { apply: false, approveProfiles: false });
  assert.deepEqual(planSeed(['--target=TEST', '--apply', '--approve-profiles']), {
    apply: true,
    approveProfiles: true,
  });
  assert.throws(() => planSeed(['--apply']), /--target=TEST is required/);
  assert.throws(() => planSeed(['--target=PROD']), /unknown argument/);
});

test('an empty hub gets the library, positions, rules and settings, and no people', async () => {
  const data = empty();
  const store = memoryStore(data);
  assert.match(seedLines(await describeMaster(store)).at(-1), /55 skills and 12 positions to add/);
  const added = await seedMaster(store, { now });
  assert.deepEqual(added, {
    library: true,
    rules: RULE_ORDER.length,
    settings: Object.keys(SETTINGS).length,
  });
  assert.equal(data.categories.length, 5);
  assert.equal(data.skills.length, 55);
  assert.equal(new Set(data.skills.map((s) => s.code)).size, 55);
  assert.equal(data.positions.length, 12);
  assert.ok(data.positions.every((p) => p.statusCode === 'DRAFT' && p.versionNo === 0));
  assert.equal(data.positionSkillsApproved.length, 0);
  const mandatory = data.settings.find((s) => s.settingKey === 'JSM_MANDATORY_SKILLS');
  assert.deepEqual(
    mandatory.settingValue.split(','),
    [20, 21, 22].map((n) => SKILLS[n - 1].code),
  );
  assert.equal(data.employees, undefined);
});

test('running it again adds nothing and changes nothing', async () => {
  const data = empty();
  const store = memoryStore(data);
  await seedMaster(store, { now });
  data.settings[0].settingValue = 'changed by HR';
  const before = structuredClone(data);
  assert.deepEqual(await seedMaster(store, { now }), { library: false, rules: 0, settings: 0 });
  assert.deepEqual(data, before);
});

test('a library in use is left alone; missing rules and settings are still added', async () => {
  const data = { ...empty(), categories: [{ id: 1, code: 'OWN', name: 'Ours' }] };
  const added = await seedMaster(memoryStore(data), { now });
  assert.equal(added.library, false);
  assert.equal(data.skills.length, 0);
  assert.equal(data.rules.length, RULE_ORDER.length);
});

test('--approve-profiles approves every position that has a profile', async () => {
  const data = empty();
  await seedMaster(memoryStore(data), { approveProfiles: true, now });
  const approved = data.positions.filter((p) => p.statusCode === 'APPROVED');
  assert.equal(approved.length, 10);
  assert.ok(approved.every((p) => p.versionNo === 1 && p.approvedAt));
  assert.equal(data.positionSkillsApproved.length, data.positionSkills.length);
});

// Compared in full with the hub's own seed when it was ported; one row pins the sequence.
test('the skill profiles are the ones of the standalone hub', () => {
  const profiles = buildProfiles();
  assert.deepEqual(profiles, buildProfiles(), 'the same on every run');
  assert.deepEqual(profiles.ba, []);
  assert.deepEqual(
    profiles.hel.find((row) => row.n === 25),
    { n: 25, requirement: 'R', level: 3, critical: true },
  );
});

const fusion = {
  baseUrl: 'https://fusion.example',
  user: 'reader',
  password: 'not-a-real-password',
  employeeReport: '/Custom/TrainingHub/TH.xdo',
  employeeReportFallback: '/Custom/ExpenseHub/EH.xdo',
};
const row = (id) => ({ PERSON_ID: String(id), PERSON_NUMBER: `N${id}`, FULL_NAME: `Person ${id}` });

test('the Fusion check prints counts and columns only', async () => {
  const run = async (connection, report) => {
    if (report === fusion.employeeReport) throw new FusionError('BIP report not found', 200, false);
    return { body: [row(1), { PERSON_ID: '' }] };
  };
  const { ok, lines } = await checkEmployeeReports(fusion, { now, run });
  assert.equal(ok, true);
  assert.match(lines[0], /not found/);
  assert.match(lines[1], /2 rows, 1 usable; columns PERSON_ID, PERSON_NUMBER, FULL_NAME/);
  assert.doesNotMatch(lines.join(' '), /Person 1|reader|not-a-real/);

  const incomplete = await checkEmployeeReports({ ...fusion, password: null }, { now, run });
  assert.equal(incomplete.ok, false);
  assert.match(incomplete.lines[0], /password/);
});

test('the sync needs a real source and TEST, and previews without writing', async () => {
  assert.throws(() => planSync(['--target=TEST'], { mode: 'mock' }), /mock/);
  assert.throws(() => planSync([], { mode: 'live' }), /--target=TEST is required/);
  assert.deepEqual(planSync(['--target=TEST', '--apply'], { mode: 'live' }), {
    apply: true,
    force: false,
  });
  const data = {
    employees: [
      { personId: 1, activeFlag: true },
      { personId: 2, activeFlag: true },
    ],
    syncRuns: [],
  };
  const before = structuredClone(data);
  const source = {
    fetchEmployees: async () => ({
      rows: [{ personId: 1 }, { personId: 3 }],
      report: 'TH',
      skipped: 0,
    }),
  };
  const lines = await previewSync({ store: memoryStore(data), clock: () => now }, source);
  assert.deepEqual(lines, ['TH: 2 employees read, 0 rows skipped', '1 new', '1 to deactivate']);
  assert.deepEqual(data, before);
});
