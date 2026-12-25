// Oracle errors as the client-safe errors the services already handle on the memory store.
import { EhError } from '../../expenseHub.errors.js';

const constraintOf = (message) => /\((?:[^().]+\.)?([^().]+)\)/.exec(message)?.[1]?.toLowerCase();

/** ORA number → error, or undefined to leave the driver error as it is (a 500, logged). */
const MAPPED = {
  1: (m) => new EhError('INVALID_STATE', 'Duplicate value', { constraint: constraintOf(m) }),
  2290: (m) => new EhError('INVALID_STATE', 'Check failed', { constraint: constraintOf(m) }),
  2291: (m) => new EhError('INVALID_STATE', 'Related row missing', { constraint: constraintOf(m) }),
  2292: (m) => new EhError('INVALID_STATE', 'The row is in use', { constraint: constraintOf(m) }),
  // Triggers DB-01…DB-06.
  20001: () => new EhError('SOD_VIOLATION', 'You cannot approve or reject your own claim.'),
  20002: () => new EhError('SOD_VIOLATION', 'You cannot audit your own claim.'),
  20003: () => new EhError('SOD_VIOLATION', 'You cannot adjust the amounts on your own claim.'),
  20004: () => new EhError('SOD_VIOLATION', 'You cannot approve or pay out your own advance.'),
  20005: () => new EhError('INVALID_STATE', 'History cannot be changed.'),
  20006: () => new EhError('INVALID_STATE', 'This line is on a submitted report.'),
};
// Row locked by someone else (NOWAIT / WAIT expired) or a deadlock: nothing was written.
for (const code of [54, 60, 30006]) {
  MAPPED[code] = () =>
    new EhError('VERSION_CONFLICT', 'Someone else is changing this right now. Try again.');
}

export function mapOracleError(error) {
  const code = error?.errorNum;
  const mapped = Object.hasOwn(MAPPED, code) ? MAPPED[code](String(error.message)) : undefined;
  if (!mapped) return error;
  mapped.cause = error;
  return mapped;
}
