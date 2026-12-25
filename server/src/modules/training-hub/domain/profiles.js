// Position skill profiles and employee skill levels (ported from the hub's domain/profiles.ts).
import { notFound, forbidden } from '../trainingHub.errors.js';
import { PERMISSIONS } from '../trainingHub.constants.js';
import { audit, can, directory, nameOf, notify, nowIso, teamOf } from './context.js';

export const toPositionSkill = (r) => ({
  skillId: r.skillId,
  requirement: r.requirementCode,
  targetLevel: r.targetLevel,
  critical: r.criticalFlag,
});

/** The approved profile while one exists; the draft for a position that was never approved. */
export async function effectiveProfile(ctx, position) {
  const rows =
    position.versionNo > 0
      ? await ctx.store.find('positionSkillsApproved', {
          positionId: position.id,
          versionNo: position.versionNo,
        })
      : await ctx.store.find('positionSkills', { positionId: position.id });
  return new Map(rows.map((r) => [r.skillId, toPositionSkill(r)]));
}

export async function levelsOf(ctx, personId) {
  const rows = await ctx.store.find('employeeSkills', { personId });
  return new Map(rows.map((r) => [r.skillId, r]));
}

/** Share of the profile's target levels the person has reached (1 when nothing is required). */
export function readiness(profile, levels) {
  let need = 0;
  let have = 0;
  for (const p of profile.values()) {
    if (p.requirement === 'U' || p.targetLevel <= 0) continue;
    need += p.targetLevel;
    have += Math.min(p.targetLevel, levels.get(p.skillId)?.skillLevel ?? 0);
  }
  return need ? have / need : 1;
}

/** Who may rate a person's skills: managers up to two levels and SKILLS:UPDATE (never oneself). */
export function canAssess(ctx, dir, actor, personId) {
  if (actor === personId) return false;
  return can(ctx, PERMISSIONS.SKILLS_UPDATE) || teamOf(dir, actor).includes(personId);
}

/** Who may see a person's skills: self, their assessors, and SKILLS:VIEW. */
export function canViewSkills(ctx, dir, actor, personId) {
  return (
    actor === personId || canAssess(ctx, dir, actor, personId) || can(ctx, PERMISSIONS.SKILLS_VIEW)
  );
}

export function personRef(dir, personId) {
  const p = dir.people.get(personId);
  const pos = p?.positionId ? dir.positions.get(p.positionId) : undefined;
  return {
    personId,
    personNumber: p?.personNumber ?? '',
    fullName: p?.fullName ?? `#${personId}`,
    jobName: p?.jobName ?? null,
    department: p?.department ?? null,
    positionId: p?.positionId ?? null,
    positionName: pos?.name ?? null,
    active: p?.active ?? false,
  };
}

/** A person's profile vs. levels, readiness and the last 50 level changes. */
export async function personSkills(ctx, personId) {
  const dir = await directory(ctx);
  const person = dir.people.get(personId);
  if (!person) throw notFound('Employee');
  if (!canViewSkills(ctx, dir, ctx.actor, personId)) throw forbidden();
  const pos = person.positionId ? dir.positions.get(person.positionId) : undefined;
  const profile = pos ? await effectiveProfile(ctx, pos) : new Map();
  const levels = await levelsOf(ctx, personId);
  const skillIds = new Set([...profile.keys(), ...levels.keys()]);
  const rows = [...skillIds].map((skillId) => {
    const p = profile.get(skillId);
    const l = levels.get(skillId);
    return {
      skillId,
      requirement: p?.requirement ?? null,
      targetLevel: p?.targetLevel ?? 0,
      critical: p?.critical ?? false,
      currentLevel: l?.skillLevel ?? 0,
      assessedAt: l?.assessedAt ?? null,
      source: l?.sourceCode ?? null,
    };
  });
  const history = await ctx.store.find(
    'skillHistory',
    { personId },
    { orderBy: ['-changedAt'], limit: 50 },
  );
  return {
    person: personRef(dir, personId),
    managerName: nameOf(dir, person.managerId),
    readiness: Math.round(readiness(profile, levels) * 100),
    rows,
    history: history.map((h) => ({
      skillId: h.skillId,
      fromLevel: h.fromLevel,
      toLevel: h.toLevel,
      source: h.sourceCode,
      changedAt: h.changedAt,
      byName: nameOf(dir, h.changedBy) ?? 'System',
    })),
  };
}

/** Sets one skill level and writes history; null when unchanged. Call inside a transaction. */
export async function setLevel(ctx, personId, skillId, level, source, refId = null, note = '') {
  const cur = await ctx.store.one('employeeSkills', { personId, skillId });
  const from = cur?.skillLevel ?? 0;
  if (cur && from === level) return null;
  const at = nowIso(ctx);
  await ctx.store.upsert('employeeSkills', ['personId', 'skillId'], {
    personId,
    skillId,
    skillLevel: level,
    assessedAt: at,
    assessedBy: ctx.actor,
    sourceCode: source,
  });
  await ctx.store.insert('skillHistory', {
    personId,
    skillId,
    fromLevel: from,
    toLevel: level,
    sourceCode: source,
    refId,
    changedBy: ctx.actor,
    changedAt: at,
    note: note || null,
  });
  return { from, to: level };
}

/** A manager's / HR's assessment: unknown skill ids are skipped, unchanged levels ignored. */
export async function saveAssessment(ctx, personId, levels, note) {
  const dir = await directory(ctx);
  if (!canAssess(ctx, dir, ctx.actor, personId)) {
    throw forbidden('Only managers (two levels up) and HR can assess');
  }
  const skills = new Set((await ctx.store.find('skills')).map((s) => s.id));
  let changed = 0;
  await ctx.store.tx(async () => {
    for (const [k, v] of Object.entries(levels)) {
      const skillId = Number(k);
      if (!skills.has(skillId)) continue;
      if (await setLevel(ctx, personId, skillId, v, 'ASSESSMENT', null, note)) changed++;
    }
    if (changed) {
      await audit(
        ctx,
        `Assessed ${changed} skill(s)`,
        'EMPLOYEE',
        nameOf(dir, personId) ?? String(personId),
      );
      await notify(
        ctx,
        personId,
        `${nameOf(dir, ctx.actor)} updated ${changed} of your skill levels`,
        '/skills',
      );
    }
  });
  return { changed };
}
