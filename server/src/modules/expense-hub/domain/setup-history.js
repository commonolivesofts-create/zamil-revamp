const AUDIT_KEYS = new Set(['createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'version']);

function businessFields(row) {
  if (!row) return null;
  return Object.fromEntries(Object.entries(row).filter(([k]) => !AUDIT_KEYS.has(k)));
}

export async function recordSetupChange(repos, tableName, rowKey, actorId, before, after) {
  await repos.setupHistory.append({
    tableName,
    rowKey,
    actorId,
    oldJson: businessFields(before),
    newJson: businessFields(after),
  });
}
