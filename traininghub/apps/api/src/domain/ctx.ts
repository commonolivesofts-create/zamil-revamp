import type { Logger } from 'pino';
import type { Permission, RoleCode, SettingKey } from '@traininghub/shared';
import { MISSING_PERMISSION, SETTINGS, hasAny } from '@traininghub/shared';
import type { AppConfig } from '../config';
import type { Store } from '../db/store';
import { normalizeBusinessUnitCode } from './business-units';
import type { R } from '../db/tables';
import { riyadhDate, type Clock } from '../lib/dates';
import { AppError } from '../lib/errors';

/** Everything a service needs. One per HTTP request (actor set) or per job (actor null). */
export interface Ctx {
  store: Store;
  config: AppConfig;
  clock: Clock;
  log: Logger;
  actor: number | null;
  /**
   * The actor's TRAINING_HUB permissions from Security Administration (set by the session
   * middleware). Jobs run without an actor and without permissions.
   */
  permissions?: readonly string[];
}
export type RequestContext = Pick<Ctx, 'store' | 'clock' | 'actor' | 'permissions'>;
export const nowIso = (ctx: Pick<Ctx, 'clock'>) => ctx.clock().toISOString();
export const today = (ctx: Pick<Ctx, 'clock'>) => riyadhDate(ctx.clock());

/* ----------------------------- Directory (cached) ----------------------------- */

export interface Person {
  personId: number;
  personNumber: string;
  fullName: string;
  email: string | null;
  jobName: string | null;
  department: string | null;
  buCode: string | null;
  managerId: number | null;
  active: boolean;
  positionId: number | null;
  positionSource: 'OVERRIDE' | 'JOB' | null;
  roles: RoleCode[];
  syncedAt: string | null;
}
export interface Directory {
  people: Map<number, Person>;
  byNumber: Map<string, Person>;
  reports: Map<number, number[]>;
  positions: Map<number, R<'positions'>>;
  roleHolders: Map<RoleCode, number[]>;
}

/**
 * Directory cache per store. Fresh for TTL_MS; after that the last good copy is still served (up
 * to MAX_STALE_MS) while one background refresh runs, so no request waits for the five full-table
 * reads after a quiet minute. invalidateDirectory() (called after writes) drops the copy so the
 * next read waits for fresh data, and its generation bump stops an older in-flight refresh from
 * overwriting what follows the write.
 */
interface CacheEntry {
  at: number;
  dir: Promise<Directory>;
  ready: boolean;
  refreshing: boolean;
}
const cache = new WeakMap<Store, CacheEntry>();
const generations = new WeakMap<Store, number>();
const TTL_MS = 60_000;
const MAX_STALE_MS = 5 * 60_000;

const generationOf = (store: Store) => generations.get(store) ?? 0;

export function invalidateDirectory(ctx: Ctx) {
  generations.set(ctx.store, generationOf(ctx.store) + 1);
  cache.delete(ctx.store);
}

export function directory(ctx: Pick<Ctx, 'store'> & Partial<Pick<Ctx, 'log'>>): Promise<Directory> {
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

function loadInto(store: Store, now: number): Promise<Directory> {
  const generation = generationOf(store);
  const dir = loadDirectory(store);
  const entry: CacheEntry = { at: now, dir, ready: false, refreshing: false };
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

function refreshInBackground(store: Store, stale: CacheEntry, log?: Ctx['log']) {
  stale.refreshing = true;
  const generation = generationOf(store);
  loadDirectory(store).then(
    (dir) => {
      // Commit only if nothing was written (invalidated) or replaced meanwhile.
      if (cache.get(store) !== stale || generationOf(store) !== generation) return;
      cache.set(store, { at: Date.now(), dir: Promise.resolve(dir), ready: true, refreshing: false });
    },
    (error: unknown) => {
      // Keep serving the last good copy until MAX_STALE_MS; the next read retries. Log it: a
      // swallowed failure hides stale role holders and lets the copy expire without warning.
      log?.warn({ err: error }, 'directory refresh failed; serving the cached copy');
      stale.refreshing = false;
    },
  );
}

/**
 * Who holds each TrainingHub role, for routing approval steps. With Oracle the roles live in
 * Security Administration (Zamil roles TRAINING_HUB_*) only; the local table is the memory-mode
 * (development and tests) fallback.
 */
async function roleMembers(store: Store): Promise<{ personId: number; roleCode: string }[]> {
  const zamil = store as Store & {
    zamilRoleMembers?: () => Promise<{ personId: number; roleCode: string }[] | null>;
  };
  return (await zamil.zamilRoleMembers?.()) ?? store.find('userRoles');
}

async function loadDirectory(store: Store): Promise<Directory> {
  // Independent full-table reads: run them together (each takes its own pooled connection).
  const [emps, ext, jobs, roles, positions] = await Promise.all([
    store.find('employees'),
    store.find('employeeExt'),
    store.find('positionJobs'),
    roleMembers(store),
    store.find('positions'),
  ]);
  const extMap = new Map(ext.map((e) => [e.personId, e.positionId]));
  const jobMap = new Map(jobs.map((j) => [j.jobName.toLowerCase(), j.positionId]));
  const roleMap = new Map<number, RoleCode[]>();
  const roleHolders = new Map<RoleCode, number[]>();
  for (const r of roles) {
    roleMap.set(r.personId, [...(roleMap.get(r.personId) ?? []), r.roleCode as RoleCode]);
    roleHolders.set(r.roleCode as RoleCode, [...(roleHolders.get(r.roleCode as RoleCode) ?? []), r.personId]);
  }
  const people = new Map<number, Person>();
  const byNumber = new Map<string, Person>();
  const reports = new Map<number, number[]>();
  for (const e of emps) {
    const override = extMap.get(e.personId);
    const byJob = e.jobName ? jobMap.get(e.jobName.toLowerCase()) : undefined;
    const p: Person = {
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
      positionSource: override != null ? 'OVERRIDE' : byJob != null ? 'JOB' : null,
      roles: roleMap.get(e.personId) ?? [],
      syncedAt: e.syncedAt,
    };
    people.set(p.personId, p);
    byNumber.set(p.personNumber, p);
    if (p.active && p.managerId) reports.set(p.managerId, [...(reports.get(p.managerId) ?? []), p.personId]);
  }
  return { people, byNumber, reports, positions: new Map(positions.map((p) => [p.id, p])), roleHolders };
}

/** True when the actor holds at least one of the permissions (deny by default). */
export const can = (ctx: Pick<Ctx, 'permissions'>, ...keys: Permission[]) => hasAny(ctx.permissions, keys);

/** Throws 403 MISSING_PERMISSION unless the actor holds one of the permissions. */
export function requireCan(ctx: Pick<Ctx, 'permissions' | 'log'>, ...keys: Permission[]) {
  if (can(ctx, ...keys)) return;
  ctx.log.warn({ required: keys }, 'permission refused');
  throw new AppError('FORBIDDEN', "You don't have access to this", {
    reason: MISSING_PERMISSION,
    required: keys,
  });
}

/**
 * Role membership: used only to route approval steps and notifications to a role's members.
 * It never grants access; access comes from permissions.
 */
export function hasRole(dir: Directory, personId: number, ...roles: RoleCode[]): boolean {
  const p = dir.people.get(personId);
  return !!p && (p.roles.includes('SYS_ADMIN') || roles.some((r) => p.roles.includes(r)));
}

/** Direct and second-level reports (active only). */
export function teamOf(dir: Directory, managerId: number): number[] {
  const direct = dir.reports.get(managerId) ?? [];
  return [...direct, ...direct.flatMap((d) => dir.reports.get(d) ?? [])];
}
export function nameOf(dir: Directory, id: number | null | undefined): string | null {
  return id == null ? null : (dir.people.get(id)?.fullName ?? `#${id}`);
}

/* ----------------------------- Settings & rules ----------------------------- */

export async function settings(ctx: Ctx): Promise<Record<SettingKey, string>> {
  const rows = await ctx.store.find('settings');
  const out = Object.fromEntries(Object.entries(SETTINGS).map(([k, v]) => [k, v.def])) as Record<
    SettingKey,
    string
  >;
  for (const r of rows) if (r.settingKey in out) out[r.settingKey as SettingKey] = r.settingValue ?? '';
  return out;
}
export const settingInt = (s: Record<SettingKey, string>, k: SettingKey) => Number(s[k]) || 0;
export const settingFlag = (s: Record<SettingKey, string>, k: SettingKey) => s[k] === 'Y';

/* ----------------------------- Audit & notifications ----------------------------- */

export async function audit(
  ctx: RequestContext,
  action: string,
  entityType: string,
  entityRef: string,
  details?: unknown,
) {
  await ctx.store.insert('audit', {
    loggedAt: nowIso(ctx),
    personId: ctx.actor,
    action: action.slice(0, 200),
    entityType,
    entityRef: entityRef.slice(0, 200),
    details: details === undefined ? null : JSON.stringify(details).slice(0, 4000),
  });
}

export async function notify(
  ctx: RequestContext,
  personId: number | null | undefined,
  message: string,
  link: string,
) {
  if (!personId || personId === ctx.actor) return;
  await ctx.store.insert('notifications', {
    personId,
    message: message.slice(0, 500),
    linkPath: link,
    createdAt: nowIso(ctx),
    readFlag: false,
  });
}
