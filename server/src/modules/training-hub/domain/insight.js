// Read-only views: dashboard counts, matrix, team readiness, gaps and reports (ported from the
// hub's domain/insight.ts).
import { ACTIVE_STATUSES, DUTY, PERMISSIONS, SEATED_STATUSES } from '../trainingHub.constants.js';
import { forbidden } from '../trainingHub.errors.js';
import {
  can,
  daysBetween,
  directory,
  nameOf,
  reportReader,
  requireCan,
  settingInt,
  settings,
  teamOf,
  today,
} from './context.js';
import { canEditAnyJsm } from './positions.js';
import { personRef, readiness, toPositionSkill } from './profiles.js';
import { sar, sessionHours } from './sessions.js';
import { countInbox } from './requests.js';
import { countOpenAssessments } from './training.js';
import { activeDelegation } from './workflow.js';

/** The signed-in person with the counts the shell and dashboard show. */
export async function me(ctx) {
  const dir = await directory(ctx);
  const id = ctx.actor;
  const p = dir.people.get(id);
  const pos = p.positionId ? dir.positions.get(p.positionId) : undefined;
  const team = teamOf(dir, id);
  const [approvals, myOpen, examsOpen, unread, deleg, trainer] = await Promise.all([
    countInbox(ctx),
    ctx.store.count('requests', { personId: id, statusCode: 'PENDING' }),
    countOpenAssessments(ctx),
    ctx.store.count('notifications', { personId: id, readFlag: false }),
    activeDelegation(ctx, id, today(ctx)),
    ctx.store.count('sessions', { trainerPersonId: id }),
  ]);
  return {
    personId: id,
    personNumber: p.personNumber,
    fullName: p.fullName,
    email: p.email,
    jobName: p.jobName,
    department: p.department,
    positionId: p.positionId,
    positionName: pos?.name ?? null,
    managerName: nameOf(dir, p.managerId),
    // Decides legacy approval steps routed to a hub role (requests from before Workflow Manager V2).
    decidesLegacySteps: can(ctx, DUTY.LEGACY_STEPS),
    isManager: (dir.reports.get(id) ?? []).length > 0,
    hasTeam: team.length > 0,
    isTrainer: trainer > 0,
    canEditJsm: canEditAnyJsm(ctx, dir, id),
    delegatedTo: deleg ? { name: nameOf(dir, deleg.toPersonId) ?? '', until: deleg.endDate } : null,
    counts: {
      approvals,
      myOpen,
      examsOpen,
      unread,
      profilesPending: can(ctx, PERMISSIONS.POSITIONS_APPROVE)
        ? [...dir.positions.values()].filter((x) => x.statusCode === 'PENDING').length
        : 0,
    },
    permissions: [...(ctx.permissions ?? [])],
  };
}

/** Position × skill grid of the draft profiles (what the JSM page edits). */
export async function matrix(ctx) {
  const [positions, rows] = await Promise.all([
    ctx.store.find('positions', {}, { orderBy: ['name'] }),
    ctx.store.find('positionSkills'),
  ]);
  const cells = {};
  for (const r of rows) (cells[r.positionId] ??= {})[r.skillId] = toPositionSkill(r);
  return {
    positions: positions.map((p) => ({
      id: p.id,
      name: p.name,
      grade: p.grade ?? null,
      status: p.statusCode,
      versionNo: p.versionNo,
    })),
    cells,
  };
}

/** Effective profile per position, loaded in two queries. */
async function profilesFor(ctx, positions) {
  const map = new Map();
  if (!positions.length) return map;
  const approved = positions.filter((p) => p.versionNo > 0);
  const draft = positions.filter((p) => p.versionNo <= 0);
  const [approvedRows, draftRows] = await Promise.all([
    approved.length
      ? ctx.store.find('positionSkillsApproved', { positionId: approved.map((p) => p.id) })
      : [],
    draft.length ? ctx.store.find('positionSkills', { positionId: draft.map((p) => p.id) }) : [],
  ]);
  const versionByPos = new Map(approved.map((p) => [p.id, p.versionNo]));
  for (const p of positions) map.set(p.id, new Map());
  for (const r of approvedRows) {
    if (r.versionNo === versionByPos.get(r.positionId)) {
      map.get(r.positionId)?.set(r.skillId, toPositionSkill(r));
    }
  }
  for (const r of draftRows) map.get(r.positionId)?.set(r.skillId, toPositionSkill(r));
  return map;
}

/** Readiness and gaps for a set of people. */
async function peopleView(ctx, ids) {
  const dir = await directory(ctx);
  const positions = [...new Set(ids.map((i) => dir.people.get(i)?.positionId).filter(Boolean))]
    .map((id) => dir.positions.get(id))
    .filter(Boolean);
  const profiles = await profilesFor(ctx, positions);
  const levels = ids.length ? await ctx.store.find('employeeSkills', { personId: ids }) : [];
  return ids.map((id) => {
    const ref = personRef(dir, id);
    const prof = ref.positionId ? (profiles.get(ref.positionId) ?? new Map()) : new Map();
    const mine = new Map(levels.filter((l) => l.personId === id).map((l) => [l.skillId, l]));
    const gaps = [...prof.values()]
      .filter(
        (p) => p.requirement !== 'U' && (mine.get(p.skillId)?.skillLevel ?? 0) < p.targetLevel,
      )
      .map((p) => ({
        skillId: p.skillId,
        current: mine.get(p.skillId)?.skillLevel ?? 0,
        target: p.targetLevel,
        critical: p.critical,
        requirement: p.requirement,
      }));
    const lastAssessed =
      [...mine.values()]
        .map((l) => l.assessedAt)
        .sort()
        .at(-1) ?? null;
    return {
      ...ref,
      managerName: nameOf(dir, dir.people.get(id)?.managerId),
      readiness: Math.round(readiness(prof, mine) * 100),
      gaps,
      lastAssessed,
    };
  });
}

const activeMapped = (dir) =>
  [...dir.people.values()].filter((p) => p.active && p.positionId).map((p) => p.personId);

/** The caller's team (two levels); SKILLS:VIEW without a team sees every mapped employee. */
export async function team(ctx) {
  const dir = await directory(ctx);
  const mine = teamOf(dir, ctx.actor);
  const ids = can(ctx, PERMISSIONS.SKILLS_VIEW) && !mine.length ? activeMapped(dir) : mine;
  return peopleView(ctx, ids);
}

/** Gap analysis across a position (HR / owner) — who needs what. */
export async function gaps(ctx, positionId) {
  const dir = await directory(ctx);
  const actor = ctx.actor;
  const allowed = can(ctx, PERMISSIONS.SKILLS_VIEW) || canEditAnyJsm(ctx, dir, actor);
  if (!allowed && !teamOf(dir, actor).length) throw forbidden();
  const scope = allowed
    ? [...dir.people.values()].filter((p) => p.active && p.positionId)
    : teamOf(dir, actor).map((i) => dir.people.get(i));
  const ids = scope
    .filter((p) => !positionId || p.positionId === positionId)
    .map((p) => p.personId);
  return peopleView(ctx, ids);
}

export async function reports(ctx) {
  const dir = await directory(ctx);
  const actor = ctx.actor;
  const hr = can(ctx, PERMISSIONS.REPORTS_VIEW);
  const scope = hr ? null : new Set([...teamOf(dir, actor), actor]);
  if (!hr && scope.size <= 1) throw forbidden();
  // A manager's scope is filtered in SQL; HR's whole-table reads go to the analytical pool.
  const db = reportReader(ctx);
  const [reqs, sessions, skills] = await Promise.all([
    db.find('requests', scope ? { personId: [...scope] } : {}),
    db.find('sessions'),
    db.find('skills'),
  ]);
  const ses = new Map(sessions.map((s) => [s.id, s]));
  const committedStatuses = [...SEATED_STATUSES, 'PENDING', 'WAITLISTED'];
  const committed = reqs.filter((r) => committedStatuses.includes(r.statusCode));
  const spend = committed.reduce((a, r) => a + sar(ses.get(r.sessionId)?.costHalalas ?? 0), 0);
  const budget = settingInt(await settings(ctx), 'ANNUAL_BUDGET_SAR');
  const status = {};
  for (const r of reqs) status[r.statusCode] = (status[r.statusCode] ?? 0) + 1;
  const done = reqs.filter((r) => ['COMPLETED', 'NOT_PASSED'].includes(r.statusCode));
  const completion = done.length
    ? Math.round((done.filter((r) => r.statusCode === 'COMPLETED').length / done.length) * 100)
    : 0;
  const decided = reqs.filter((r) => r.decidedAt);
  const avgApproval = decided.length
    ? Math.round(
        (decided.reduce((a, r) => a + daysBetween(r.createdAt, r.decidedAt), 0) / decided.length) *
          10,
      ) / 10
    : 0;

  const byPosition = new Map();
  for (const r of reqs) {
    const pos = personRef(dir, r.personId).positionName ?? 'Unmapped';
    const s = ses.get(r.sessionId);
    if (!s) continue;
    const h = sessionHours(s);
    const row = byPosition.get(pos) ?? { delivered: 0, pipeline: 0 };
    if (['ATTENDED', 'COMPLETED', 'NOT_PASSED'].includes(r.statusCode)) row.delivered += h;
    else if (ACTIVE_STATUSES.includes(r.statusCode)) row.pipeline += h;
    else continue;
    byPosition.set(pos, row);
  }

  const people = await peopleView(ctx, scope ? [...scope] : activeMapped(dir));
  const t = today(ctx);
  // Seats left count everyone's seated requests, not just the scope's: for a manager, read only
  // the seated requests of upcoming scheduled sessions (HR already holds every request).
  const upcoming = sessions
    .filter((x) => x.startDate > t && x.statusCode === 'SCHEDULED')
    .map((x) => x.id);
  const seatedReqs = scope
    ? await db.find('requests', { sessionId: upcoming, statusCode: SEATED_STATUSES })
    : reqs;
  const seatedBySession = new Map();
  for (const r of seatedReqs) {
    if (SEATED_STATUSES.includes(r.statusCode)) {
      seatedBySession.set(r.sessionId, (seatedBySession.get(r.sessionId) ?? 0) + 1);
    }
  }
  const demand = skills
    .map((s) => ({
      skillId: s.id,
      skillName: s.name,
      people: people.filter((p) => p.gaps.some((g) => g.skillId === s.id)).length,
      critical: people.filter((p) => p.gaps.some((g) => g.skillId === s.id && g.critical)).length,
      seats: sessions
        .filter((x) => x.skillId === s.id && x.startDate > t && x.statusCode === 'SCHEDULED')
        .reduce(
          (a, x) =>
            a + Math.max(0, x.capacity - x.externalSeats - (seatedBySession.get(x.id) ?? 0)),
          0,
        ),
    }))
    .filter((d) => d.people)
    .sort((a, b) => b.critical - a.critical || b.people - a.people)
    .slice(0, 12);

  const readinessByPosition = new Map();
  for (const p of people) {
    if (!p.positionName) continue;
    const x = readinessByPosition.get(p.positionName) ?? { sum: 0, n: 0 };
    x.sum += p.readiness;
    x.n++;
    readinessByPosition.set(p.positionName, x);
  }
  const months = {};
  for (const r of committed) {
    const s = ses.get(r.sessionId);
    if (s && s.costHalalas) {
      const m = s.startDate.slice(0, 7);
      months[m] = (months[m] ?? 0) + sar(s.costHalalas);
    }
  }
  return {
    scope: hr ? 'All employees' : 'Your team',
    kpis: {
      spend,
      budget,
      requests: reqs.length,
      pending: status.PENDING ?? 0,
      completion,
      avgApproval,
    },
    status,
    hoursByPosition: [...byPosition.entries()]
      .map(([position, v]) => ({ position, ...v }))
      .sort((a, b) => b.delivered + b.pipeline - (a.delivered + a.pipeline)),
    demand,
    readiness: [...readinessByPosition.entries()]
      .map(([position, v]) => ({ position, readiness: Math.round(v.sum / v.n), people: v.n }))
      .sort((a, b) => a.readiness - b.readiness),
    spendByMonth: Object.entries(months)
      .sort()
      .map(([month, amount]) => ({ month, amount })),
  };
}

/**
 * One CSV cell: always quoted, quotes doubled, and text a spreadsheet would run as a formula
 * (= + - @ tab CR) prefixed with an apostrophe. Plain numbers are left as numbers.
 */
export function csvCell(value) {
  let s = String(value ?? '');
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** Every training request as CSV (REPORTS:EXPORT). */
export async function requestsCsv(ctx) {
  requireCan(ctx, PERMISSIONS.REPORTS_EXPORT);
  const dir = await directory(ctx);
  const db = reportReader(ctx);
  const [reqs, sessions] = await Promise.all([
    db.find('requests', {}, { orderBy: ['-createdAt'] }),
    db.find('sessions'),
  ]);
  const ses = new Map(sessions.map((s) => [s.id, s]));
  const row = (cells) => cells.map(csvCell).join(',');
  const lines = [
    row([
      'Request',
      'Person number',
      'Employee',
      'Position',
      'Session',
      'Type',
      'Start',
      'End',
      'Cost SAR',
      'Status',
      'Created',
      'Decided',
    ]),
  ];
  for (const r of reqs) {
    const s = ses.get(r.sessionId);
    const p = dir.people.get(r.personId);
    lines.push(
      row([
        r.requestNo,
        p?.personNumber,
        p?.fullName,
        personRef(dir, r.personId).positionName,
        s?.title,
        s?.sessionType,
        s?.startDate,
        s?.endDate,
        sar(s?.costHalalas ?? 0),
        r.statusCode,
        r.createdAt?.slice(0, 10),
        r.decidedAt?.slice(0, 10),
      ]),
    );
  }
  return lines.join('\r\n');
}
