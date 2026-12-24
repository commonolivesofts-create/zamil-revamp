// TrainingHub module constants, ported from traininghub/packages/shared (permissions.ts, enums.ts).
// Permission keys must stay identical to the hub's: Security Administration already grants them.

export const MODULE_CODE = 'TRAINING_HUB';

const key = (resource, action) => `${MODULE_CODE}.${resource}:${action}`;

export const PERMISSIONS = Object.freeze({
  HUB_VIEW: key('HUB', 'VIEW'),
  /** The whole active employee directory (pickers, Setup → Employees). */
  DIRECTORY_VIEW: key('DIRECTORY', 'VIEW'),
  SETUP_VIEW: key('SETUP', 'VIEW'),
  /** Skills library, settings, eligibility rules, job mapping, employee positions. */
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
});

/** Reason sent with a 403 when the caller lacks a function permission. */
export const MISSING_PERMISSION = 'MISSING_PERMISSION';

/** Role codes on legacy approval steps (TH_APPROVAL_STEPS.ROLE_CODE), from the hub's workflow setup. */
export const ROLES = Object.freeze(['SYS_ADMIN', 'HR_ADMIN', 'HR_LEAD', 'FINANCE', 'TRAINER']);

/**
 * Who receives work that is routed to a group rather than a person. There are no Training Hub
 * roles of their own: the group is everyone holding the permission in Security Administration.
 * - LEGACY_STEPS: any pending legacy approval step routed to a hub role (requests raised before
 *   Workflow Manager V2) can be decided by REQUESTS:MANAGE holders, and they are reminded of it.
 * - PROFILE_REVIEW: a submitted job skill profile notifies POSITIONS:APPROVE holders.
 */
export const DUTY = Object.freeze({
  LEGACY_STEPS: PERMISSIONS.REQUESTS_MANAGE,
  PROFILE_REVIEW: PERMISSIONS.POSITIONS_APPROVE,
});

/** Tunable settings (TH_SETTINGS) with their defaults. */
export const SETTINGS = Object.freeze({
  LEVEL_RAISE_ON_PASS: { label: 'Levels gained on passing', type: 'int', def: '1' },
  LEVEL_CAP_AT_TARGET: { label: 'Do not raise above the target level', type: 'flag', def: 'N' },
  NO_EXAM_RAISES_LEVEL: {
    label: 'Attendance raises the level when a session has no exam',
    type: 'flag',
    def: 'N',
  },
  WAITLIST_AUTO_PROMOTE: {
    label: 'Promote the waitlist when a seat frees up',
    type: 'flag',
    def: 'Y',
  },
  PASS_THEORY_DEFAULT: { label: 'Default theory pass mark (%)', type: 'int', def: '70' },
  PASS_PRACTICAL_DEFAULT: { label: 'Default practical pass mark (0–10)', type: 'int', def: '6' },
  MIN_QUESTIONS: { label: 'Questions needed to publish an exam', type: 'int', def: '3' },
  REMIND_AFTER_DAYS: { label: 'Remind approver after (days)', type: 'int', def: '2' },
  ANNUAL_BUDGET_SAR: { label: 'Annual training budget (SAR)', type: 'int', def: '300000' },
  JSM_MIN_REQUIRED: { label: 'Profile: minimum required skills', type: 'int', def: '5' },
  JSM_REQUIRE_BEHAVIOURAL: {
    label: 'Profile: at least one behavioural skill required',
    type: 'flag',
    def: 'Y',
  },
  JSM_MANDATORY_SKILLS: {
    label: 'Profile: skill codes every position must require',
    type: 'text',
    def: '',
  },
  JSM_HR_APPROVAL: { label: 'Profile changes need HR approval', type: 'flag', def: 'Y' },
});

/** TrainingHub error codes → HTTP status (unchanged, so the client can branch on them). */
export const ERROR_HTTP_STATUS = Object.freeze({
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  INVALID_STATE: 409,
  POLICY_BLOCK: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  FUSION_ERROR: 502,
});

/** True when at least one of the keys is held (deny by default). */
export function hasAny(held, options) {
  return Array.isArray(held) && options.some((p) => held.includes(p));
}

export const SESSION_TYPES = Object.freeze(['INTERNAL', 'EXTERNAL']);
export const DELIVERY_MODES = Object.freeze(['IN_PERSON', 'ONLINE', 'BLENDED']);

/** Requests still in play (count against duplicates, clashes and seats in waiting). */
export const ACTIVE_STATUSES = Object.freeze(['PENDING', 'APPROVED', 'WAITLISTED']);
/** Requests that occupy a seat. */
export const SEATED_STATUSES = Object.freeze([
  'APPROVED',
  'ATTENDED',
  'COMPLETED',
  'NOT_PASSED',
  'NO_SHOW',
]);

/** Eligibility rules: each is a row in TH_ELIGIBILITY_RULES that HR can switch, re-grade and tune. */
export const ELIGIBILITY_RULES = Object.freeze({
  EMPLOYEE_ACTIVE: { label: 'Employee is active in Fusion', param: null },
  POSITION_MAPPED: { label: 'Employee is mapped to a position', param: null },
  PROFILE_APPROVED: { label: 'Position skill profile has been approved', param: null },
  MANAGER_REQUIRED: { label: 'Employee has a direct manager in Fusion', param: null },
  CUTOFF_DAYS: { label: 'Requests close N days before the session starts', param: 'days' },
  SKILL_IN_PROFILE: { label: 'Session skill is in the position profile (R or O)', param: null },
  EXTERNAL_OUTSIDE_PROFILE: {
    label: 'External session outside the profile (applies when the skill is not R/O)',
    param: null,
  },
  BELOW_TARGET: { label: 'Employee is below the target level for the skill', param: null },
  LEVEL_BAND: { label: "Current level is inside the session's level band", param: null },
  DUPLICATE_REQUEST: { label: 'No other active request for the same session', param: null },
  SAME_SKILL_ACTIVE: { label: 'No other active request for the same skill', param: null },
  TIME_CLASH: { label: 'No clash with another active request', param: null },
  TRAINER_SELF: { label: 'Trainer cannot request own session', param: null },
  YEARLY_LIMIT: { label: 'Yearly request limit per employee', param: 'requests' },
  YEARLY_COST_CAP: { label: 'Yearly external spend cap per employee (SAR)', param: 'SAR' },
  SEATS_FULL: { label: 'Session has free seats (else waitlist)', param: null },
  REASON_MIN_LENGTH: { label: 'Business reason minimum length', param: 'characters' },
  REASON_MIN_LENGTH_PAID: {
    label: 'Business reason minimum length for paid sessions',
    param: 'characters',
  },
});
