import { applyDelegation } from '../delegations/delegationModel.js';
import { isExcludedRequester } from '../runtime/decisionModel.js';
import { CONTEXT_RECIPIENTS } from '../templates/templateModel.js';

/*
 * Simulation (M6) as pure functions: what a request would do if it were submitted at `at`,
 * without creating anything. The service resolves people and loads templates/delegations; these
 * helpers combine them.
 *   - Delegations are applied as at task activation (E3): only rules ACTIVE at `at` apply, a
 *     FORM-limited rule only when the form is known (a real record), chains are followed.
 *   - Times are relative to the task's arrival; only the first level gets absolute times because
 *     later levels start whenever the previous one finishes.
 *   - Emails render with the record's real values; nothing is sent.
 */
const HOUR = 3600000;

export const formatMoment = (date) => `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;

const personName = (p) => p?.fullName ?? p?.employeeNumber ?? null;

/**
 * Adds `delegation` (or null) to every approver who can act, and the level's offered actions.
 * @param {object[]} levels resolved levels (resolverEngine.resolveRoute)
 * @param {object[]} routeLevels the route's level designs (same order)
 * @param {object[]} rules live delegation rules
 * @param {object} context `requester` (a resolved person) is kept out where the level says so
 */
export function withDelegations(
  levels,
  routeLevels,
  rules,
  { formId = null, workflowId, at, requester = null },
) {
  const instance = { requesterUserId: requester?.userId ?? null, requesterNumber: null };
  const names = new Map();
  for (const r of rules) {
    names.set(r.delegatorUserId, r.delegatorName);
    names.set(r.delegateUserId, r.delegateName);
  }
  return levels.map((level, i) => {
    const design = routeLevels[i];
    return {
      ...level,
      actions: [...design.actions],
      commentRequired: [...(design.commentRequired ?? [])],
      approvers: level.approvers.map((person) => {
        const applied =
          person.userId && !level.skipped
            ? applyDelegation(rules, person.userId, { formId, workflowId, at })
            : null;
        if (!applied || isExcludedRequester(design, instance, { userId: applied.holderUserId })) {
          return { ...person, delegation: null };
        }
        return {
          ...person,
          delegation: {
            holderUserId: applied.holderUserId,
            holderName: names.get(applied.holderUserId) ?? null,
            chain: applied.chain.map((step) => ({
              delegationId: step.delegationId,
              fromName: names.get(step.from) ?? null,
              toName: names.get(step.to) ?? null,
            })),
            // The substitute gets only actions both the rule and the level allow.
            allowedActions: applied.allowedActions.filter((a) => design.actions.includes(a)),
          },
        };
      }),
    };
  });
}

/** The people who would hold the task (after delegation), in order, without duplicates. */
export function holdersOf(level) {
  const seen = new Map();
  for (const p of level?.approvers ?? []) {
    const name = p.delegation ? p.delegation.holderName : personName(p);
    const key = p.delegation ? `u${p.delegation.holderUserId}` : `e${p.employeeNumber}`;
    if (!seen.has(key)) seen.set(key, name);
  }
  return [...seen.values()].filter(Boolean);
}

/** Timing of a level; absolute moments only for the first active level. */
export function slaOf(sla, { first, at }) {
  const s = sla ?? {};
  const moment = (hours) =>
    first && hours ? formatMoment(new Date(at.getTime() + hours * HOUR)) : null;
  return {
    dueHours: s.dueHours ?? null,
    reminderEveryHours: s.reminderEveryHours ?? null,
    escalateAfterHours: s.escalateAfterHours ?? null,
    dueAt: moment(s.dueHours),
    firstReminderAt: moment(s.reminderEveryHours),
    escalationAt: moment(s.escalateAfterHours),
  };
}

/**
 * Who a template's CONTEXT recipients would be in this simulation. People known only when
 * something happens (the actor, an RFI recipient…) are described, not named.
 */
export function contextRecipients(who, { requester, firstLevel, escalation }) {
  const label = CONTEXT_RECIPIENTS[who]?.label ?? who;
  switch (who) {
    case 'REQUESTER':
      return { label, people: requester ? [personName(requester)] : [], decidedLater: false };
    case 'TASK_ASSIGNEES':
      return { label, people: holdersOf(firstLevel), decidedLater: false };
    case 'FYI_RECIPIENTS':
      return { label, people: (firstLevel?.fyi ?? []).map(personName), decidedLater: false };
    case 'ESCALATION_TARGET':
      return { label, people: (escalation ?? []).map(personName), decidedLater: false };
    default:
      return { label, people: [], decidedLater: true };
  }
}

/**
 * Email context with the record's values (templateModel.renderTemplate). Action and RFI values do
 * not exist before someone acts, so they are marked as examples.
 */
export function simulationContext({
  form,
  reference,
  requester,
  firstLevel,
  firstSla,
  fields,
  lines,
  linkBase,
  at,
}) {
  const base = linkBase ? linkBase.replace(/\/+$/, '') : 'https://app.example.invalid';
  return {
    values: {
      'form.name': form?.formName ?? 'Simulated request',
      'form.code': form?.formCode ?? '',
      'request.reference': reference ?? 'SIMULATION',
      'request.status': 'In approval',
      'request.submittedAt': formatMoment(at),
      'requester.name': personName(requester) ?? '',
      'requester.number': requester?.employeeNumber ?? '',
      'level.name': firstLevel?.levelName ?? '',
      'task.assignee': holdersOf(firstLevel).join(', '),
      'task.dueAt': firstSla?.dueAt ?? '',
      'action.name': '(example) Approved',
      'action.actor': holdersOf(firstLevel)[0] ?? '(example) Approver',
      'action.comment': '(example) Comment entered with the action.',
      'rfi.question': '(example) Question asked by the approver.',
      'rfi.answer': '(example) Answer given by the requester.',
    },
    fields,
    links: { task: `${base}/workflow-manager-v2`, form: `${base}/workflow-manager-v2` },
    lines,
  };
}

/** Mapping lines ({ lineId: [{ fieldKey: value }] }) → template tables, labelled from the mapping. */
export function linesTables(mappingConfig, lines) {
  if (!mappingConfig) return [];
  return mappingConfig.lines
    .filter((line) => (lines?.[line.id] ?? []).length)
    .map((line) => {
      const fields = mappingConfig.fields.filter((f) => f.source === line.id);
      return {
        label: line.label,
        columns: fields.map((f) => f.label),
        rows: lines[line.id].map((row) => fields.map((f) => row[f.key] ?? null)),
      };
    });
}
