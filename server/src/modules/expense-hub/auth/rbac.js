// Route guards (deny by default) and row-level checks. Permissions and the business units each one
// covers come from Security Administration (expenseHub.actor.js); who takes part in the approval
// of a claim comes from Workflow Manager V2.
import {
  MISSING_PERMISSION,
  PERMISSIONS,
  businessUnitsMatch,
  hasAnyPermission,
} from '../shared/index.js';
import { EhError } from '../expenseHub.errors.js';

// ─── Route guards ───────────────────────────────────────────────────────────

export const requireAuth = (req, _res, next) => {
  if (!req.expenseHub) {
    next(new EhError('UNAUTHENTICATED', 'Please sign in.'));
    return;
  }
  next();
};

/** Signed in and holding at least one of the EXPENSE_HUB permissions; denials are logged. */
export function requirePermission(...options) {
  return (req, _res, next) => {
    if (!req.expenseHub) {
      next(new EhError('UNAUTHENTICATED', 'Please sign in.'));
      return;
    }
    if (!hasAnyPermission(req.expenseHub.permissions, options)) {
      req.log.warn({ personId: req.expenseHub.personId, required: options }, 'permission denied');
      next(
        new EhError('FORBIDDEN', 'You do not have access to this.', {
          reason: MISSING_PERMISSION,
          required: options,
        }),
      );
      return;
    }
    next();
  };
}

/** Holds one of the permissions (for checks inside a handler). */
export function can(auth, ...options) {
  return hasAnyPermission(auth.permissions, options);
}

/** The signed-in context inside a guarded route. */
export function authOf(req) {
  if (!req.expenseHub) throw new EhError('UNAUTHENTICATED', 'Please sign in.');
  return req.expenseHub;
}

// ─── Row-level checks ───────────────────────────────────────────────────────

/** The business units one permission covers for this user; none when it is not held. */
export function businessUnitsFor(auth, permission) {
  return [...(auth.businessUnits[permission] ?? [])];
}

export function coversBusinessUnit(auth, permission, businessUnit) {
  return businessUnitsFor(auth, permission).some((unit) => businessUnitsMatch(unit, businessUnit));
}

/**
 * Own · CLAIMS:VIEW or AUDIT:MANAGE for the claim's business unit · anyone who takes or took part
 * in its approval. `isParticipant` is asked last: it reads the workflow.
 */
export async function canViewReport(auth, report, isParticipant) {
  if (report.personId === auth.personId) return true;
  if (
    [PERMISSIONS.CLAIMS_VIEW, PERMISSIONS.AUDIT_MANAGE].some((permission) =>
      coversBusinessUnit(auth, permission, report.businessUnit),
    )
  ) {
    return true;
  }
  return isParticipant();
}

/** Own receipt, or a receipt on a report the user may view. */
export async function canViewReceipt(auth, receipt, report, isParticipant) {
  if (receipt.personId === auth.personId) return true;
  return report !== undefined && canViewReport(auth, report, isParticipant);
}
