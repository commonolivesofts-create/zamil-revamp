// Shared TrainingHub domain helpers (ported from traininghub/apps/api/src/domain/ctx.ts).
//
// A context (`ctx`) is what every domain function receives, one per request or job:
//   { store, clock, log, actor: personId | null, permissions: string[] }
// `actor` is the caller's TrainingHub person id (TH_EMPLOYEES), resolved from the Zamil session's
// employee number; `permissions` are the caller's TRAINING_HUB keys from Security Administration.
import {
  DUTY,
  MISSING_PERMISSION,
  PERMISSIONS,
  SETTINGS,
  hasAny,
} from '../trainingHub.constants.js';
import { thError } from '../trainingHub.errors.js';

const isNil = (v) => v === null || v === undefined;

/* ----------------------------- Dates (Riyadh business days) ----------------------------- */

const RIYADH_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Riyadh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export const riyadhDate = (at) => RIYADH_DATE.format(at);
export function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export const daysBetween = (from, to) =>
  Math.round(
    (Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) /
      864e5,
  );
export const systemClock = () => new Date();
export const nowIso = (ctx) => ctx.clock().toISOString();
export const today = (ctx) => riyadhDate(ctx.clock());

/** Canonical current display code; historical BU values remain stored as issued. */
export function normalizeBusinessUnitCode(value) {
  if (value === null || value === undefined) return null;
  const code = String(value).trim().toUpperCase();
  if (code === 'IPP') return 'AAP';
  if (code === 'FPP') return 'PKG';
  return code;
}

/* ----------------------------- Directory (cached) ----------------------------- */

/**
 * Directory cache per store. Fresh for TTL_MS; after that the last good copy is still served
 * (up to MAX_STALE_MS) while one background refresh runs, so no page waits on a full reload
 * (every employee, position and permission holder over the database link) after an idle period.
 * invalidateDirectory() (after writes) drops the copy, and its generation bump stops an older
 * in-flight refresh from overwriting it. warmDirectory() loads it when the module starts.
 */
const cache = new WeakMap();
const generations = new WeakMap();
const TTL_MS = 60_000;
const MAX_STALE_MS = 24 * 60 * 60_000;
const generationOf = (store) => generations.get(store) ?? 0;

export function invalidateDirectory(ctx) {
  generations.set(ctx.store, generationOf(ctx.store) + 1);
  cache.delete(ctx.store);
}

export function directory(ctx) {
  const { store } = ctx;
  const hit = cache.get(store);
  const now = Date.now();
  if (hit && now - hit.at < TTL_MS) return hit.dir;
  if (hit?.ready && now - hit.at < MAX_STALE_MS) {
    if (!hit.refreshing) refreshInBackground(store, hit, ctx.log);
    return hit.dir;
  }
  return loadInto(store, now);
}

/**
 * Loads the directory ahead of the first request (module start). The app is built before the
 * database pools open, so a failed attempt is retried a few times; failures are only logged.
 */
export async function warmDirectory(ctx, { attempts = 4, delayMs = 5000, wait = sleep } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await directory(ctx);
      return true;
    } catch (error) {
      if (attempt === attempts) {
        ctx.log?.warn(
          { err: error },
          'TrainingHub directory warm-up failed; first request loads it',
        );
        return false;
      }
      await wait(delayMs);
    }
  }
  return false;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms).unref?.());

function loadInto(store, now) {
  const generation = generationOf(store);
  const dir = loadDirectory(store);
  const entry = { at: now, dir, ready: false, refreshing: false };
  cache.set(store, entry);
  dir.then(
    () => {
      entry.ready = true;
    },
    () => {
      if (cache.get(store) === entry && generationOf(store) === generation) cache.delete(store);
    },
  );
  return dir;
}

function refreshInBackground(store, stale, log) {
  stale.refreshing = true;
  const generation = generationOf(store);
  loadDirectory(store).then(
    (dir) => {
      if (cache.get(store) !== stale || generationOf(store) !== generation) return;
      cache.set(store, {
        at: Date.now(),
        dir: Promise.resolve(dir),
        ready: true,
        refreshing: false,
      });
    },
    (error) => {
      log?.warn({ err: error }, 'TrainingHub directory refresh failed; serving the cached copy');
      stale.refreshing = false;
    },
  );
}

async function loadDirectory(store) {
  const [emps, ext, jobs, held, positions] = await Promise.all([
    store.find('employees'),
    store.find('employeeExt'),
    store.find('positionJobs'),
    store.permissionHolders(Object.values(DUTY)),
    store.find('positions'),
  ]);
  const extMap = new Map(ext.map((e) => [e.personId, e.positionId]));
  const jobMap = new Map(jobs.map((j) => [j.jobName.toLowerCase(), j.positionId]));
  // permission key → person ids holding it (only the DUTY permissions that route work).
  const holders = new Map();
  for (const h of held)
    holders.set(h.permission, [...(holders.get(h.permission) ?? []), h.personId]);
  const people = new Map();
  const byNumber = new Map();
  const reports = new Map();
  for (const e of emps) {
    const override = extMap.get(e.personId);
    const byJob = e.jobName ? jobMap.get(e.jobName.toLowerCase()) : undefined;
    const p = {
      personId: e.personId,
      personNumber: e.personNumber,
      fullName: e.fullName,
      email: e.email,
      jobName: e.jobName,
      department: e.departmentName,
      buCode: normalizeBusinessUnitCode(e.buCode),
      managerId: e.supervisorPersonId,
      active: e.activeFlag,
      positionId: override ?? byJob ?? null,
      positionSource: !isNil(override) ? 'OVERRIDE' : !isNil(byJob) ? 'JOB' : null,
      syncedAt: e.syncedAt,
    };
    people.set(p.personId, p);
    byNumber.set(p.personNumber, p);
    if (p.active && p.managerId) {
      reports.set(p.managerId, [...(reports.get(p.managerId) ?? []), p.personId]);
    }
  }
  return {
    people,
    byNumber,
    reports,
    positions: new Map(positions.map((p) => [p.id, p])),
    holders,
  };
}

/* ----------------------------- Permissions ----------------------------- */

/** True when the actor holds at least one of the permissions (deny by default). */
export const can = (ctx, ...keys) => hasAny(ctx.permissions, keys);

/** Throws 403 MISSING_PERMISSION unless the actor holds one of the permissions. */
export function requireCan(ctx, ...keys) {
  if (can(ctx, ...keys)) return;
  ctx.log?.warn({ required: keys }, 'TrainingHub permission refused');
  throw thError('FORBIDDEN', "You don't have access to this", {
    reason: MISSING_PERMISSION,
    required: keys,
  });
}

/**
 * People who receive work routed by `duty` (a DUTY permission key), from the cached directory.
 * Used for routing and notifications only: access is always checked on the caller's own request.
 */
export const holdersOf = (dir, duty) => dir.holders.get(duty) ?? [];

/** Direct and second-level reports (active only). */
export function teamOf(dir, managerId) {
  const direct = dir.reports.get(managerId) ?? [];
  return [...direct, ...direct.flatMap((d) => dir.reports.get(d) ?? [])];
}

export function nameOf(dir, id) {
  return isNil(id) ? null : (dir.people.get(id)?.fullName ?? `#${id}`);
}

export { PERMISSIONS };

/** Store for whole-table report reads (the analytical pool when the store offers one). */
export const reportReader = (ctx) => ctx.store.reporting?.() ?? ctx.store;

/* ----------------------------- Settings ----------------------------- */

export async function settings(ctx) {
  const rows = await ctx.store.find('settings');
  const out = Object.fromEntries(Object.entries(SETTINGS).map(([k, v]) => [k, v.def]));
  for (const r of rows) {
    if (Object.hasOwn(out, r.settingKey)) out[r.settingKey] = r.settingValue ?? '';
  }
  return out;
}
export const settingInt = (s, k) => Number(s[k]) || 0;
export const settingFlag = (s, k) => s[k] === 'Y';

/* ----------------------------- Audit & notifications ----------------------------- */

/** Business audit in TH_AUDIT_LOG (kept for history; HTTP activity also goes to the main audit). */
export async function audit(ctx, action, entityType, entityRef, details) {
  await ctx.store.insert('audit', {
    loggedAt: nowIso(ctx),
    personId: ctx.actor,
    action: action.slice(0, 200),
    entityType,
    entityRef: entityRef.slice(0, 200),
    details: details === undefined ? null : JSON.stringify(details).slice(0, 4000),
  });
}

export async function notify(ctx, personId, message, link) {
  if (!personId || personId === ctx.actor) return;
  await ctx.store.insert('notifications', {
    personId,
    message: message.slice(0, 500),
    linkPath: link,
    createdAt: nowIso(ctx),
    readFlag: false,
  });
}
