// Workflow Manager V2 ↔ expense claims (docs/workflow-manager-v2/guides/08-FORM-INTEGRATION.md).
// V2 owns the approval route; this module owns EH_REPORTS.STATUS. V2 calls the handler on its own
// connection and inside its own transaction: nothing here commits, and an error rolls the whole
// decision back.
import oracledb from 'oracledb';
import { userName } from '../../workflow-manager-v2/forms/forms.repository.js';
import { formHandlerRegistry } from '../../workflow-manager-v2/integration/formHandlers.js';
import { hubAccess } from '../auth/context.js';
import { can, canViewReport, coversBusinessUnit } from '../auth/rbac.js';
import {
  assertNotOwnClaim,
  lockReport,
  recordAuditOutcome,
  transitionReport,
} from '../domain/integrity.js';
import { EhError } from '../expenseHub.errors.js';
import { auditIfSelected } from '../reports/workflow.js';
import { PERMISSIONS, normalizeBusinessUnit } from '../shared/index.js';
import { CLAIM_FORM_CODE, reportIdOf } from './claimWorkflow.js';

const IN_APPROVAL = ['PENDING_APPROVAL', 'PENDING_AUDIT'];
/** The request ended without a decision: the claimant may edit and submit the claim again. */
const REOPENED = ['RETURNED', 'WITHDRAWN', 'CANCELLED'];

/**
 * The employee behind a Zamil account: `{ employeeNumber, name }`. userName() has an alias `u` of its
 * own, so this query must not use it.
 */
export async function findAccount(connection, userId) {
  const { rows } = await connection.execute(
    `SELECT account.employee_number, ${userName('account.user_id')} AS full_name
       FROM xx_zrv_users account
      WHERE account.user_id = :userId`,
    { userId },
    { outFormat: oracledb.OUT_FORMAT_OBJECT },
  );
  const [account] = rows;
  return {
    employeeNumber: account?.EMPLOYEE_NUMBER ? String(account.EMPLOYEE_NUMBER) : null,
    name: account?.FULL_NAME ?? null,
  };
}

/** Whether one of the approvers may audit claims of this business unit. */
function hasAuditor(holders, approverUserIds, businessUnit) {
  const approvers = new Set(approverUserIds.map(String));
  const unit = normalizeBusinessUnit(businessUnit);
  return holders.some(
    (holder) =>
      approvers.has(String(holder.userId)) &&
      (!holder.businessUnits || holder.businessUnits.includes(unit)),
  );
}

/**
 * @param {object} deps
 * @param {object} deps.data data layer; its repositories are bound to V2's connection
 * @param {object} deps.workflow approvals/claimWorkflow.js
 * @param {{ effectivePermissions: Function, permissionHolders: Function }} deps.authorizationService
 * @param {Function|null} [deps.notifyReady] notifications/readyForPayment.js
 */
export function createClaimHandler({
  data,
  clock,
  workflow,
  authorizationService,
  accountOf = findAccount,
  notifyReady = null,
}) {
  /**
   * Who acted. An approver may have no ExpenseHub profile: the history then keeps their name and
   * no person id. `known`: their employee number, when the caller has it.
   */
  async function actorOf(r, connection, userId, known = null) {
    const byNumber = (number) => (number ? r.employees.getByPersonNumber(number) : undefined);
    const profile = userId ? await byNumber(known) : undefined;
    if (profile) {
      return { personId: profile.personId, employeeNumber: known, name: profile.fullName };
    }
    const account = userId ? await accountOf(connection, userId) : null;
    const number = account?.employeeNumber;
    const employee = number === known ? undefined : await byNumber(number);
    return {
      personId: employee?.personId ?? null,
      employeeNumber: account?.employeeNumber ?? null,
      name: employee?.fullName ?? account?.name ?? null,
    };
  }

  async function approve(r, report, actor, { at, comment, detail }) {
    await assertNotOwnClaim(r, report, actor.employeeNumber);
    const audited = report.status === 'PENDING_AUDIT';
    if (audited) {
      await recordAuditOutcome(r, report.reportId, actor.personId, 'RELEASED', {
        notes: comment,
        at,
      });
    }
    await transitionReport(r, report.reportId, 'READY_FOR_PAYMENT', actor.personId, {
      action: audited ? 'AUDIT_RELEASED' : 'APPROVED',
      at,
      patch: { approvedAt: at, releasedAt: at },
      detail,
    });
    await notifyReady?.(r, report);
  }

  async function reject(r, report, actor, { at, comment, detail }) {
    await assertNotOwnClaim(r, report, actor.employeeNumber);
    if (report.status === 'PENDING_AUDIT') {
      await recordAuditOutcome(r, report.reportId, actor.personId, 'REJECTED', {
        notes: comment,
        at,
      });
    }
    await transitionReport(r, report.reportId, 'REJECTED', actor.personId, {
      action: 'REJECTED',
      at,
      detail,
    });
  }

  /** `status` → the claim status it leads to; a claim already there is left alone. */
  const DONE = {
    APPROVED: 'READY_FOR_PAYMENT',
    REJECTED: 'REJECTED',
    ...Object.fromEntries(REOPENED.map((status) => [status, 'DRAFT'])),
  };

  async function applyStatus(
    r,
    connection,
    { recordKey, status, actorUserId, actorEmployeeNumber = null, comment = null },
  ) {
    const report = await lockReport(r, reportIdOf(recordKey));
    const pending = IN_APPROVAL.includes(report.status);
    // Submitting set PENDING_APPROVAL before it started the request.
    if (status === 'IN_PROCESS' && pending) return;
    if (DONE[status] && report.status === DONE[status]) return;
    if (!DONE[status] || !pending) {
      throw new EhError('INVALID_STATE', `A claim that is ${report.status} cannot be ${status}.`, {
        status: report.status,
      });
    }
    const actor = await actorOf(r, connection, actorUserId, actorEmployeeNumber);
    const outcome = {
      at: clock().toISOString(),
      comment,
      detail: { comment, ...(actor.personId === null ? { actorName: actor.name } : {}) },
    };
    if (status === 'APPROVED') await approve(r, report, actor, outcome);
    else if (status === 'REJECTED') await reject(r, report, actor, outcome);
    else {
      await transitionReport(r, report.reportId, 'DRAFT', actor.personId, {
        action: status,
        at: outcome.at,
        patch: { auditSelected: 'N', infoRequested: 'N' },
        detail: outcome.detail,
      });
    }
  }

  return {
    formCode: CLAIM_FORM_CODE,

    /** The rule of the claim page itself: an ExpenseHub user who may see this claim. */
    canView(connection, { userId, employeeNumber = null, recordKey }) {
      return data.on(connection, async (r) => {
        const reportId = reportIdOf(recordKey);
        const report = reportId === null ? undefined : await r.reports.get(reportId);
        if (!report) return false;
        const access = hubAccess(
          await authorizationService.effectivePermissions(userId, { connection }),
        );
        if (!can(access, PERMISSIONS.HUB_VIEW)) return false;
        const { personId } = await actorOf(r, connection, userId, employeeNumber);
        return canViewReport({ ...access, personId }, report, () =>
          workflow.isParticipant(r, reportId, userId),
        );
      });
    },

    applyStatus(connection, change) {
      return data.on(connection, (r) => applyStatus(r, connection, change), { write: true });
    },

    /**
     * A question to the claimant opens the claim for a missing receipt or a clearer text, without
     * starting the approval again (OQ-06). A question to someone else is only recorded.
     */
    onInformation(
      connection,
      { recordKey, open, answered, toRequester, comment, actorUserId, actorEmployeeNumber = null },
    ) {
      return data.on(
        connection,
        async (r) => {
          const report = await lockReport(r, reportIdOf(recordKey));
          const actor = await actorOf(r, connection, actorUserId, actorEmployeeNumber);
          const infoRequested = open && toRequester ? 'Y' : 'N';
          if ((report.infoRequested ?? 'N') !== infoRequested) {
            await r.reports.update(
              report.reportId,
              { infoRequested },
              { actorId: actor.personId, expectedVersion: report.version },
            );
          }
          await r.reportHistory.append({
            entityType: 'REPORT',
            entityId: report.reportId,
            at: clock().toISOString(),
            actorId: actor.personId,
            action: open ? 'INFO_REQUESTED' : answered ? 'INFO_REPLIED' : 'INFO_WITHDRAWN',
            fromStatus: null,
            toStatus: null,
            detail: { comment, ...(actor.personId === null ? { actorName: actor.name } : {}) },
          });
        },
        { write: true },
      );
    },

    /** An audit is decided on the audit page, beside the receipts and amounts it checks. */
    decisionPage(connection, { userId, recordKey }) {
      return data.on(connection, async (r) => {
        const report = await r.reports.get(reportIdOf(recordKey));
        if (report?.status !== 'PENDING_AUDIT') return null;
        const access = hubAccess(
          await authorizationService.effectivePermissions(userId, { connection }),
        );
        return coversBusinessUnit(access, PERMISSIONS.AUDIT_MANAGE, report.businessUnit)
          ? `/hr/expense-hub/audit/${report.reportId}`
          : null;
      });
    },

    /**
     * The last level is the audit (FR-AUD-01): when one of its approvers is an auditor for the
     * claim's business unit, the audit rules decide whether the claim needs a full audit.
     */
    onLevelStarted(
      connection,
      { recordKey, levelName, isLast, approverUserIds, actorUserId, actorEmployeeNumber = null },
    ) {
      return data.on(
        connection,
        async (r) => {
          if (!isLast) return;
          const report = await lockReport(r, reportIdOf(recordKey));
          if (report.status !== 'PENDING_APPROVAL') return;
          const holders = await authorizationService.permissionHolders([PERMISSIONS.AUDIT_MANAGE], {
            connection,
          });
          if (!hasAuditor(holders, approverUserIds, report.businessUnit)) return;
          const actor = await actorOf(r, connection, actorUserId, actorEmployeeNumber);
          await auditIfSelected(r, report.reportId, {
            levelName,
            actorId: actor.personId,
            at: clock().toISOString(),
          });
        },
        { write: true },
      );
    },
  };
}

/** Registers the handler once: tests may compose the application more than once. */
export function registerClaimHandler({ registry = formHandlerRegistry, ...deps }) {
  if (!registry.has(CLAIM_FORM_CODE)) registry.register(createClaimHandler(deps));
}
