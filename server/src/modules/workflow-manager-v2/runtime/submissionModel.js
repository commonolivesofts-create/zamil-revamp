import { createHash } from 'node:crypto';

/*
 * Submission rules (E1) as pure functions: the record key, which binding serves a submission,
 * which cycle it starts, and the stage/task plan built from the resolved hierarchy.
 */
const HOUR = 3600000;

/**
 * The record key in canonical form: exactly the mapping's key columns, values as text, columns
 * sorted. Returns { key, json, hash } or { error } (wrong or missing columns).
 */
export function canonicalKey(keyColumns, recordKey) {
  if (!recordKey || typeof recordKey !== 'object' || Array.isArray(recordKey)) {
    return { error: 'The record key must name its columns.' };
  }
  const given = Object.keys(recordKey).sort();
  const expected = [...keyColumns].sort();
  if (given.length !== expected.length || given.some((column, i) => column !== expected[i])) {
    return { error: `The record key must have exactly these columns: ${expected.join(', ')}.` };
  }
  const key = {};
  for (const column of expected) {
    const value = recordKey[column];
    if (value === null || value === undefined || String(value).trim() === '') {
      return { error: `The record key column ${column} is empty.` };
    }
    if (typeof value !== 'string' && typeof value !== 'number') {
      return { error: `The record key column ${column} must be text or a number.` };
    }
    key[column] = String(value).trim();
  }
  const json = JSON.stringify(key);
  return { key, json, hash: createHash('sha256').update(json).digest('hex') };
}

/** The organization scope value of a record under the mapping's scope rule (null = none). */
export function scopeValueOf(scope, values) {
  if (scope?.type === 'FIELD') {
    const value = values[scope.field];
    return value === null || value === undefined ? null : String(value);
  }
  if (scope?.type === 'FIXED') return scope.value;
  return null;
}

/**
 * Published bindings that serve this event, scope and moment. Publication forbids overlaps, so
 * there is at most one; more than one is reported (never guessed).
 */
export function effectiveBindings(bindings, { eventCode, scopeValue, at }) {
  const now = at.getTime();
  return bindings.filter(
    (b) =>
      b.eventCode === eventCode &&
      (b.scopeKey === '*' || (scopeValue !== null && b.scopeKey === scopeValue)) &&
      (!b.effectiveFrom || Date.parse(b.effectiveFrom) <= now) &&
      (!b.effectiveTo || Date.parse(b.effectiveTo) > now),
  );
}

/**
 * Why no binding serves a submission, in words an administrator can act on: a workflow that
 * would serve it but whose dates have ended or not started yet is named.
 */
export function noWorkflowMessage(bindings, { eventCode, scopeValue, at }) {
  const now = at.getTime();
  const outOfDates = bindings.find(
    (b) =>
      b.eventCode === eventCode &&
      (b.scopeKey === '*' || (scopeValue !== null && b.scopeKey === scopeValue)),
  );
  const day = (iso) => iso.slice(0, 10);
  if (outOfDates?.effectiveTo && Date.parse(outOfDates.effectiveTo) <= now) {
    return `The workflow "${outOfDates.workflowName}" stopped applying on ${day(outOfDates.effectiveTo)}. Publish a version with a later "Effective until" date, or none.`;
  }
  if (outOfDates?.effectiveFrom && Date.parse(outOfDates.effectiveFrom) > now) {
    return `The workflow "${outOfDates.workflowName}" applies only from ${day(outOfDates.effectiveFrom)}.`;
  }
  return 'No published workflow serves this form, event and organization now.';
}

/**
 * Which cycle a submission starts, from the record's previous cycles (newest first).
 * @returns {{ cycleNo, previousInstanceId } | { refusal: { code, message } } | { existing }}
 */
export function nextCycle(cycles, eventCode) {
  const running = cycles.find((c) => c.status === 'IN_PROCESS' || c.status === 'RETURNED');
  if (running) {
    // Returned for correction: submitting again continues the same cycle (a new round of levels).
    if (running.status === 'RETURNED') return { resume: running };
    if (running.status === 'IN_PROCESS' && running.eventCode === eventCode)
      return { existing: running };
    return {
      refusal: {
        code: 'ALREADY_IN_APPROVAL',
        message: 'This record is already in approval.',
      },
    };
  }
  const last = cycles[0] ?? null;
  if (last?.status === 'APPROVED') {
    return { refusal: { code: 'ALREADY_APPROVED', message: 'This record is already approved.' } };
  }
  if (eventCode === 'RESUBMIT' && last?.status !== 'REJECTED') {
    return {
      refusal: {
        code: 'NOTHING_TO_RESUBMIT',
        message: 'Only a rejected request can be resubmitted.',
      },
    };
  }
  if (eventCode === 'SUBMIT' && last?.status === 'REJECTED') {
    return {
      refusal: {
        code: 'USE_RESUBMIT',
        message: 'This record was rejected; resubmit it instead of submitting it again.',
      },
    };
  }
  return { cycleNo: (last?.cycleNo ?? 0) + 1, previousInstanceId: last?.instanceId ?? null };
}

/**
 * The new round of levels when a returned request is submitted again: the returned level starts
 * again (next iteration) and every later level waits again; levels skipped at submission stay
 * skipped. Earlier, approved levels are kept as they are.
 * @param {object[]} stages all stage rows of the cycle (every iteration)
 * @param {number} fromStageNo the level that returned the request
 * @param {object[]} snapshotLevels the hierarchy resolved at submission
 */
export function resumePlan(stages, fromStageNo, snapshotLevels) {
  const latest = new Map();
  for (const s of stages) {
    const current = latest.get(s.stageNo);
    if (!current || s.iterationNo > current.iterationNo) latest.set(s.stageNo, s);
  }
  return [...latest.values()]
    .filter((s) => s.stageNo >= fromStageNo)
    .sort((a, b) => a.stageNo - b.stageNo)
    .map((s) => ({
      stageNo: s.stageNo,
      iterationNo: s.iterationNo + 1,
      levelId: s.levelId,
      levelName: s.levelName,
      mode: s.mode,
      quorum: s.quorum ?? null,
      status:
        s.stageNo === fromStageNo
          ? 'ACTIVE'
          : snapshotLevels[s.stageNo - 1]?.skipped
            ? 'SKIPPED'
            : 'PENDING',
    }));
}

/** Blocking problems of a resolved hierarchy (skipped levels and FYI never block). */
export function blockingIssues(levels) {
  return levels
    .filter((l) => !l.skipped)
    .flatMap((l) =>
      l.issues.filter((i) => i.severity === 'ERROR').map((i) => ({ ...i, level: l.levelName })),
    );
}

/**
 * Stages and the first activated stage's tasks. Stage numbers follow the route's level order;
 * skipped levels are recorded as SKIPPED.
 */
export function stagePlan(routeLevels, resolvedLevels, at) {
  const firstActive = resolvedLevels.findIndex((l) => !l.skipped);
  const stages = resolvedLevels.map((level, i) => ({
    stageNo: i + 1,
    levelId: level.levelId,
    levelName: level.levelName,
    mode: level.mode,
    quorum: level.mode === 'QUORUM' ? level.quorum : null,
    status: level.skipped ? 'SKIPPED' : i === firstActive ? 'ACTIVE' : 'PENDING',
  }));
  if (firstActive < 0) return { stages, firstActive: null, tasks: [], fyi: [] };
  const design = routeLevels[firstActive];
  const level = resolvedLevels[firstActive];
  const sla = design.sla ?? {};
  const later = (hours) => (hours ? new Date(at.getTime() + hours * HOUR).toISOString() : null);
  const tasks = level.approvers.map((person) => ({
    originalUserId: person.userId,
    originalNumber: person.employeeNumber,
    holderUserId: person.userId,
    allowedActions: [...design.actions],
    dueAt: later(sla.dueHours),
    nextReminderAt: later(sla.reminderEveryHours),
    escalateAt: later(sla.escalateAfterHours),
  }));
  const fyi = [...new Map(level.fyi.map((p) => [p.employeeNumber, p])).values()].map((p) => ({
    userId: p.userId ?? null,
    employeeNumber: p.employeeNumber,
  }));
  return { stages, firstActive: firstActive + 1, tasks, fyi };
}

/** The compact, stable snapshot of what a cycle was started with. */
export function snapshotOf({
  values,
  reference,
  storedStatus,
  route,
  levels,
  requester,
  emails,
  emailOverrides = [],
  versions,
  lines = [],
}) {
  const person = (p) => ({
    employeeNumber: p.employeeNumber,
    fullName: p.fullName ?? null,
    userId: p.userId ?? null,
  });
  return {
    values,
    record: { reference, storedStatus },
    route,
    requester: requester ? person(requester) : null,
    levels: levels.map((l) => ({
      levelId: l.levelId,
      levelName: l.levelName,
      mode: l.mode,
      quorum: l.quorum ?? null,
      skipped: l.skipped,
      approvers: l.approvers.map(person),
      fyi: l.fyi.map(person),
    })),
    emails,
    emailOverrides,
    versions,
    lines,
  };
}
