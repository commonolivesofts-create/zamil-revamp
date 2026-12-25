import { isDeepStrictEqual } from 'node:util';

const AUDIT_KEYS = new Set(['createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'version']);

function businessFields(row) {
  if (!row) return null;
  return Object.fromEntries(Object.entries(row).filter(([k]) => !AUDIT_KEYS.has(k)));
}

/** Appends what changed; a save that changed no value leaves no entry. */
export async function recordSetupChange(repos, tableName, rowKey, actorId, before, after) {
  const oldJson = businessFields(before);
  const newJson = businessFields(after);
  if (isDeepStrictEqual(oldJson, newJson)) return;
  await repos.setupHistory.append({
    tableName,
    rowKey,
    actorId,
    oldJson,
    newJson,
  });
}
