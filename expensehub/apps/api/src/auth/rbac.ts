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
  type BusinessUnit,
  type Capability,
} from '@expensehub/shared';
import type { RequestHandler } from 'express';
import type { ApprovalStepRow, ReceiptRow, ReportRow } from '../data/entities';
import { AppError } from '../lib/errors';
import type { AuthContext } from './context';

// ─── Route guards ───────────────────────────────────────────────────────────

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    next(new AppError('UNAUTHENTICATED', 'Please sign in.'));
    return;
  }
  next();
};

/** Signed in and holding at least one of the capabilities. */
export function requireCapability(...required: Capability[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      next(new AppError('UNAUTHENTICATED', 'Please sign in.'));
      return;
    }
    if (!hasAnyCapability(req.auth.capabilities, required)) {
      next(new AppError('FORBIDDEN', 'You do not have access to this.', { required }));
      return;
    }
    next();
  };
}

/** Signed in and holding at least one of the EXPENSE_HUB permissions; denials are logged. */
export function requirePermission(...options: string[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      next(new AppError('UNAUTHENTICATED', 'Please sign in.'));
      return;
    }
    if (!hasAnyPermission(req.auth.permissions, options)) {
      req.log.warn({ personId: req.auth.personId, required: options }, 'permission denied');
      next(
        new AppError('FORBIDDEN', 'You do not have access to this.', {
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
export function can(auth: AuthContext, ...options: string[]): boolean {
  return hasAnyPermission(auth.permissions, options);
}

/** Line managers and approval-step role holders (approval inbox). */
export const requireApprover: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    next(new AppError('UNAUTHENTICATED', 'Please sign in.'));
    return;
  }
  if (!isApprover(req.auth.capabilities)) {
    next(new AppError('FORBIDDEN', 'You do not approve claims.'));
    return;
  }
  next();
};

/** The signed-in context inside a guarded route. */
export function authOf(req: { auth?: AuthContext }): AuthContext {
  if (!req.auth) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
  return req.auth;
}

// ─── Row-level checks ───────────────────────────────────────────────────────

/** BUs whose claims this Finance user may see (API §1 "Fin"): the scope, with CLAIMS:VIEW. */
export function financeBusinessUnits(auth: AuthContext): BusinessUnit[] {
  return can(auth, PERMISSIONS.CLAIMS_VIEW) ? [...auth.businessUnits] : [];
}

/** Own · any step assignee or actor (past or current) · Finance for the report's BU. */
export function canViewReport(
  auth: AuthContext,
  report: Pick<ReportRow, 'personId' | 'businessUnit'>,
  steps: readonly Pick<ApprovalStepRow, 'assignedTo' | 'actedBy' | 'originalAssignee'>[],
): boolean {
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
export function canActOnStep(
  auth: AuthContext,
  step: Pick<ApprovalStepRow, 'status' | 'assignedTo'>,
): boolean {
  return step.status === 'PENDING' && step.assignedTo === auth.personId;
}

/** Own receipt, or a receipt on a report the user may view. */
export function canViewReceipt(
  auth: AuthContext,
  receipt: Pick<ReceiptRow, 'personId'>,
  report?: Pick<ReportRow, 'personId' | 'businessUnit'>,
  steps: readonly Pick<ApprovalStepRow, 'assignedTo' | 'actedBy' | 'originalAssignee'>[] = [],
): boolean {
  if (receipt.personId === auth.personId) return true;
  return report !== undefined && canViewReport(auth, report, steps);
}
