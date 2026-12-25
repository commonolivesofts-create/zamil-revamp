/** INTEGRATION §2.5: a broken extract must never wipe master data. */
export class SyncGuardError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SyncGuardError';
  }
}
