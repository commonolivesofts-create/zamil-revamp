// TRAINING_HUB permission keys, granted in Security Administration (Zamil RBAC). The catalogue is
// registered from client/src/config/registry/modules/trainingHub.module.js; keep the two in step
// (apps/api/src/permissions.test.ts checks this list against that file).
//
// Function access ("may this user schedule sessions?") comes from these permissions. Row access
// ("which requests?") stays in the domain rules: self, managers (two levels, HCM hierarchy),
// approval-step participants and the session trainer need no grant.
import type { RoleCode } from './enums';

const key = <R extends string, A extends string>(resource: R, action: A) =>
  `TRAINING_HUB.${resource}:${action}` as const;

export const PERMISSIONS = {
  HUB_VIEW: key('HUB', 'VIEW'),
  /** The whole active employee directory (pickers, Setup → Employees). */
  DIRECTORY_VIEW: key('DIRECTORY', 'VIEW'),
  SETUP_VIEW: key('SETUP', 'VIEW'),
  /** Skills library, settings, eligibility rules, workflow, job mapping, employee positions. */
  SETUP_MANAGE: key('SETUP', 'MANAGE'),
  /** Schedule, edit and cancel sessions; run any session as its trainer. */
  SESSIONS_MANAGE: key('SESSIONS', 'MANAGE'),
  /** Create, edit and delete any position's skill profile. */
  POSITIONS_MANAGE: key('POSITIONS', 'MANAGE'),
  /** Approve or return submitted skill profiles. */
  POSITIONS_APPROVE: key('POSITIONS', 'APPROVE'),
  /** See every training request. */
  REQUESTS_VIEW: key('REQUESTS', 'VIEW'),
  /** Raise and withdraw requests for anyone. */
  REQUESTS_MANAGE: key('REQUESTS', 'MANAGE'),
  /** See anyone's skills (team and gap pages for the whole company). */
  SKILLS_VIEW: key('SKILLS', 'VIEW'),
  /** Assess anyone's skills (managers assess their team without it). */
  SKILLS_UPDATE: key('SKILLS', 'UPDATE'),
  REPORTS_VIEW: key('REPORTS', 'VIEW'),
  REPORTS_EXPORT: key('REPORTS', 'EXPORT'),
  /** Create and end delegations on behalf of others. */
  DELEGATIONS_MANAGE: key('DELEGATIONS', 'MANAGE'),
  AUDIT_VIEW: key('AUDIT', 'VIEW'),
  INTEGRATION_VIEW: key('INTEGRATION', 'VIEW'),
  INTEGRATION_RUN: key('INTEGRATION', 'RUN'),
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const ALL = Object.values(PERMISSIONS);
const P = PERMISSIONS;

/**
 * What each former TrainingHub role allows. The Zamil roles created for them
 * (server/database-changes/20261216_traininghub_roles) carry exactly these grants, and the dev
 * quick login derives a persona's permissions from it.
 */
export const ROLE_PERMISSIONS: Record<RoleCode, readonly Permission[]> = {
  // Everything except approving skill profiles: as before, a system administrator who is not in HR
  // still sends their profile to HR (separation of duties).
  SYS_ADMIN: ALL.filter((p) => p !== P.POSITIONS_APPROVE),
  HR_ADMIN: ALL,
  HR_LEAD: [P.HUB_VIEW, P.DIRECTORY_VIEW, P.REQUESTS_VIEW, P.SKILLS_VIEW, P.REPORTS_VIEW, P.REPORTS_EXPORT],
  FINANCE: [P.HUB_VIEW, P.REQUESTS_VIEW, P.REPORTS_VIEW, P.REPORTS_EXPORT],
  TRAINER: [P.HUB_VIEW],
};

/**
 * The Zamil role that stands for each TrainingHub role. Approval steps routed to a role go to its
 * members, read from Security Administration (the same roles Workflow Manager V2 resolves).
 */
export const ZAMIL_ROLE_CODE: Record<RoleCode, string> = {
  SYS_ADMIN: 'TRAINING_HUB_SYS_ADMIN',
  HR_ADMIN: 'TRAINING_HUB_HR_ADMIN',
  HR_LEAD: 'TRAINING_HUB_HR_LEAD',
  FINANCE: 'TRAINING_HUB_FINANCE',
  TRAINER: 'TRAINING_HUB_TRAINER',
};

/** Reason sent with a 403 when the caller lacks a function permission. */
export const MISSING_PERMISSION = 'MISSING_PERMISSION';

/** True when at least one of the keys is held (deny by default). */
export function hasAny(held: readonly string[] | undefined, options: readonly string[]): boolean {
  return !!held && options.some((p) => held.includes(p));
}
