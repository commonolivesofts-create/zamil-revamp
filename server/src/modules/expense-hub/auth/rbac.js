// Implements: TRD §4.7 / §5 authorisation — route guards (default deny) and row-level checks.
// API §1 access column: Own = claimant · Step = current assignee · Fin = EXPENSE_HUB.CLAIMS:VIEW
// for a BU in the user's scope · Adm = the EXPENSE_HUB setup permissions. Function permissions
// come from Security Administration (hub unification, 2026-12-16); the business units they
// cover come from eh_user_bu_scope; approval roles only route approval steps.
import {
  MISSING_PERMISSION,
  PERMISSIONS,
  businessUnitsMatch,
  hasAnyCapability,
  hasAnyPermission,
  isApprover,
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

/** Signed in and holding at least one of the capabilities. */
export function requireCapability(...required) {
  return (req, _res, next) => {
    if (!req.expenseHub) {
      next(new EhError('UNAUTHENTICATED', 'Please sign in.'));
      return;
    }
    if (!hasAnyCapability(req.expenseHub.capabilities, required)) {
      next(new EhError('FORBIDDEN', 'You do not have access to this.', { required }));
      return;
    }
    next();
  };
}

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

/** Line managers and approval-step role holders (approval inbox). */
export const requireApprover = (req, _res, next) => {
  if (!req.expenseHub) {
    next(new EhError('UNAUTHENTICATED', 'Please sign in.'));
    return;
  }
  if (!isApprover(req.expenseHub.capabilities)) {
    next(new EhError('FORBIDDEN', 'You do not approve claims.'));
    return;
  }
  next();
};

/** The signed-in context inside a guarded route. */
export function authOf(req) {
  if (!req.expenseHub) throw new EhError('UNAUTHENTICATED', 'Please sign in.');
  return req.expenseHub;
}

// ─── Row-level checks ───────────────────────────────────────────────────────

/** BUs whose claims this Finance user may see (API §1 "Fin"): the scope, with CLAIMS:VIEW. */
export function financeBusinessUnits(auth) {
  return can(auth, PERMISSIONS.CLAIMS_VIEW) ? [...auth.businessUnits] : [];
}

/** Own · any step assignee or actor (past or current) · Finance for the report's BU. */
export function canViewReport(auth, report, steps) {
  if (report.personId === auth.personId) return true;
  if (
    steps.some(
      (s) =>
        s.assignedTo === auth.personId ||
        s.actedBy === auth.personId ||
        s.originalAssignee === auth.personId,
    )
  ) {
    return true;
  }
  return financeBusinessUnits(auth).some((unit) => businessUnitsMatch(unit, report.businessUnit));
}

/** Only the current assignee of a PENDING step acts on it (delegation arrives in phase 2). */
export function canActOnStep(auth, step) {
  return step.status === 'PENDING' && step.assignedTo === auth.personId;
}

/** Own receipt, or a receipt on a report the user may view. */
export function canViewReceipt(auth, receipt, report, steps = []) {
  if (receipt.personId === auth.personId) return true;
  return report !== undefined && canViewReport(auth, report, steps);
}
