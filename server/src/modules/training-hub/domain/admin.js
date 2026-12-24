// Setup (skills library, settings, employee directory), lookups, notifications and the audit
// trail, ported from the hub's domain/admin.ts. Roles and sign-in live in Security
// Administration; delegations are ported with the requests slice.
import { ROLES, SETTINGS } from '../trainingHub.constants.js';
import { UniqueViolation, invalid, notFound, validation } from '../trainingHub.errors.js';
import {
  PERMISSIONS,
  audit,
  can,
  directory,
  nameOf,
  nowIso,
  requireCan,
  settings,
  teamOf,
} from './context.js';

async function requireSetup(ctx) {
  requireCan(ctx, PERMISSIONS.SETUP_MANAGE);
  return directory(ctx);
}

export async function library(ctx) {
  const [categories, skills, usage] = await Promise.all([
    ctx.store.find('categories', {}, { orderBy: ['sortOrder', 'name'] }),
    ctx.store.find('skills', {}, { orderBy: ['categoryId', 'id'] }),
    ctx.store.find('positionSkills'),
  ]);
  const usedBy = new Map();
  for (const u of usage) usedBy.set(u.skillId, (usedBy.get(u.skillId) ?? 0) + 1);
  return {
    categories,
    skills: skills.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      categoryId: s.categoryId,
      description: s.description ?? '',
      level1: s.level1 ?? '',
      level2: s.level2 ?? '',
      level3: s.level3 ?? '',
      level4: s.level4 ?? '',
      active: s.activeFlag,
      usedBy: usedBy.get(s.id) ?? 0,
    })),
  };
}

/**
 * Reference data for the pages. Everyone's name and number (pickers: delegate, reassign,
 * nominate); position, manager and job only for the caller and their team unless DIRECTORY:VIEW.
 */
export async function lookups(ctx) {
  const dir = await directory(ctx);
  const fullDirectory = can(ctx, PERMISSIONS.DIRECTORY_VIEW);
  const team = new Set(teamOf(dir, ctx.actor));
  const [lib, positions] = await Promise.all([
    library(ctx),
    ctx.store.find('positions', {}, { orderBy: ['name'] }),
  ]);
  return {
    categories: lib.categories,
    skills: lib.skills,
    positions: positions.map((p) => ({
      id: p.id,
      name: p.name,
      grade: p.grade,
      status: p.statusCode,
      versionNo: p.versionNo,
      ownerPersonId: p.ownerPersonId,
    })),
    people: [...dir.people.values()]
      .filter((p) => p.active)
      .map((p) => {
        const detail = fullDirectory || p.personId === ctx.actor || team.has(p.personId);
        return {
          personId: p.personId,
          personNumber: p.personNumber,
          fullName: p.fullName,
          positionId: detail ? p.positionId : null,
          managerId: detail ? p.managerId : null,
          jobName: detail ? p.jobName : null,
        };
      }),
    roles: ROLES,
  };
}

export async function myNotifications(ctx) {
  const rows = await ctx.store.find(
    'notifications',
    { personId: ctx.actor },
    { orderBy: ['-createdAt'], limit: 50 },
  );
  return rows.map((n) => ({
    id: n.id,
    text: n.message,
    link: n.linkPath ?? '/',
    createdAt: n.createdAt,
    read: n.readFlag,
  }));
}

/** Marks one notification (the caller's own only) or all unread ones as read. */
export async function markRead(ctx, id) {
  await ctx.store.update(
    'notifications',
    id ? { id, personId: ctx.actor } : { personId: ctx.actor, readFlag: false },
    { readFlag: true },
  );
}

/* ----------------------------- Skills library ----------------------------- */

const duplicateCode = () => validation('Code already used', { code: 'Already used' });

export async function saveCategory(ctx, input, id) {
  await requireSetup(ctx);
  try {
    if (id) {
      if (!(await ctx.store.update('categories', { id }, input))) throw notFound('Category');
    } else await ctx.store.insert('categories', input);
    await audit(ctx, id ? 'Edited skill category' : 'Added skill category', 'SKILL', input.name);
  } catch (error) {
    if (error instanceof UniqueViolation) throw duplicateCode();
    throw error;
  }
}

export async function deleteCategory(ctx, id) {
  await requireSetup(ctx);
  if (await ctx.store.count('skills', { categoryId: id })) {
    throw invalid('Move or delete the skills in this category first');
  }
  await ctx.store.remove('categories', { id });
}

export async function saveSkill(ctx, input, id) {
  await requireSetup(ctx);
  if (!(await ctx.store.one('categories', { id: input.categoryId }))) {
    throw validation('Choose a category', { categoryId: 'Required' });
  }
  const row = {
    code: input.code,
    name: input.name,
    categoryId: input.categoryId,
    description: input.description || null,
    level1: input.level1 || null,
    level2: input.level2 || null,
    level3: input.level3 || null,
    level4: input.level4 || null,
    activeFlag: input.active,
  };
  try {
    if (id) {
      if (!(await ctx.store.update('skills', { id }, row))) throw notFound('Skill');
    } else await ctx.store.insert('skills', { ...row, createdAt: nowIso(ctx) });
    let action = 'Added skill';
    if (id) action = input.active ? 'Edited skill' : 'Retired skill';
    await audit(ctx, action, 'SKILL', input.name);
  } catch (error) {
    if (error instanceof UniqueViolation) throw duplicateCode();
    throw error;
  }
}

export async function deleteSkill(ctx, id) {
  await requireSetup(ctx);
  const s = await ctx.store.one('skills', { id });
  if (!s) throw notFound('Skill');
  const counts = await Promise.all(
    ['positionSkills', 'positionSkillsApproved', 'sessions', 'employeeSkills'].map((t) =>
      ctx.store.count(t, { skillId: id }),
    ),
  );
  if (counts.some(Boolean)) {
    throw invalid('This skill is in use — retire it instead (untick Active)');
  }
  await ctx.store.remove('skills', { id });
  await audit(ctx, 'Deleted skill', 'SKILL', s.name);
}

/* ----------------------------- Settings ----------------------------- */

export async function saveSettings(ctx, values) {
  await requireSetup(ctx);
  const fields = {};
  const clean = [];
  for (const [k, v] of Object.entries(values)) {
    const def = Object.hasOwn(SETTINGS, k) ? SETTINGS[k] : undefined;
    if (!def) continue;
    const val = v.trim();
    if (def.type === 'int' && !/^\d+$/.test(val)) fields[k] = 'Whole number';
    else if (def.type === 'flag' && !['Y', 'N'].includes(val)) fields[k] = 'Y or N';
    else clean.push([k, val]);
  }
  const num = (k) => Number(clean.find(([x]) => x === k)?.[1] ?? NaN);
  if (num('PASS_THEORY_DEFAULT') > 100) fields.PASS_THEORY_DEFAULT = '0–100';
  if (num('PASS_PRACTICAL_DEFAULT') > 10) fields.PASS_PRACTICAL_DEFAULT = '0–10';
  if (num('LEVEL_RAISE_ON_PASS') > 4) fields.LEVEL_RAISE_ON_PASS = '0–4';
  if (num('MIN_QUESTIONS') < 1) fields.MIN_QUESTIONS = 'At least 1';
  if (Object.keys(fields).length) throw validation('Check the highlighted settings', fields);
  const before = await settings(ctx);
  await ctx.store.tx(async () => {
    for (const [settingKey, settingValue] of clean) {
      await ctx.store.upsert('settings', ['settingKey'], {
        settingKey,
        settingValue,
        updatedBy: ctx.actor,
        updatedAt: nowIso(ctx),
      });
    }
    const changed = clean.filter(([k, v]) => before[k] !== v).map(([k, v]) => `${k}=${v}`);
    if (changed.length) {
      await audit(ctx, 'Updated settings', 'SETTINGS', changed.join(', ').slice(0, 200));
    }
  });
}

/* ----------------------------- Employees (read-only) ----------------------------- */

export async function listEmployees(ctx, q = '', includeInactive = false) {
  requireCan(ctx, PERMISSIONS.DIRECTORY_VIEW);
  const dir = await directory(ctx);
  const needle = q.trim().toLowerCase();
  return [...dir.people.values()]
    .filter(
      (p) =>
        (includeInactive || p.active) &&
        (!needle ||
          `${p.fullName} ${p.personNumber} ${p.jobName ?? ''} ${p.department ?? ''}`
            .toLowerCase()
            .includes(needle)),
    )
    .sort((a, b) => a.fullName.localeCompare(b.fullName))
    .map((p) => ({
      personId: p.personId,
      personNumber: p.personNumber,
      fullName: p.fullName,
      jobName: p.jobName,
      department: p.department,
      positionId: p.positionId,
      positionName: p.positionId ? (dir.positions.get(p.positionId)?.name ?? null) : null,
      active: p.active,
      email: p.email,
      buCode: p.buCode,
      managerId: p.managerId,
      managerName: nameOf(dir, p.managerId),
      positionSource: p.positionSource,
      syncedAt: p.syncedAt,
    }));
}

/* ----------------------------- Audit ----------------------------- */

export async function auditLog(ctx, q = '') {
  // Least privilege (OWASP A01): the audit trail has its own key, so a setup editor does not
  // automatically read who did what, and an auditor needs no right to change setup.
  requireCan(ctx, PERMISSIONS.AUDIT_VIEW);
  const dir = await directory(ctx);
  const rows = await ctx.store.find('audit', {}, { orderBy: ['-loggedAt'], limit: 500 });
  const needle = q.trim().toLowerCase();
  return rows
    .map((a) => ({
      id: a.id,
      at: a.loggedAt,
      byName: nameOf(dir, a.personId) ?? 'System',
      action: a.action,
      entity: a.entityType,
      ref: a.entityRef ?? '',
    }))
    .filter(
      (a) =>
        !needle || `${a.byName} ${a.action} ${a.entity} ${a.ref}`.toLowerCase().includes(needle),
    );
}

/** Position override for one employee (implemented with the Job Skills Matrix). */
export { setEmployeePosition } from './positions.js';
