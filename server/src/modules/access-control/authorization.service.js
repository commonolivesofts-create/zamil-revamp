import { POOLS, withConnection as defaultWithConnection } from '../../database/oracle.js';
import { ACTOR_TYPES, AUDIT_EVENTS, AUDIT_OUTCOMES } from '../audit/securityAudit.service.js';
import { PRIVILEGE_CLASSIFICATION } from '../auth/auth.policy.js';
import * as defaultRepository from './authorization.repository.js';

const CODE = /^[A-Z][A-Z0-9_]*$/;

/**
 * Parses a permission key `MODULE_CODE.RESOURCE_CODE` plus an action. RESOURCE_CODE is unique only
 * within its module (UQ_ZRV_RES_MOD_CODE), so the module is part of every key. Codes cannot contain
 * a dot, so the key is unambiguous. Throws at startup for a malformed route declaration.
 */
export function parsePermission(resourceKey, actionCode) {
  const normalizedResourceKey = String(resourceKey).trim();
  const [moduleCode, resourceCode, extra] = normalizedResourceKey.split('.');
  if (extra !== undefined || !CODE.test(moduleCode ?? '') || !CODE.test(resourceCode ?? '')) {
    throw new Error(`Invalid permission resource key: ${normalizedResourceKey}`);
  }
  if (!CODE.test(actionCode ?? '')) {
    throw new Error(`Invalid permission action: ${actionCode}`);
  }
  return { moduleCode, resourceCode, actionCode };
}

export const permissionLabel = ({ moduleCode, resourceCode, actionCode }) =>
  `${moduleCode}.${resourceCode}:${actionCode}`;

const isSecurityModule = (moduleCode) =>
  PRIVILEGE_CLASSIFICATION.securityAdministrationModuleCodes.includes(moduleCode);

/**
 * Pure decision (deny by default): unknown or inactive permission → deny; active DENY override →
 * deny (wins over everything); ALLOW override or role grant → allow; otherwise deny. A
 * security-administration permission additionally requires an MFA-verified session, unless the
 * validated non-production exception (`adminMfaRequired: false`) is active. The exception only
 * waives the MFA condition: the grant, DENY and catalogue rules still apply, and the session stays
 * unverified.
 */
export function decide(facts, permission, auth, { adminMfaRequired = true } = {}) {
  if (!facts) return { allowed: false, reason: 'PERMISSION_UNKNOWN' };
  if (!facts.catalogActive) return { allowed: false, reason: 'PERMISSION_INACTIVE' };
  if (facts.denied) return { allowed: false, reason: 'EXPLICIT_DENY' };
  if (!facts.allowedByOverride && !facts.allowedByRole)
    return { allowed: false, reason: 'NO_GRANT' };
  if (isSecurityModule(permission.moduleCode) && !auth.mfaVerified && adminMfaRequired !== false) {
    return { allowed: false, reason: 'MFA_REQUIRED' };
  }
  return { allowed: true, permissionId: facts.permissionId };
}

export function createAuthorizationService({
  repository = defaultRepository,
  auditService,
  withConnection = defaultWithConnection,
  // config.auth.adminMfaRequired; false only for a validated non-production exception.
  adminMfaRequired = true,
}) {
  const mfaPolicy = { adminMfaRequired };
  return {
    /** Whether security administration currently requires an MFA-verified session. */
    adminMfaRequired: adminMfaRequired !== false,

    /** Request-time decision for the authenticated user (`req.auth`). Denials are audited. */
    async check(auth, permission, context) {
      const facts = await withConnection(POOLS.LOW, (connection) =>
        repository.findPermissionDecision(connection, { userId: auth.userId, ...permission }),
      );
      const decision = decide(facts, permission, auth, mfaPolicy);
      if (!decision.allowed) {
        await auditService.recordIndependently({
          eventCode: AUDIT_EVENTS.ACCESS_DENIED,
          outcome: AUDIT_OUTCOMES.DENIED,
          actorType: ACTOR_TYPES.USER,
          actorUserId: auth.userId,
          subjectUserId: auth.userId,
          target: { type: 'USER_SESSION', id: auth.sessionId },
          reasonCode: decision.reason,
          details: { permission: permissionLabel(permission) },
          context,
        });
      }
      return decision;
    },

    /**
     * Whether a user effectively holds a permission (no MFA aspect, no audit): escalation checks.
     * Pass `{ connection }` when the caller already holds a pooled connection (or is inside a
     * transaction): the decision then runs on it. Taking a second LOW connection while holding
     * one lets a burst of concurrent requests exhaust the pool and wait on each other until the
     * queue times out (503), possibly while holding row locks.
     */
    async holds(userId, permission, { connection } = {}) {
      const query = (c) => repository.findPermissionDecision(c, { userId, ...permission });
      const facts = connection ? await query(connection) : await withConnection(POOLS.LOW, query);
      return Boolean(
        facts?.catalogActive && !facts.denied && (facts.allowedByOverride || facts.allowedByRole),
      );
    },

    /** Every effective permission of a user (`connection`: see holds()). */
    effectivePermissions(userId, { connection } = {}) {
      const query = (c) => repository.listEffectivePermissions(c, userId);
      return connection ? query(connection) : withConnection(POOLS.LOW, query);
    },

    /** Who holds each permission `MODULE.RESOURCE:ACTION`, and for which business units. */
    permissionHolders(keys, { connection } = {}) {
      const query = (c) => repository.listPermissionHolders(c, keys);
      return connection ? query(connection) : withConnection(POOLS.LOW, query);
    },
  };
}
