// Overtime Requisition Slip (legacy CI3 pmform OTR.php) on XXPZ_OT_REQ_HEADER / XXPZ_OT_REQ_LINE.
// Drafts only; approval runs through Workflow Manager V2 under OVERTIME_REQUISITION_FORM_CODE.
import { Router } from 'express';
import { createRequireCsrfToken } from '../../../middleware/csrf.js';
import { validate } from '../../../middleware/validate.js';
import { emptySchema } from '../../../shared/validation/common.validation.js';
import { isApprovalParticipant } from '../material-disposal/materialDisposal.routes.js';
import { createOvertimeRequisitionController } from './overtimeRequisition.controller.js';
import { createOvertimeRequisitionService } from './overtimeRequisition.service.js';
import { employeesQuery, headerParams, listQuery } from './overtimeRequisition.validation.js';

export const OVERTIME_REQUISITION_FORM_CODE = 'OVERTIME_REQUISITION';
export const OVERTIME_REQUISITION_RESOURCE = 'PRODUCTION_PLANNING.OVERTIME_REQUISITION';

export function overtimeRequisitionRoutes({
  authenticate,
  authorize,
  auditService,
  db = {},
  wf2Runtime = null,
  service = createOvertimeRequisitionService({
    ...(db.withConnection ? { withConnection: db.withConnection } : {}),
    ...(db.withTransaction ? { withTransaction: db.withTransaction } : {}),
  }),
}) {
  const RESOURCE = OVERTIME_REQUISITION_RESOURCE;
  const router = Router();
  router.use(authenticate, authorize(RESOURCE, 'VIEW'), (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  const csrf = createRequireCsrfToken({ auditService });
  const controller = createOvertimeRequisitionController(
    service,
    (connection, { userId, headerId }) =>
      isApprovalParticipant(wf2Runtime, connection, {
        userId,
        headerId,
        formCode: OVERTIME_REQUISITION_FORM_CODE,
      }),
  );

  router.get('/', validate({ query: listQuery }), controller.list);
  router.get(
    '/employees',
    authorize(RESOURCE, 'CREATE'),
    validate({ query: employeesQuery }),
    controller.employees,
  );
  // The body is validated by the service, which reports every offending line path.
  router.post(
    '/',
    csrf,
    authorize(RESOURCE, 'CREATE'),
    validate({ query: emptySchema }),
    controller.create,
  );
  router.get(
    '/:headerId',
    validate({ params: headerParams, query: emptySchema }),
    controller.detail,
  );
  router.put(
    '/:headerId',
    csrf,
    authorize(RESOURCE, 'UPDATE'),
    validate({ params: headerParams, query: emptySchema }),
    controller.update,
  );
  return router;
}
