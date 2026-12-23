// Employee sync (ported from the hub's integrations/fusion/sync.ts): upsert from Fusion,
// deactivate people missing from a full extract, and refuse an extract that would deactivate
// too many (a broken report must not empty the directory).
import { audit, invalidateDirectory, nowIso, today } from '../../domain/context.js';
import { invalid } from '../../trainingHub.errors.js';

/** Ids per batched UPDATE: under Oracle's 1000-item IN list, so each batch is one IN. */
const SYNC_BATCH = 900;
function* batches(ids) {
  for (let i = 0; i < ids.length; i += SYNC_BATCH) yield ids.slice(i, i + SYNC_BATCH);
}

const SYNC_COLUMNS = [
  'personId',
  'personNumber',
  'fullName',
  'email',
  'mobile',
  'buCode',
  'jobName',
  'departmentName',
  'positionName',
  'gradeName',
  'locationCode',
  'assignmentId',
  'supervisorPersonId',
  'activeFlag',
];

/**
 * @param {object} ctx TrainingHub context (actor may be null for the nightly job)
 * @param {{ fetchEmployees(asOf: string): Promise<object> }} source
 * @param {{ force?: boolean, maxDrop: number }} opts
 */
/** A RUNNING run older than this was interrupted (process stopped mid-sync). */
export const STALE_RUN_MS = 30 * 60_000;

export async function syncEmployees(ctx, source, { force = false, maxDrop }) {
  const startedAt = nowIso(ctx);
  // One sync at a time: close runs left RUNNING by an interrupted process, refuse a second
  // sync while one is genuinely in progress (manual vs nightly).
  const running = await ctx.store.find('syncRuns', { kind: 'EMPLOYEES', statusCode: 'RUNNING' });
  for (const old of running) {
    if (Date.parse(startedAt) - Date.parse(old.startedAt) >= STALE_RUN_MS) {
      await ctx.store.update(
        'syncRuns',
        { id: old.id, statusCode: 'RUNNING' },
        { statusCode: 'FAILED', finishedAt: startedAt, message: 'Interrupted before it finished' },
      );
    } else {
      throw invalid('An employee sync is already running. Try again in a few minutes.');
    }
  }
  const run = await ctx.store.insert('syncRuns', {
    kind: 'EMPLOYEES',
    statusCode: 'RUNNING',
    startedAt,
  });
  const finish = async (statusCode, counts, message) => {
    await ctx.store.update(
      'syncRuns',
      { id: run.id },
      { statusCode, finishedAt: nowIso(ctx), message: message.slice(0, 4000), ...counts },
    );
    return { id: run.id, statusCode, message, ...counts };
  };
  try {
    const { rows, report, skipped } = await source.fetchEmployees(today(ctx));
    const existing = await ctx.store.find('employees');
    const byId = new Map(existing.map((e) => [e.personId, e]));
    const seen = new Set(rows.map((r) => r.personId));
    const activeBefore = existing.filter((e) => e.activeFlag).length;
    const toDeactivate = existing.filter((e) => e.activeFlag && !seen.has(e.personId));
    const dropShare = activeBefore ? toDeactivate.length / activeBefore : 0;
    if (!rows.length && activeBefore) {
      return finish(
        'FAILED',
        { rowsRead: 0 },
        `${report} returned no employees — nothing changed.`,
      );
    }
    if (dropShare > maxDrop && !force) {
      return finish(
        'BLOCKED',
        { rowsRead: rows.length },
        `${report} would deactivate ${toDeactivate.length} of ${activeBefore} active employees (${Math.round(dropShare * 100)}%). Check the report, or run the sync with force.`,
      );
    }
    let inserted = 0;
    let updated = 0;
    const at = nowIso(ctx);
    // Unchanged employees and deactivations are batched (one UPDATE per SYNC_BATCH ids), so a
    // nightly sync of thousands of mostly unchanged rows holds its connection for a few calls.
    const unchanged = [];
    await ctx.store.tx(async () => {
      for (const r of rows) {
        const row = { ...Object.fromEntries(SYNC_COLUMNS.map((k) => [k, r[k]])) };
        row.activeFlag = r.active;
        row.syncedAt = at;
        const cur = byId.get(r.personId);
        if (!cur) {
          await ctx.store.insert('employees', row);
          inserted++;
          continue;
        }
        if (!SYNC_COLUMNS.some((k) => (cur[k] ?? null) !== (row[k] ?? null))) {
          unchanged.push(r.personId);
          continue;
        }
        await ctx.store.update('employees', { personId: r.personId }, row);
        updated++;
      }
      for (const ids of batches(unchanged)) {
        await ctx.store.update('employees', { personId: ids }, { syncedAt: at });
      }
      for (const ids of batches(toDeactivate.map((e) => e.personId))) {
        await ctx.store.update('employees', { personId: ids }, { activeFlag: false, syncedAt: at });
      }
      await audit(
        ctx,
        `Employee sync: ${inserted} new, ${updated} changed, ${toDeactivate.length} deactivated`,
        'SYNC',
        report,
      );
    });
    invalidateDirectory(ctx);
    return finish(
      'SUCCESS',
      { rowsRead: rows.length, inserted, updated, deactivated: toDeactivate.length },
      `${rows.length} employees from ${report}${skipped ? ` (${skipped} rows without id/number/name skipped)` : ''}.`,
    );
  } catch (error) {
    ctx.log?.error({ err: error }, 'TrainingHub employee sync failed');
    // FusionError messages carry no credentials; anything else is reported generically.
    const message = error?.name === 'FusionError' ? error.message : 'Employee sync failed';
    return finish('FAILED', {}, message);
  }
}

export async function syncRuns(ctx) {
  const rows = await ctx.store.find('syncRuns', {}, { orderBy: ['-startedAt'], limit: 20 });
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    status: r.statusCode,
    startedAt: r.startedAt,
    finishedAt: r.finishedAt,
    rowsRead: r.rowsRead,
    inserted: r.inserted,
    updated: r.updated,
    deactivated: r.deactivated,
    message: r.message ?? '',
  }));
}
