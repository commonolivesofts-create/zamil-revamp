import { LEVEL_ACTIONS } from '../workflows/workflowModel.js';

/*
 * Delegation rules (A08) as pure functions, shared by the service (checks on save) and, later,
 * by simulation (M6) and task activation (E3).
 *
 * A rule says: while [startAt, endAt) the delegator's NEW tasks in the rule's scope go to the
 * delegate, who may take only the allowed actions, acting under their own identity "on behalf
 * of" the delegator. Existing tasks never move. Rules:
 *   - no self-delegation;
 *   - no two live rules of one delegator whose windows AND scopes overlap (ambiguous);
 *   - no cycles: following live rules from the delegate must never come back to the delegator;
 *   - chains (A → B while B → C) are followed at activation time, at most MAX_CHAIN hops.
 * Scopes: ALL, one FORM or one WORKFLOW. A FORM and a WORKFLOW scope overlap when the workflow
 * is bound to that form (any version), because a task of that form could then match both.
 */
export const DELEGATION_ACTIONS = LEVEL_ACTIONS;
export const SCOPE_TYPES = Object.freeze(['ALL', 'FORM', 'WORKFLOW']);
export const PHASES = Object.freeze(['UPCOMING', 'ACTIVE', 'EXPIRED', 'REVOKED']);
export const MAX_CHAIN = 5;
export const MAX_DURATION_DAYS = 366;
/** A start this far in the past still counts as "now" (clock skew, form filled slowly). */
export const START_TOLERANCE_MS = 5 * 60 * 1000;

const ms = (value) => (value instanceof Date ? value.getTime() : Date.parse(value));

export function phaseOf(rule, at = new Date()) {
  if (rule.status === 'REVOKED') return 'REVOKED';
  const now = ms(at);
  if (ms(rule.endAt) <= now) return 'EXPIRED';
  if (ms(rule.startAt) > now) return 'UPCOMING';
  return 'ACTIVE';
}

/** A rule that is not revoked and has not ended (upcoming or active). */
export const isLive = (rule, at = new Date()) => ['UPCOMING', 'ACTIVE'].includes(phaseOf(rule, at));

export const windowsOverlap = (a, b) => ms(a.startAt) < ms(b.endAt) && ms(b.startAt) < ms(a.endAt);

/**
 * @param {{scopeType, formId?, workflowId?}} a
 * @param {{scopeType, formId?, workflowId?}} b
 * @param {{formId: string, workflowId: string}[]} pairs workflow ↔ form bindings
 */
export function scopesOverlap(a, b, pairs = []) {
  if (a.scopeType === 'ALL' || b.scopeType === 'ALL') return true;
  if (a.scopeType === b.scopeType) {
    return a.scopeType === 'FORM' ? a.formId === b.formId : a.workflowId === b.workflowId;
  }
  const form = a.scopeType === 'FORM' ? a : b;
  const workflow = a.scopeType === 'WORKFLOW' ? a : b;
  return pairs.some((p) => p.formId === form.formId && p.workflowId === workflow.workflowId);
}

/** Does the rule cover a task of this form/workflow at this time? */
export function ruleMatches(rule, { formId, workflowId, at }) {
  if (phaseOf(rule, at) !== 'ACTIVE') return false;
  if (rule.scopeType === 'FORM') return rule.formId === formId;
  if (rule.scopeType === 'WORKFLOW') return rule.workflowId === workflowId;
  return true;
}

/**
 * Problems of a candidate rule against the live rules (excluding the candidate itself).
 * Field checks (dates, actions, scope ids) are done here too so the service and tests share them.
 * @returns {{code, message, field?, delegationId?}[]}
 */
export function checkRule(
  candidate,
  liveRules,
  { pairs = [], at = new Date(), editing = null } = {},
) {
  const problems = [];
  const now = ms(at);
  const others = liveRules.filter((r) => r.delegationId !== candidate.delegationId);

  if (candidate.delegatorUserId === candidate.delegateUserId) {
    problems.push({
      code: 'SELF_DELEGATION',
      field: 'delegateUserId',
      message: 'A person cannot delegate to themselves.',
    });
  }
  const start = ms(candidate.startAt);
  const end = ms(candidate.endAt);
  const startChanged = !editing || ms(editing.startAt) !== start;
  if (startChanged && start < now - START_TOLERANCE_MS) {
    problems.push({
      code: 'START_IN_PAST',
      field: 'startAt',
      message: 'The start cannot be in the past.',
    });
  }
  if (end <= start) {
    problems.push({
      code: 'END_BEFORE_START',
      field: 'endAt',
      message: 'The end must be after the start.',
    });
  } else if (end <= now) {
    problems.push({
      code: 'END_IN_PAST',
      field: 'endAt',
      message: 'The end must be in the future.',
    });
  } else if (end - start > MAX_DURATION_DAYS * 86400000) {
    problems.push({
      code: 'TOO_LONG',
      field: 'endAt',
      message: `A delegation can last at most ${MAX_DURATION_DAYS} days; create a new one afterwards.`,
    });
  }
  if (!candidate.allowedActions.length || !candidate.allowedActions.includes('APPROVE')) {
    // Without APPROVE the delegate could not complete the task; the task would be stuck.
    problems.push({
      code: 'APPROVE_REQUIRED',
      field: 'allowedActions',
      message: 'The substitute must at least be allowed to approve.',
    });
  }

  for (const rule of others) {
    if (
      rule.delegatorUserId === candidate.delegatorUserId &&
      windowsOverlap(rule, candidate) &&
      scopesOverlap(rule, candidate, pairs)
    ) {
      problems.push({
        code: 'OVERLAPPING_RULE',
        delegationId: rule.delegationId,
        message: `It overlaps another delegation of the same person (to ${rule.delegateName ?? `user ${rule.delegateUserId}`}, ${describeScope(rule)}). Change the dates or the scope, or revoke that one first.`,
      });
    }
  }

  const cycle =
    candidate.delegatorUserId !== candidate.delegateUserId && findCycle(candidate, others, pairs);
  if (cycle) {
    problems.push({
      code: 'DELEGATION_CYCLE',
      field: 'delegateUserId',
      message:
        'This would make tasks go round in a circle: the substitute (or their substitute) already delegates back to this person in the same period.',
      chain: cycle,
    });
  }
  return problems;
}

/**
 * Depth-first walk of live rules overlapping the candidate in time and scope, starting at the
 * candidate's delegate. Returns the user chain if it reaches the delegator, else null.
 */
export function findCycle(candidate, rules, pairs = []) {
  const relevant = rules.filter(
    (r) => windowsOverlap(r, candidate) && scopesOverlap(r, candidate, pairs),
  );
  const seen = new Set();
  const walk = (userId, path) => {
    if (userId === candidate.delegatorUserId) return path;
    if (seen.has(userId) || path.length > 50) return null;
    seen.add(userId);
    for (const r of relevant.filter((x) => x.delegatorUserId === userId)) {
      const found = walk(r.delegateUserId, [...path, r.delegateUserId]);
      if (found) return found;
    }
    return null;
  };
  return walk(candidate.delegateUserId, [candidate.delegatorUserId, candidate.delegateUserId]);
}

/**
 * Who receives a new task of `userId` at activation: follows active matching rules (at most
 * MAX_CHAIN hops). The allowed actions narrow along the chain.
 * @returns {{holderUserId, onBehalfOfUserId, chain: {delegationId, from, to}[], allowedActions}|null}
 *   null when no rule applies (the task stays with `userId`).
 */
export function applyDelegation(rules, userId, task) {
  const chain = [];
  let holder = userId;
  let allowed = null;
  const visited = new Set([userId]);
  for (let hop = 0; hop < MAX_CHAIN; hop += 1) {
    const matches = rules.filter((r) => r.delegatorUserId === holder && ruleMatches(r, task));
    // Overlaps are rejected on save; if data still holds two, the most specific one wins.
    const rule = [...matches].sort((a, b) => specificity(b) - specificity(a))[0];
    if (!rule || visited.has(rule.delegateUserId)) break;
    chain.push({ delegationId: rule.delegationId, from: holder, to: rule.delegateUserId });
    allowed = allowed
      ? allowed.filter((a) => rule.allowedActions.includes(a))
      : [...rule.allowedActions];
    holder = rule.delegateUserId;
    visited.add(holder);
  }
  return chain.length
    ? { holderUserId: holder, onBehalfOfUserId: userId, chain, allowedActions: allowed }
    : null;
}

const specificity = (rule) => ({ ALL: 0, FORM: 1, WORKFLOW: 2 })[rule.scopeType];

export function describeScope(rule) {
  if (rule.scopeType === 'FORM') return `form ${rule.formName ?? rule.formId}`;
  if (rule.scopeType === 'WORKFLOW') return `workflow ${rule.workflowName ?? rule.workflowId}`;
  return 'all forms';
}
