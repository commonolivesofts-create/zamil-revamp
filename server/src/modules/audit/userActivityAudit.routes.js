import { Router } from 'express';
import { sendSuccess } from '../../shared/responses/apiResponse.js';
import {
  isSuperAdministrator,
  userActivityAuditService as defaultAuditService,
} from './userActivityAudit.service.js';

/**
 * Read-only Audit Dashboard API. Audit records are immutable and cannot be edited or deleted.
 * Access requires the existing SECURITY_ADMINISTRATION audit-viewing permission. Every user except
 * the Super Administrator only ever sees their own activity; client filters cannot widen that scope.
 */
export function createUserActivityAuditRouter({
  authenticate,
  requirePermission,
  auditService = defaultAuditService,
}) {
  const router = Router();

  router.get(
    '/activities',
    authenticate,
    requirePermission('SECURITY_ADMINISTRATION.SECURITY_AUDIT', 'VIEW'),
    async (req, res) => {
      const allUsers = isSuperAdministrator(req.auth);
      const filters = {
        employeeNumber: req.query.employeeNumber,
        username: req.query.username,
        userId: req.query.userId,
        eventCategory: req.query.eventCategory,
        actionType: req.query.actionType,
        moduleName: req.query.moduleName,
        status: req.query.status,
        sessionId: req.query.sessionId,
        dateFrom: req.query.dateFrom,
        dateTo: req.query.dateTo,
        page: req.query.page,
        pageSize: req.query.pageSize,
      };
      if (!allUsers) {
        // Force the signed-in user's own rows; ignore employee/user filters from the client.
        filters.userId = req.auth.userId;
        filters.employeeNumber = undefined;
        filters.username = undefined;
      }
      const result = await auditService.listAudits(filters);
      sendSuccess(res, { ...result, scope: allUsers ? 'ALL' : 'SELF' });
    },
  );

  router.get(
    '/employees',
    authenticate,
    requirePermission('SECURITY_ADMINISTRATION.SECURITY_AUDIT', 'VIEW'),
    async (req, res) => {
      if (!isSuperAdministrator(req.auth)) {
        return sendSuccess(res, { items: [] });
      }
      const items = await auditService.listEmployees();
      sendSuccess(res, { items });
    },
  );

  return router;
}
