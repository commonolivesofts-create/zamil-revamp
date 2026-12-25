import { SyncGuardError } from '../types.js';

/**
 * INTEGRATION §2.5: a full extract returning 0 rows, or fewer than 50 % of the previous count,
 * aborts without changes. "Previous" = rows read by the last successful run, else rows held now.
 */
export function assertNotShrunk(source, received, previous) {
  if (received === 0) {
    throw new SyncGuardError(`${source} returned 0 rows — aborted without changes.`);
  }
  if (previous > 0 && received < previous * 0.5) {
    throw new SyncGuardError(
      `${source} returned ${received} rows, under 50 % of the previous ${previous} — aborted without changes.`,
    );
  }
}

export async function previousCount(data, jobName, current) {
  const lastOk = await data.read((r) => r.jobRuns.latestWithStatus(jobName, 'OK'));
  return lastOk?.rowsRead ?? (await current());
}

/** Same business content, ignoring when it was synced. */
export function sameMirrorRow(a, b) {
  if (!a) return false;
  const content = (row) =>
    JSON.stringify(
      Object.entries(row)
        .filter(([key]) => key !== 'syncedAt')
        .sort(([x], [y]) => (x < y ? -1 : 1)),
    );
  return content(a) === content(b);
}

/** How many incoming rows are new or different from the rows held. */
export function countChanges(held, incoming, keyOf) {
  const current = new Map(held.map((row) => [keyOf(row), row]));
  let changed = 0;
  for (const row of incoming) {
    if (!sameMirrorRow(current.get(keyOf(row)), row)) changed += 1;
    current.set(keyOf(row), row);
  }
  return changed;
}
