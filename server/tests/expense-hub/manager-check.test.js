// FR-SET-02: line managers who cannot approve are told in advance, and exactly when Workflow
// Manager V2 would refuse the claim.
import { createManagerCheck } from '../../src/modules/expense-hub/approvals/managerCheck.js';
import { describe, expect, it } from './support/spec.js';
import { signedIn, testLogger } from './support/test-utils.js';
import { journey } from './support/workflow.js';

/** The check over the people and the published workflow of the test engine. */
function managersOf({ data, approvals }, overrides = {}) {
  const { people, wf2 } = approvals;
  return createManagerCheck({
    data,
    logger: testLogger,
    repositories: wf2.repositories,
    readPeople: async () =>
      people
        .filter((p) => p.current !== false)
        .map((p) => ({ ...p, supervisorPersonId: p.supervisorPersonId ?? null })),
    ...overrides,
  });
}

/** A journey with `change(person)` applied to people of the employee master. */
async function company(changes = {}, overrides = {}) {
  let managers;
  const j = await journey(undefined, {
    managers: (deps) => {
      managers = managersOf(deps, overrides);
      return managers;
    },
  });
  for (const [number, change] of Object.entries(changes)) {
    Object.assign(
      j.approvals.people.find((p) => p.employeeNumber === number),
      change,
    );
  }
  return { ...j, managers };
}

/** 1011's own managers, nearest first. */
const lineOf = (j) => {
  const people = j.approvals.people;
  const line = [];
  let person = people.find((p) => p.employeeNumber === '1011');
  while ((person = people.find((p) => p.personId === person.supervisorPersonId))) line.push(person);
  return line.map((p) => p.employeeNumber);
};
const lineCheck = (body) => body.prerequisites.checks.find((c) => c.code === 'LINE_MANAGER');
const me = async (j, number) =>
  (await (await signedIn(j.app, number)).get('/api/v1/me').expect(200)).body;

describe('line managers', () => {
  it('are fine when everyone in the line can approve, and for the CEO', async () => {
    const j = await company();
    expect(lineCheck(await me(j, '1011'))).toMatchObject({ ok: true, contact: null });
    expect(lineCheck(await me(j, '1001')).message).toBe('No line-manager step for your claims');
  });

  it('agree with what the workflow really does on submission', async () => {
    const [first, second] = lineOf(await company());
    const cases = [
      [{}, true],
      [{ [first]: { userId: null } }, false, 'ADMIN', /no active application account/],
      [{ [second]: { userId: null } }, false, 'ADMIN', /level 2/],
      [{ [second]: { current: false } }, false, 'HR', /is not a current employee/],
      // The first manager must exist; above that the line may end.
      [{ [first]: { supervisorPersonId: null } }, true],
      [{ 1011: { supervisorPersonId: null } }, false, 'HR', /has no direct supervisor/],
      [{ 1011: { current: false } }, false, 'HR', /is not a current employee/],
    ];
    for (const [changes, ok, contact, words] of cases) {
      const label = JSON.stringify(changes);
      const j = await company(changes);
      const check = lineCheck(await me(j, '1011'));
      expect([label, check.ok]).toEqual([label, ok]);
      if (!ok) {
        expect(check.contact).toBe(contact);
        expect(check.detail).toMatch(words);
      }
      const draft = await j.draft('1011', [await j.expense('1011', '500', { receipt: true })]);
      const answer = await j.submit('1011', draft, ok ? 200 : 409);
      expect([label, answer.status === 'PENDING_APPROVAL']).toEqual([label, ok]);
    }
  });

  it('are on the readiness list, read once for everyone', async () => {
    let reads = 0;
    const [first] = lineOf(await company());
    const j = await journey(undefined, {
      managers: (deps) => {
        const { people } = deps.approvals;
        const readPeople = async () => {
          reads += 1;
          return people.map((p) => (p.employeeNumber === first ? { ...p, userId: null } : p));
        };
        return managersOf(deps, { readPeople });
      },
    });
    const admin = await signedIn(j.app, '1009');
    const { items } = (await admin.get('/api/v1/setup/prerequisites?failingOnly=true')).body;
    const ahmed = items.find((i) => i.personNumber === '1011');
    expect(ahmed.checks.find((c) => c.code === 'LINE_MANAGER').ok).toBe(false);
    expect(reads).toBe(1);
  });

  it('are left out when they cannot be read or the workflow is not published', async () => {
    const readPeople = async () => {
      throw new Error('ORA-00942');
    };
    const failing = await company({}, { readPeople });
    expect(lineCheck(await me(failing, '1011'))).toBeUndefined();

    const forms = { findFormByCode: async () => null };
    const missing = await company({}, { repositories: { forms } });
    expect(lineCheck(await me(missing, '1011'))).toBeUndefined();
  });
});
