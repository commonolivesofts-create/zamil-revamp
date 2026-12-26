import {
  businessUnitDisplayName,
  businessUnitValuesMatch,
} from '../workflows/businessUnitCompatibility.js';
import { RESOLVERS } from '../workflows/resolverCatalog.js';
import * as defaultRepository from './resolver.repository.js';

/*
 * Approver resolution (A05): turns approver rules into the people of one request, using the
 * request's workflow field values. Used by the designer preview, simulation and runtime.
 *
 * Rules that never bend:
 *   - Nobody is guessed: an employee number matching several current employees, a missing
 *     supervisor or an approver list entry that identifies nobody is reported as an issue.
 *   - A level whose approvers cannot be resolved, or whose approvers have no active application
 *     account (they could not act), is an ERROR — never silent approval or skipping.
 *   - FYI problems are WARNINGS: FYI never blocks progression.
 *   - "Skip when the same as the previous level" (the legacy duplicate rule) skips a level only
 *     when all of its approvers already approved the previous level.
 *   - An optional supervisor (`optional`) who does not exist skips the level: the chain of
 *     managers ends there. Any other problem with the chain stays an ERROR.
 *   - `excludeRequester` takes the requester out of the approvers; when nobody is left, their
 *     direct supervisor approves instead.
 *   - A role assignment limited to business units counts only for a request of one of them
 *     (`ctx.scopeValue`, the organization scope of the form's data mapping).
 * Issues: { severity: 'ERROR' | 'WARNING', code, message }.
 */
const issue = (severity, code, message) => ({ severity, code, message });
const SUPERVISOR_WORDS = [
  '',
  'direct supervisor',
  "supervisor's supervisor",
  'third-line supervisor',
  'fourth-line supervisor',
  'fifth-line supervisor',
];

const publicPerson = (p) => ({
  employeeNumber: p.employeeNumber,
  fullName: p.fullName,
  email: p.email,
  jobTitle: p.jobTitle,
  department: p.department,
  userId: p.userId,
  canAct: Boolean(p.userId),
});

export function createResolverEngine({ repository = defaultRepository } = {}) {
  /** The single current employee for a number, or an issue. */
  async function onePerson(c, employeeNumber, what) {
    if (employeeNumber === null || employeeNumber === undefined || employeeNumber === '') {
      return {
        person: null,
        issues: [issue('ERROR', 'EMPLOYEE_VALUE_EMPTY', `${what} is empty on this request.`)],
      };
    }
    const found = await repository.employeesByNumber(c, String(employeeNumber).trim());
    if (!found.length) {
      return {
        person: null,
        issues: [
          issue(
            'ERROR',
            'EMPLOYEE_NOT_FOUND',
            `${what}: employee ${employeeNumber} is not a current employee.`,
          ),
        ],
      };
    }
    if (found.length > 1) {
      return {
        person: null,
        issues: [
          issue(
            'ERROR',
            'EMPLOYEE_AMBIGUOUS',
            `${what}: employee number ${employeeNumber} matches ${found.length} employee records.`,
          ),
        ],
      };
    }
    return { person: found[0], issues: [] };
  }

  /**
   * The person `depth` levels above `start`. With `endAtLoop`, a chain that returns to someone
   * already in it (the top manager is often their own supervisor) has ended: nobody is higher.
   */
  async function supervisorOf(c, start, depth, { endAtLoop = false } = {}) {
    const none = (code, message) => ({ people: [], issues: [issue('ERROR', code, message)] });
    const chain = new Set([start.employeeNumber]);
    let current = start;
    for (let level = 1; level <= depth; level += 1) {
      const name = current.fullName ?? current.employeeNumber;
      const missing = () =>
        none(
          'SUPERVISOR_MISSING',
          `${name} has no ${SUPERVISOR_WORDS[1]} recorded (needed for the ${SUPERVISOR_WORDS[depth] ?? `level ${depth} supervisor`}).`,
        );
      if (current.supervisorPersonId === null || current.supervisorPersonId === undefined) {
        return missing();
      }
      const next = await repository.employeesByPersonId(c, current.supervisorPersonId);
      if (next.length !== 1) {
        return none(
          next.length ? 'SUPERVISOR_AMBIGUOUS' : 'SUPERVISOR_NOT_CURRENT',
          `The supervisor of ${name} ${next.length ? 'matches several employee records' : 'is not a current employee'}.`,
        );
      }
      if (endAtLoop && chain.has(next[0].employeeNumber)) return missing();
      [current] = next;
      chain.add(current.employeeNumber);
    }
    return { people: [current], issues: [] };
  }

  /** Convert a persisted creator ID (legacy master ID, current app ID, or employee number). */
  async function normalizeRequester(c, values, fields) {
    const field = fields.find((candidate) => candidate.role === 'REQUESTER');
    if (!field) return [];
    const raw = values[field.key];
    const identity = raw === null || raw === undefined ? '' : String(raw).trim();
    if (!identity) {
      return [issue('ERROR', 'REQUESTER_EMPTY', 'Requester is empty on this request.')];
    }
    const people = await repository.employeesByCreatorIdentity(c, identity);
    if (!people.length) {
      values[field.key] = null;
      return [
        issue(
          'ERROR',
          'REQUESTER_NOT_FOUND',
          `Saved creator ID ${identity} does not match a current employee.`,
        ),
      ];
    }
    if (people.length > 1) {
      values[field.key] = null;
      return [
        issue(
          'ERROR',
          'REQUESTER_AMBIGUOUS',
          `Saved creator ID ${identity} matches several current employees.`,
        ),
      ];
    }
    values[field.key] = people[0].employeeNumber;
    return [];
  }

  /**
   * @param {object} c connection
   * @param {object} rule approver rule
   * @param {{ values: object, fields: object[], scopeValue?: string|null }} ctx workflow field
   *   values and definitions, and the request's organization scope value
   * @returns {Promise<{ people: object[], issues: object[], absent?: boolean }>} `absent`: an
   *   optional supervisor who does not exist
   */
  async function resolveRule(c, rule, { values, fields, scopeValue = null }) {
    const fieldLabel = (key) => fields.find((f) => f.key === key)?.label ?? key;
    switch (rule.type) {
      case 'EMPLOYEE': {
        const { person, issues } = await onePerson(
          c,
          rule.employeeNumber,
          rule.displayName || `Employee ${rule.employeeNumber}`,
        );
        return { people: person ? [person] : [], issues };
      }
      case 'REQUESTER': {
        const field = fields.find((f) => f.role === 'REQUESTER');
        const { person, issues } = await onePerson(
          c,
          field ? values[field.key] : null,
          'The requester',
        );
        return { people: person ? [person] : [], issues };
      }
      case 'EMPLOYEE_FROM_FIELD': {
        const { person, issues } = await onePerson(c, values[rule.field], fieldLabel(rule.field));
        return { people: person ? [person] : [], issues };
      }
      case 'SUPERVISOR': {
        const start = await onePerson(c, values[rule.field], fieldLabel(rule.field));
        if (!start.person) return { people: [], issues: start.issues };
        const found = await supervisorOf(c, start.person, rule.depth, {
          endAtLoop: Boolean(rule.optional),
        });
        if (rule.optional && found.issues.some((i) => i.code === 'SUPERVISOR_MISSING')) {
          return { people: [], issues: [], absent: true };
        }
        return found;
      }
      case 'ROLE': {
        const members = await repository.roleMembers(c, rule.roleCode);
        const people = members.filter(
          ({ businessUnits = null }) =>
            businessUnits === null ||
            (scopeValue !== null &&
              businessUnits.some((unit) => businessUnitValuesMatch(unit, scopeValue))),
        );
        if (people.length) return { people, issues: [] };
        const where = !members.length
          ? ''
          : scopeValue === null
            ? ' for every business unit, and this request has no business unit'
            : ` for ${businessUnitDisplayName(scopeValue)}`;
        return {
          people,
          issues: [
            issue(
              'ERROR',
              'ROLE_EMPTY',
              `Nobody with an active account holds the role ${rule.roleCode}${where}.`,
            ),
          ],
        };
      }
      case 'LOOKUP_LIST': {
        const entries = await repository.lookupListEntries(
          c,
          rule.lookupType,
          rule.lookupCode || null,
        );
        const lookupName = `Approver list ${rule.lookupType}${rule.lookupCode ? ` (code ${rule.lookupCode})` : ''}`;
        const issues = [];
        const people = [];
        for (const entry of entries) {
          if (!entry.people.length) {
            issues.push(
              issue(
                'WARNING',
                'LIST_ENTRY_UNMATCHED',
                `${lookupName}: "${entry.label}" (entry ${entry.code}) identifies no current employee.`,
              ),
            );
          } else if (entry.people.length > 1) {
            issues.push(
              issue(
                'WARNING',
                'LIST_ENTRY_AMBIGUOUS',
                `${lookupName}: "${entry.label}" matches several employees and is ignored.`,
              ),
            );
          } else if (!people.some((p) => p.employeeNumber === entry.people[0].employeeNumber)) {
            people.push(entry.people[0]);
          }
        }
        if (!entries.length)
          issues.push(issue('ERROR', 'LIST_EMPTY', `${lookupName} has no active lookup row.`));
        else if (!people.length)
          issues.push(issue('ERROR', 'LIST_EMPTY', `${lookupName} identifies nobody.`));
        return { people, issues };
      }
      default:
        return {
          people: [],
          issues: [issue('ERROR', 'RESOLVER_UNKNOWN', `Unknown approver type ${rule.type}.`)],
        };
    }
  }

  async function resolveRules(c, rules, ctx) {
    const seen = new Map();
    const issues = [];
    let absent = false;
    for (const rule of rules) {
      const result = await resolveRule(c, rule, ctx);
      issues.push(...result.issues);
      absent ||= Boolean(result.absent);
      for (const person of result.people)
        if (!seen.has(person.employeeNumber)) seen.set(person.employeeNumber, person);
    }
    return { people: [...seen.values()], issues, absent };
  }

  /** `approvers` without the requester; when nobody is left, the requester's direct supervisor. */
  async function withoutRequester(c, approvers, ctx) {
    const field = ctx.fields.find((f) => f.role === 'REQUESTER');
    const requester = field ? ctx.values[field.key] : null;
    const people = approvers.people.filter((p) => p.employeeNumber !== String(requester));
    if (people.length || people.length === approvers.people.length) return { ...approvers, people };
    const start = approvers.people[0];
    const instead = await supervisorOf(c, start, 1, { endAtLoop: true });
    return {
      ...instead,
      issues: [
        ...approvers.issues,
        ...instead.issues.map((i) => ({
          ...i,
          message: `The requester cannot approve their own request. ${i.message}`,
        })),
      ],
    };
  }

  /**
   * Resolves one level. `previous` = employee numbers who approved the previous level.
   * @returns {Promise<object>} { approvers, fyi, skipped, skipReason, issues } — `skipReason`:
   *   SAME_AS_PREVIOUS, NO_SUPERVISOR or null
   */
  async function resolveLevel(c, level, ctx, previous = []) {
    const named = await resolveRules(c, level.approvers, ctx);
    const approvers = level.excludeRequester ? await withoutRequester(c, named, ctx) : named;
    const fyi = await resolveRules(c, level.fyi, ctx);
    const issues = [...approvers.issues];
    const nobody =
      !approvers.people.length && !approvers.issues.some((i) => i.severity === 'ERROR');
    const noSupervisor = nobody && Boolean(approvers.absent);
    if (nobody && !noSupervisor) {
      issues.push(issue('ERROR', 'NO_APPROVER', `${level.name}: nobody can approve this level.`));
    }
    for (const person of approvers.people) {
      if (!person.userId) {
        issues.push(
          issue(
            'ERROR',
            'APPROVER_NO_ACCOUNT',
            `${level.name}: ${person.fullName ?? person.employeeNumber} has no active application account and could not act.`,
          ),
        );
      }
    }
    if (
      level.mode === 'QUORUM' &&
      approvers.people.length &&
      approvers.people.length < level.quorum
    ) {
      issues.push(
        issue(
          'ERROR',
          'QUORUM_UNREACHABLE',
          `${level.name}: ${level.quorum} approvals are required but only ${approvers.people.length} approvers were found.`,
        ),
      );
    }
    // FYI problems never block.
    issues.push(...fyi.issues.map((i) => ({ ...i, severity: 'WARNING', code: `FYI_${i.code}` })));
    const sameAsPrevious =
      level.skipIfSameAsPrevious &&
      approvers.people.length > 0 &&
      approvers.people.every((p) => previous.includes(p.employeeNumber));
    const skipReason = noSupervisor ? 'NO_SUPERVISOR' : sameAsPrevious ? 'SAME_AS_PREVIOUS' : null;
    return {
      levelId: level.id,
      levelName: level.name,
      mode: level.mode,
      quorum: level.quorum,
      approvers: approvers.people.map(publicPerson),
      fyi: fyi.people.map(publicPerson),
      skipped: skipReason !== null,
      skipReason,
      issues,
    };
  }

  /** Resolves every level of a route in order (the legacy skip compares consecutive levels). */
  async function resolveRoute(c, route, ctx) {
    const requesterIssues = ctx.requesterNormalized
      ? []
      : await normalizeRequester(c, ctx.values, ctx.fields);
    ctx.requesterNormalized = true;
    const levels = [];
    let previous = [];
    for (const level of route.levels) {
      const resolved = await resolveLevel(c, level, ctx, previous);
      levels.push(resolved);
      // A level without a supervisor approved nothing: the next level still follows the last
      // people who did.
      if (resolved.skipReason !== 'NO_SUPERVISOR') {
        previous = resolved.approvers.map((p) => p.employeeNumber);
      }
    }
    if (levels.length && levels.every((level) => level.skipped)) {
      // Never approve by skipping: somebody must decide.
      const last = levels.at(-1);
      Object.assign(last, { skipped: false, skipReason: null });
      last.issues.push(
        issue(
          'ERROR',
          'NO_APPROVER',
          'Every level of this route is skipped for this requester, so nobody could approve.',
        ),
      );
    }
    if (levels.length) levels[0].issues.unshift(...requesterIssues);
    return levels;
  }

  /** People of several rules (deduplicated), in public form. */
  async function resolvePeople(c, rules, ctx) {
    const result = await resolveRules(c, rules, ctx);
    return { people: result.people.map(publicPerson), issues: result.issues };
  }

  /**
   * The same engine for one submission: each employee is read once, however many levels name
   * them (a supervisor chain re-walks the requester's managers level after level). People do not
   * change within one transaction, so the answers are the same; a new submission reads fresh.
   */
  function memoized() {
    const answers = new Map();
    const once = (name) => (c, value) => {
      const key = `${name}:${value}`;
      if (!answers.has(key)) answers.set(key, repository[name](c, value));
      return answers.get(key);
    };
    // Levels climb the line of supervisors one by one: the whole line is read at the first step.
    const climbing = async (c, personId) => {
      const line = await repository.supervisorLine(c, personId);
      const key = (id) => `employeesByPersonId:${id}`;
      for (const { personId: id } of line) {
        if (String(id) !== String(personId) && !answers.has(key(id))) {
          answers.set(
            key(id),
            line.filter((person) => person.personId === id),
          );
        }
      }
      return line.filter((person) => String(person.personId) === String(personId));
    };
    const byPersonId = (c, personId) => {
      const key = `employeesByPersonId:${personId}`;
      if (!answers.has(key)) answers.set(key, climbing(c, personId));
      return answers.get(key);
    };
    return createResolverEngine({
      repository: {
        ...repository,
        employeesByNumber: once('employeesByNumber'),
        employeesByPersonId: repository.supervisorLine ? byPersonId : once('employeesByPersonId'),
      },
    });
  }

  return {
    resolveRule,
    resolveLevel,
    resolveRoute,
    resolvePeople,
    normalizeRequester,
    memoized,
  };
}

export { RESOLVERS };
