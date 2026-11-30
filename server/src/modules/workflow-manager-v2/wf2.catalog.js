/*
 * Workflow Manager V2 constants (docs/workflow-manager-v2/). V2 is a separate feature from the
 * Workflow Manager (V1, src/modules/workflow-manager/): it never imports V1 code and never reads
 * or writes XX_ZRV_WF_* tables. Its own tables are XX_ZRV_WF2_* (docs/db/migrations/
 * 2026-11-25-wf2-configuration-schema/).
 *
 * Permission keys mirror the WORKFLOW_MANAGER_V2 module of the client registry
 * (client/src/config/registry/modules/workflowManagerV2.module.js), which the RBAC catalogue
 * registration (`npm run db:rbac-register -- --module=WORKFLOW_MANAGER_V2`) reads. Until they are
 * registered and granted every route denies (default deny).
 */
export const WF2_MODULE_CODE = 'WORKFLOW_MANAGER_V2';

const key = (resource) => `${WF2_MODULE_CODE}.${resource}`;

export const PERMISSIONS = Object.freeze({
  OVERVIEW: key('OVERVIEW'), // VIEW
  FORMS: key('FORMS'), // VIEW CREATE UPDATE ACTIVATE DEACTIVATE
  FORM_RUNTIME: key('FORM_RUNTIME'), // ACTIVATE DEACTIVATE (per-form live execution switch)
  MAPPINGS: key('MAPPINGS'), // VIEW CREATE UPDATE DELETE
  WORKFLOWS: key('WORKFLOWS'), // VIEW CREATE UPDATE DELETE
  TEMPLATES: key('TEMPLATES'), // VIEW CREATE UPDATE DELETE RUN (authorized test-send)
  PUBLICATION: key('PUBLICATION'), // SUBMIT APPROVE REJECT RELEASE (publish) CLOSE (retire)
  MY_DELEGATIONS: key('MY_DELEGATIONS'), // VIEW CREATE REVOKE (own rules)
  DELEGATION_ADMIN: key('DELEGATION_ADMIN'), // VIEW CREATE REVOKE (anyone's rules)
  WORKLIST: key('WORKLIST'), // VIEW (action portal; task ownership is checked per item)
  MONITOR: key('MONITOR'), // VIEW EXPORT
  RECOVERY: key('RECOVERY'), // MANAGE (exceptions, mail retry, SLA run)
});

/** Lifecycle of every versioned configuration object (mapping, workflow, template). */
export const LIFECYCLE = Object.freeze({
  DRAFT: 'DRAFT',
  REVIEW: 'REVIEW',
  APPROVED: 'APPROVED',
  PUBLISHED: 'PUBLISHED',
  RETIRED: 'RETIRED',
});
export const LIFECYCLE_STATES = Object.freeze(Object.values(LIFECYCLE));
export const OPEN_STATES = Object.freeze([LIFECYCLE.DRAFT, LIFECYCLE.REVIEW, LIFECYCLE.APPROVED]);

/** Form trigger events a registered form may declare (form-owned submission points). */
export const TRIGGER_EVENTS = Object.freeze({
  SUBMIT: 'SUBMIT',
  RESUBMIT: 'RESUBMIT',
});
export const TRIGGER_EVENT_CODES = Object.freeze(Object.values(TRIGGER_EVENTS));

/** Modules whose resources can never be registered as workflow forms. */
export const PROTECTED_MODULE_CODES = Object.freeze([
  'SECURITY_ADMINISTRATION',
  'WORKFLOW_MANAGER',
  WF2_MODULE_CODE,
]);

/** The schema that owns the business form tables; mappings may only read objects it owns. */
export const ALLOWED_SOURCE_OWNERS = Object.freeze(['XXZP']);

/** Application security, session, RBAC and workflow tables (V1 and V2) are never form sources. */
export const PROTECTED_OBJECT_PREFIXES = Object.freeze(['XX_ZRV_']);

export const isProtectedObjectName = (objectName) =>
  PROTECTED_OBJECT_PREFIXES.some((prefix) => objectName.startsWith(prefix));
