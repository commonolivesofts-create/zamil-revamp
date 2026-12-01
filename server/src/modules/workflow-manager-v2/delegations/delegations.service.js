import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../database/oracle.js';
import { logger as defaultLogger } from '../../../shared/logger/index.js';
import {
  conflict,
  invalid,
  notFound,
  searchPattern,
  stale,
  withBusyMapping,
} from '../wf2.errors.js';
import * as defaultRepository from './delegations.repository.js';
import { checkRule, phaseOf } from './delegationModel.js';

/*
 * My Delegations and delegation administration (A08, M5).
 *   - "mine" calls act on the signed-in user's own rules (as delegator); another person's rule
 *     is reported as not found. "admin" calls (DELEGATION_ADMIN) act on anyone's rules and must
 *     give a reason, because the delegator did not make the change.
 *   - The substitute must hold an active application account of a current employee.
 *   - Upcoming rules can be changed freely. An active rule keeps its substitute, scope and start
 *     (tasks may already have gone to that person); its end, allowed actions and reason can change.
 *     Expired and revoked rules are history and never change.
 *   - Every save re-checks overlap and cycles under a table lock, so two people saving at once
 *     cannot create a conflict between them.
 * Delegation applies only to tasks activated after it starts (E3); nothing here moves a task.
 */
export function createDelegationsService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  logger = defaultLogger,
  clock = () => new Date(),
}) {
  const read = (work) => withConnection(POOLS.LOW, work);
  const write = (work) => withBusyMapping(() => withTransaction(POOLS.LOW, work));
  const audit = (event, fields) =>
    logger.info({ event, ...fields }, 'Workflow V2 delegation changed');

  const withPhase = (rule) => ({ ...rule, phase: phaseOf(rule, clock()) });

  async function requireRule(c, delegationId, { mine, actor, forUpdate = false }) {
    const rule = await repository.findDelegation(c, delegationId, { forUpdate });
    // Someone else's rule is "not found" for the self-service routes (no existence oracle).
    if (!rule || (mine && rule.delegatorUserId !== actor.userId)) throw notFound('Delegation');
    return rule;
  }

  async function requireAccount(c, userId, field) {
    const account = await repository.findAccount(c, userId);
    if (!account) {
      throw invalid(field, 'Choose a current employee who has an active application account.');
    }
    return account;
  }

  async function requireScope(c, input) {
    if (input.scopeType === 'ALL') return;
    const options = await repository.scopeOptions(c);
    if (input.scopeType === 'FORM' && !options.forms.some((f) => f.formId === input.formId)) {
      throw invalid('formId', 'Choose an active form.');
    }
    if (
      input.scopeType === 'WORKFLOW' &&
      !options.workflows.some((w) => w.workflowId === input.workflowId)
    ) {
      throw invalid('workflowId', 'Choose an active workflow.');
    }
  }

  /** Locks writers, then checks the candidate against every live rule. */
  async function checkAgainstLive(c, candidate, editing) {
    await repository.lockForChange(c);
    const [live, pairs] = await Promise.all([
      repository.liveDelegations(c),
      repository.workflowFormPairs(c),
    ]);
    const problems = checkRule(candidate, live, { pairs, at: clock(), editing });
    if (problems.length) {
      throw conflict(
        'DELEGATION_NOT_VALID',
        problems.length === 1 ? problems[0].message : 'The delegation has problems.',
        problems.map((p) => ({ field: p.field ?? 'delegation', message: p.message, code: p.code })),
      );
    }
  }

  const normalize = (input) => ({
    scopeType: input.scopeType,
    formId: input.scopeType === 'FORM' ? input.formId : null,
    workflowId: input.scopeType === 'WORKFLOW' ? input.workflowId : null,
    allowedActions: [...new Set(input.allowedActions)],
    startAt: new Date(input.startAt).toISOString(),
    endAt: new Date(input.endAt).toISOString(),
    reason: input.reason ?? null,
  });

  async function create(actor, input, { mine }) {
    const delegatorUserId = mine ? actor.userId : input.delegatorUserId;
    if (!mine && !input.reason) {
      throw invalid('reason', 'Give a reason when you set up a delegation for someone else.');
    }
    const delegationId = await write(async (c) => {
      if (!mine) await requireAccount(c, delegatorUserId, 'delegatorUserId');
      await requireAccount(c, input.delegateUserId, 'delegateUserId');
      await requireScope(c, input);
      const candidate = {
        delegationId: null,
        delegatorUserId,
        delegateUserId: input.delegateUserId,
        ...normalize(input),
      };
      await checkAgainstLive(c, candidate, null);
      return repository.insertDelegation(c, { ...candidate, actorUserId: actor.userId });
    });
    audit('WF2_DELEGATION_CREATED', {
      delegationId,
      delegatorUserId,
      delegateUserId: input.delegateUserId,
      actorUserId: actor.userId,
    });
    return read(async (c) => withPhase(await repository.findDelegation(c, delegationId)));
  }

  async function update(actor, delegationId, input, { mine }) {
    if (!mine && !input.reason) {
      throw invalid('reason', 'Give a reason when you change someone else’s delegation.');
    }
    await write(async (c) => {
      const rule = await requireRule(c, delegationId, { mine, actor, forUpdate: true });
      if (rule.rowVersion !== input.rowVersion) throw stale('delegation');
      const phase = phaseOf(rule, clock());
      if (phase === 'EXPIRED' || phase === 'REVOKED') {
        throw conflict(
          'DELEGATION_CLOSED',
          `This delegation is ${phase.toLowerCase()} and can no longer change.`,
        );
      }
      const next = { ...normalize(input), delegateUserId: input.delegateUserId };
      if (phase === 'ACTIVE') {
        const locked = [
          ['delegateUserId', rule.delegateUserId !== next.delegateUserId],
          [
            'scopeType',
            rule.scopeType !== next.scopeType ||
              rule.formId !== next.formId ||
              rule.workflowId !== next.workflowId,
          ],
          ['startAt', Date.parse(rule.startAt) !== Date.parse(next.startAt)],
        ].find(([, changed]) => changed);
        if (locked) {
          throw invalid(
            locked[0],
            'This delegation has started, so the substitute, scope and start stay as they are. Revoke it and create a new one instead.',
          );
        }
      }
      await requireAccount(c, next.delegateUserId, 'delegateUserId');
      await requireScope(c, next);
      const candidate = { ...rule, ...next };
      await checkAgainstLive(c, candidate, rule);
      if (
        !(await repository.updateDelegation(c, delegationId, {
          ...candidate,
          rowVersion: input.rowVersion,
          actorUserId: actor.userId,
        }))
      ) {
        throw stale('delegation');
      }
    });
    audit('WF2_DELEGATION_UPDATED', { delegationId, actorUserId: actor.userId, admin: !mine });
    return read(async (c) => withPhase(await repository.findDelegation(c, delegationId)));
  }

  async function revoke(actor, delegationId, { rowVersion, reason }, { mine }) {
    await write(async (c) => {
      const rule = await requireRule(c, delegationId, { mine, actor, forUpdate: true });
      if (!mine && rule.delegatorUserId !== actor.userId && !reason) {
        throw invalid('reason', 'Give a reason when you revoke someone else’s delegation.');
      }
      const phase = phaseOf(rule, clock());
      if (phase === 'EXPIRED' || phase === 'REVOKED') {
        throw conflict('DELEGATION_CLOSED', `This delegation is already ${phase.toLowerCase()}.`);
      }
      if (
        !(await repository.revokeDelegation(c, delegationId, {
          reason,
          rowVersion,
          actorUserId: actor.userId,
        }))
      ) {
        throw stale('delegation');
      }
    });
    audit('WF2_DELEGATION_REVOKED', { delegationId, actorUserId: actor.userId, admin: !mine });
    return read(async (c) => withPhase(await repository.findDelegation(c, delegationId)));
  }

  function list(filters, { page, pageSize }) {
    return read(async (c) => {
      const result = await repository.listDelegations(c, {
        limit: pageSize,
        offset: (page - 1) * pageSize,
        filters,
      });
      return { ...result, items: result.items.map(withPhase) };
    });
  }

  return {
    /** My rules (direction FROM_ME) or the rules where I am the substitute (TO_ME). */
    listMine(actor, { direction = 'FROM_ME', phase, page, pageSize }) {
      const who =
        direction === 'TO_ME'
          ? { delegateUserId: actor.userId }
          : { delegatorUserId: actor.userId };
      return list({ ...who, phase }, { page, pageSize });
    },
    listAll({ phase, search, delegatorUserId, delegateUserId, page, pageSize }) {
      return list(
        { phase, search: searchPattern(search), delegatorUserId, delegateUserId },
        { page, pageSize },
      );
    },
    async getMine(actor, delegationId) {
      return read(async (c) =>
        withPhase(await requireRule(c, delegationId, { mine: true, actor })),
      );
    },
    async getAny(actor, delegationId) {
      return read(async (c) =>
        withPhase(await requireRule(c, delegationId, { mine: false, actor })),
      );
    },
    createMine: (actor, input) => create(actor, input, { mine: true }),
    createAny: (actor, input) => create(actor, input, { mine: false }),
    updateMine: (actor, id, input) => update(actor, id, input, { mine: true }),
    updateAny: (actor, id, input) => update(actor, id, input, { mine: false }),
    revokeMine: (actor, id, input) => revoke(actor, id, input, { mine: true }),
    revokeAny: (actor, id, input) => revoke(actor, id, input, { mine: false }),

    /** Eligible people (active accounts). The signed-in user is left out of "mine" searches. */
    async searchPeople(actor, { search, excludeSelf }) {
      const people = await read((c) => repository.searchAccounts(c, { search, limit: 20 }));
      return excludeSelf ? people.filter((p) => p.userId !== actor.userId) : people;
    },
    options: () => read((c) => repository.scopeOptions(c)),
  };
}
