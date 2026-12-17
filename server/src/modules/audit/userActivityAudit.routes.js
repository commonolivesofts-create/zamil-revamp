import { Router } from 'express';
import { sendSuccess } from '../../shared/responses/apiResponse.js';
import { userActivityAuditService as defaultAuditService } from './userActivityAudit.service.js';

/**
 * Read-only Audit Dashboard API. Audit records are immutable and cannot be edited or deleted.
 * Access requires the existing SECURITY_ADMINISTRATION audit-viewing permission.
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
      const result = await auditService.listAudits({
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
      });
      sendSuccess(res, result);
    },
  );

  router.get(
    '/employees',
    authenticate,
    requirePermission('SECURITY_ADMINISTRATION.SECURITY_AUDIT', 'VIEW'),
    async (_req, res) => {
      const items = await auditService.listEmployees();
      sendSuccess(res, { items });
    },
  );

  return router;
}
