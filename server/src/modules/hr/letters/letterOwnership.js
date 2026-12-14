import { AppError } from '../../../shared/errors/AppError.js';

/** Returns the non-empty string identifiers that represent the authenticated actor. */
export function actorIdentifiers(actor) {
  if (!actor) return [];
  const seen = new Set();
  for (const value of [actor.employeeNumber, actor.userId]) {
    if (value === null || value === undefined) continue;
    const text = String(value).trim();
    if (text) seen.add(text);
  }
  return [...seen];
}

/** True when any of `ownerValues` matches one of the actor's identifiers. */
export function isRecordOwner(actor, ownerValues) {
  const identifiers = actorIdentifiers(actor);
  if (!identifiers.length) return false;
  return ownerValues.some((value) => {
    if (value === null || value === undefined) return false;
    const text = String(value).trim();
    return text !== '' && identifiers.includes(text);
  });
}

/** Enforces record-level ownership unless `isPrivileged` (verified HR scope) is true. */
export function assertRecordAccess(actor, ownerValues, isPrivileged = false) {
  if (isPrivileged || isRecordOwner(actor, ownerValues)) return;
  throw new AppError(403, 'FORBIDDEN', 'You do not have permission for this action.');
}
