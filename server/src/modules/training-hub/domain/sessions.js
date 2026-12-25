// Training sessions (catalog / schedule) and seat accounting (ported from the hub's
// domain/sessions.ts, plus the catalog read model that lived in its GET /catalog route).
import { PERMISSIONS, SEATED_STATUSES } from '../trainingHub.constants.js';
import { forbidden, invalid, notFound, validation } from '../trainingHub.errors.js';
import {
  audit,
  daysBetween,
  directory,
  nameOf,
  notify,
  nowIso,
  requireCan,
  today,
} from './context.js';
import { eligibility, loadRules } from './eligibility.js';
import { effectiveProfile, levelsOf } from './profiles.js';
import { canRequestFor, promoteWaitlist } from './requests.js';

export const sar = (halalas) => halalas / 100;
export const halalas = (sarValue) => Math.round(sarValue * 100);

export function sessionHours(s) {
  const days = daysBetween(s.startDate, s.endDate) + 1;
  const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return Math.round(((days * (mins(s.endTime) - mins(s.startTime))) / 60) * 10) / 10;
}

export function overlaps(a, b) {
  return (
    a.startDate <= b.endDate &&
    b.startDate <= a.endDate &&
    a.startTime < b.endTime &&
    b.startTime < a.endTime
  );
}

export async function sessionLookups(ctx, sessionIds) {
  const dir = await directory(ctx);
  const [skills, requests, exams] = await Promise.all([
    ctx.store.find('skills'),
    ctx.store.find('requests', sessionIds ? { sessionId: sessionIds } : {}),
    ctx.store.find('exams', sessionIds ? { sessionId: sessionIds } : {}),
  ]);
  return {
    skills: new Map(skills.map((s) => [s.id, s])),
    requests,
    exams: new Map(exams.map((e) => [e.sessionId, e])),
    trainerName: (id) => nameOf(dir, id),
  };
}

export function seatsTaken(s, requests) {
  return (
    s.externalSeats +
    requests.filter((r) => r.sessionId === s.id && SEATED_STATUSES.includes(r.statusCode)).length
  );
}

export function toSession(s, L) {
  const taken = seatsTaken(s, L.requests);
  const exam = L.exams.get(s.id);
  return {
    id: s.id,
    title: s.title,
    skillId: s.skillId,
    skillName: L.skills.get(s.skillId)?.name ?? '',
    sessionType: s.sessionType,
    trainerPersonId: s.trainerPersonId,
    trainerName: L.trainerName(s.trainerPersonId),
    provider: s.provider ?? '',
    startDate: s.startDate,
    endDate: s.endDate,
    startTime: s.startTime,
    endTime: s.endTime,
    capacity: s.capacity,
    externalSeats: s.externalSeats,
    seatsTaken: taken,
    seatsLeft: Math.max(0, s.capacity - taken),
    waitlist: L.requests.filter((r) => r.sessionId === s.id && r.statusCode === 'WAITLISTED')
      .length,
    bandFrom: s.bandFrom,
    bandTo: s.bandTo,
    costSar: sar(s.costHalalas),
    location: s.location ?? '',
    deliveryMode: s.deliveryMode,
    description: s.description ?? '',
    status: s.statusCode,
    attendanceLocked: !!s.attendanceLockedAt,
    examStatus: exam?.statusCode ?? null,
    resultsReleased: exam?.releasedFlag ?? false,
    hours: sessionHours(s),
  };
}

export async function listSessions(ctx, filter = {}) {
  const where = {};
  if (filter.skillId) where.skillId = filter.skillId;
  if (filter.statusCode) where.statusCode = filter.statusCode;
  let rows = await ctx.store.find('sessions', where, { orderBy: ['startDate', 'startTime'] });
  if (filter.from) rows = rows.filter((s) => s.endDate >= filter.from);
  if (filter.to) rows = rows.filter((s) => s.startDate <= filter.to);
  if (!rows.length) return [];
  const L = await sessionLookups(
    ctx,
    rows.map((s) => s.id),
  );
  return rows.map((s) => toSession(s, L));
}

export async function getSession(ctx, id) {
  const s = await ctx.store.one('sessions', { id });
  if (!s) throw notFound('Session');
  return toSession(s, await sessionLookups(ctx, [id]));
}

/** Another person's catalog / eligibility only for those the caller may request training for. */
export async function assertMayRequestFor(ctx, personId) {
  if (personId === ctx.actor) return;
  if (!canRequestFor(ctx, await directory(ctx), ctx.actor, personId)) throw forbidden();
}

/** Scheduled sessions with the person's eligibility for each (one set of reads for all). */
export async function catalog(ctx, { personId = ctx.actor, from } = {}) {
  await assertMayRequestFor(ctx, personId);
  let rawSessions = await ctx.store.find(
    'sessions',
    { statusCode: 'SCHEDULED' },
    { orderBy: ['startDate', 'startTime'] },
  );
  if (from) rawSessions = rawSessions.filter((s) => s.endDate >= from);
  if (!rawSessions.length) return [];

  const sessionIds = rawSessions.map((s) => s.id);
  const dir = await directory(ctx);
  const person = dir.people.get(personId);
  const canCheck = (person && person.positionId !== null) || personId === ctx.actor;
  const pos = person?.positionId ? dir.positions.get(person.positionId) : undefined;

  const [lookups, rules, levels, profile, personRequests] = await Promise.all([
    sessionLookups(ctx, sessionIds),
    canCheck ? loadRules(ctx) : undefined,
    canCheck && person ? levelsOf(ctx, personId) : undefined,
    canCheck && pos ? effectiveProfile(ctx, pos) : null,
    canCheck && person ? ctx.store.find('requests', { personId }) : undefined,
  ]);

  const sessionsById = new Map(rawSessions.map((s) => [s.id, s]));
  if (personRequests?.length) {
    const extraIds = [...new Set(personRequests.map((r) => r.sessionId))].filter(
      (id) => !sessionsById.has(id),
    );
    if (extraIds.length) {
      for (const extra of await ctx.store.find('sessions', { id: extraIds })) {
        sessionsById.set(extra.id, extra);
      }
    }
  }
  const requestsBySession = new Map();
  for (const r of lookups.requests) {
    const arr = requestsBySession.get(r.sessionId) ?? [];
    arr.push(r);
    requestsBySession.set(r.sessionId, arr);
  }

  return Promise.all(
    rawSessions.map(async (raw) => {
      const dto = toSession(raw, lookups);
      return {
        ...dto,
        eligibility: canCheck
          ? await eligibility(ctx, personId, raw.id, {
              rules,
              preload: {
                dir,
                session: raw,
                skillName: dto.skillName || 'This skill',
                levels,
                profile,
                personRequests,
                sessionsById,
                sessionRequests: requestsBySession.get(raw.id) ?? [],
              },
            })
          : null,
      };
    }),
  );
}

export async function sessionEligibility(ctx, sessionId, personId = ctx.actor) {
  await assertMayRequestFor(ctx, personId);
  return eligibility(ctx, personId, sessionId);
}

async function checkSession(ctx, input, id) {
  const fields = {};
  const skill = await ctx.store.one('skills', { id: input.skillId });
  if (!skill) fields.skillId = 'Choose the skill this session builds';
  if (!id && input.startDate <= today(ctx)) fields.startDate = 'Must be after today';
  const dir = await directory(ctx);
  if (input.sessionType === 'INTERNAL' && input.trainerPersonId) {
    const t = dir.people.get(input.trainerPersonId);
    if (!t?.active) fields.trainerPersonId = 'Trainer must be an active employee';
    const clash = (
      await ctx.store.find('sessions', {
        trainerPersonId: input.trainerPersonId,
        statusCode: 'SCHEDULED',
      })
    ).find((x) => x.id !== id && overlaps(x, input));
    if (clash) {
      fields.trainerPersonId = `${t?.fullName ?? 'Trainer'} is already training “${clash.title}” at that time`;
    }
  }
  if (id) {
    const reqs = await ctx.store.find('requests', { sessionId: id });
    const confirmed = reqs.filter((r) => SEATED_STATUSES.includes(r.statusCode)).length;
    if (input.capacity < confirmed + input.externalSeats) {
      fields.capacity = `Cannot be below ${confirmed + input.externalSeats} confirmed seats`;
    }
  }
  if (Object.keys(fields).length) throw validation('Check the highlighted fields', fields);
}

function sessionRow(input) {
  return {
    title: input.title,
    skillId: input.skillId,
    sessionType: input.sessionType,
    trainerPersonId: input.sessionType === 'INTERNAL' ? input.trainerPersonId : null,
    provider: input.provider || null,
    startDate: input.startDate,
    endDate: input.endDate,
    startTime: input.startTime,
    endTime: input.endTime,
    capacity: input.capacity,
    externalSeats: input.externalSeats,
    bandFrom: input.bandFrom,
    bandTo: input.bandTo,
    costHalalas: halalas(input.costSar),
    location: input.location,
    deliveryMode: input.deliveryMode,
    description: input.description || null,
  };
}

/** Employees whose approved profile needs this skill and whose level is in the band. */
async function matchingEmployees(ctx, s) {
  const dir = await directory(ctx);
  const out = [];
  const levels = new Map(
    (await ctx.store.find('employeeSkills', { skillId: s.skillId })).map((l) => [
      l.personId,
      l.skillLevel,
    ]),
  );
  const profiles = new Map();
  for (const p of dir.people.values()) {
    if (!p.active || !p.positionId) continue;
    const pos = dir.positions.get(p.positionId);
    if (!pos || pos.versionNo === 0) continue;
    if (!profiles.has(pos.id)) profiles.set(pos.id, await effectiveProfile(ctx, pos));
    const need = profiles.get(pos.id).get(s.skillId);
    if (!need || need.requirement === 'U') continue;
    const cur = levels.get(p.personId) ?? 0;
    if (cur < need.targetLevel && cur >= s.bandFrom && cur <= s.bandTo) out.push(p.personId);
  }
  return out;
}

export async function createSession(ctx, input) {
  requireCan(ctx, PERMISSIONS.SESSIONS_MANAGE);
  await checkSession(ctx, input, null);
  const at = nowIso(ctx);
  const s = await ctx.store.tx(async () => {
    const row = await ctx.store.insert('sessions', {
      ...sessionRow(input),
      statusCode: 'SCHEDULED',
      createdBy: ctx.actor,
      createdAt: at,
      updatedAt: at,
    });
    await audit(ctx, 'Published session', 'SESSION', row.title);
    return row;
  });
  const matches = await matchingEmployees(ctx, s);
  for (const pid of matches) {
    await notify(
      ctx,
      pid,
      `New session matches your skill gap: ${s.title}`,
      `/catalog?session=${s.id}`,
    );
  }
  if (s.trainerPersonId) {
    await notify(
      ctx,
      s.trainerPersonId,
      `You are the trainer for ${s.title} (${s.startDate})`,
      '/attendance',
    );
  }
  return { id: s.id, notified: matches.length };
}

export async function updateSession(ctx, id, input) {
  requireCan(ctx, PERMISSIONS.SESSIONS_MANAGE);
  const cur = await ctx.store.one('sessions', { id });
  if (!cur) throw notFound('Session');
  if (cur.statusCode === 'CANCELLED') throw invalid('This session is cancelled');
  if (cur.attendanceLockedAt) {
    throw invalid('Attendance is locked — the session can no longer change');
  }
  await checkSession(ctx, input, id);
  await ctx.store.tx(async () => {
    await ctx.store.update('sessions', { id }, { ...sessionRow(input), updatedAt: nowIso(ctx) });
    await audit(ctx, 'Edited session', 'SESSION', input.title);
  });
  await promoteWaitlist(ctx, id);
}

export async function cancelSession(ctx, id, comment) {
  requireCan(ctx, PERMISSIONS.SESSIONS_MANAGE);
  const s = await ctx.store.one('sessions', { id });
  if (!s) throw notFound('Session');
  if (s.attendanceLockedAt) throw invalid('Attendance is locked — the session took place');
  if (comment.length < 5) throw validation('Give a reason', { comment: 'At least 5 characters' });
  const reqs = await ctx.store.find('requests', {
    sessionId: id,
    statusCode: ['PENDING', 'APPROVED', 'WAITLISTED'],
  });
  await ctx.store.tx(async () => {
    await ctx.store.update('sessions', { id }, { statusCode: 'CANCELLED', updatedAt: nowIso(ctx) });
    for (const r of reqs) {
      await ctx.store.update(
        'requests',
        { id: r.id },
        { statusCode: 'WITHDRAWN', currentStepNo: null, updatedAt: nowIso(ctx) },
      );
      await ctx.store.update(
        'approvalSteps',
        { requestId: r.id, statusCode: ['WAITING', 'PENDING'] },
        { statusCode: 'CANCELLED' },
      );
      await notify(ctx, r.personId, `${s.title} was cancelled: “${comment}”`, `/requests/${r.id}`);
    }
    await audit(ctx, `Cancelled session (${reqs.length} requests withdrawn)`, 'SESSION', s.title, {
      comment,
    });
  });
  return { withdrawn: reqs.length };
}
