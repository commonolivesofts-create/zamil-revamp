import { userActivityAuditService } from '../modules/audit/userActivityAudit.service.js';

function inferActionType(method, path) {
  const lower = path.toLowerCase();
  if (lower.includes('/approve')) return 'APPROVE';
  if (lower.includes('/reject')) return 'REJECT';
  if (lower.includes('/cancel')) return 'CANCEL';
  if (lower.includes('/submit')) return 'SUBMIT';
  if (lower.includes('/upload') || lower.includes('/attachment')) {
    return method === 'GET' ? 'FILE_DOWNLOAD' : 'FILE_UPLOAD';
  }
  if (lower.includes('/download') || lower.includes('/export')) return 'FILE_DOWNLOAD';
  if (lower.includes('/report')) return 'REPORT_GENERATE';

  switch (method) {
    case 'POST':
      return 'CREATE';
    case 'PUT':
    case 'PATCH':
      return 'UPDATE';
    case 'DELETE':
      return 'DELETE';
    default:
      return 'PAGE_VIEW';
  }
}

function inferModuleName(path) {
  const parts = path
    .replace(/^\/api\/v\d+\//, '')
    .split('/')
    .filter(Boolean);
  return (parts[0] || 'CORE').toUpperCase();
}

function inferRecordId(req) {
  return req.params?.id || req.params?.userId || req.params?.requestId || null;
}

/**
 * Centralized middleware that records meaningful authenticated HR module activities
 * (CREATE, UPDATE, DELETE, APPROVE, REJECT, CANCEL, SUBMIT, FILE_UPLOAD, FILE_DOWNLOAD,
 * REPORT_GENERATE, PAGE_VIEW, UNAUTHORIZED_ACCESS) into USER_ACTIVITY_AUDIT.
 */
export function createActivityAuditMiddleware({ auditService = userActivityAuditService } = {}) {
  return function activityAuditMiddleware(req, res, next) {
    const start = Date.now();
    const path = req.originalUrl || req.url || '';

    // Skip noisy health/csrf/audit-self-polling and internal read-query POST endpoints
    const lowerPath = path.toLowerCase();
    if (
      lowerPath.includes('/health') ||
      lowerPath.includes('/auth/csrf') ||
      lowerPath.includes('/auth/session/keepalive') ||
      lowerPath.startsWith('/api/v1/audit') ||
      (req.method === 'POST' &&
        (lowerPath.includes('/counts') ||
          lowerPath.includes('/search') ||
          lowerPath.includes('/query') ||
          lowerPath.includes('/list') ||
          lowerPath.includes('/lookup') ||
          lowerPath.includes('/options') ||
          // The live policy checklist: runs on every edit of the claim form, saves nothing
          lowerPath.includes('/expense-hub/expenses/validate')))
    ) {
      return next();
    }

    res.on('finish', () => {
      if (!req.auth?.userId) return;

      const executionTimeMs = Date.now() - start;
      const statusCode = res.statusCode;
      let status = 'SUCCESS';
      let actionType = inferActionType(req.method, path);
      let eventCategory = 'ACTIVITY';

      if (statusCode === 401 || statusCode === 403) {
        status = 'DENIED';
        actionType = 'UNAUTHORIZED_ACCESS';
        eventCategory = 'SECURITY';
      } else if (statusCode >= 400) {
        status = 'FAILED';
      }

      const newValues =
        ['POST', 'PUT', 'PATCH'].includes(req.method) &&
        req.body &&
        Object.keys(req.body).length > 0
          ? req.body
          : null;

      auditService.logActivity({
        userId: req.auth.userId,
        employeeNumber: req.auth.employeeNumber ?? null,
        username: req.auth.username ?? null,
        sessionId: req.auth.sessionId ? String(req.auth.sessionId) : null,
        eventCategory,
        actionType,
        actionDescription: `${req.method} ${path} (${statusCode})`,
        moduleName: inferModuleName(path),
        pageName: path.split('?')[0],
        entityType: inferModuleName(path),
        recordId: inferRecordId(req),
        newValues,
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
        requestId: req.id ?? null,
        requestMethod: req.method,
        requestPath: path.split('?')[0],
        httpStatusCode: statusCode,
        executionTimeMs,
        status,
        performedBy: req.auth.userId,
      });
    });

    next();
  };
}
