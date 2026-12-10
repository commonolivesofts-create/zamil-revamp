import { Router } from 'express';
import { createRequireCsrfToken } from '../../../../middleware/csrf.js';
import { validate } from '../../../../middleware/validate.js';
import { createInterviewAssessmentController } from './interviewAssessment.controller.js';
import {
  emptyBodySchema,
  emptyQuerySchema,
  headerIdParams,
  listQuerySchema,
  countsBody,
  createBodySchema,
  updateBodySchema,
} from './interviewAssessment.validation.js';

// Key mirrors the owner-registered Oracle catalogue: module INTERVIEW_ASSESSMENTS, resource
// INTERVIEW_ASSESSMENTS.
const INTERVIEW_ASSESSMENTS = 'HR.INTERVIEW_ASSESSMENTS';

/**
 * Interview Assessment Form CRUD, mounted at /api/v1/hr/interview-assessments. Every route
 * requires an authenticated session and the HR.INTERVIEW_ASSESSMENTS action
 * (re-evaluated in Oracle per request); changes also require the session-bound CSRF token.
 * Validation runs after authorization. The lookups are declared before /:headerId.
 */
export function createInterviewAssessmentRouter({
  interviewAssessmentService,
  authorize,
  authenticate,
  auditService,
}) {
  const controller = createInterviewAssessmentController({ interviewAssessmentService });
  const requireCsrfToken = createRequireCsrfToken({ auditService });
  const read = (action, schemas = {}) => [
    authenticate,
    authorize(INTERVIEW_ASSESSMENTS, action),
    validate({ query: emptyQuerySchema, ...schemas }),
  ];
  const write = (action, schemas = {}) => [
    authenticate,
    requireCsrfToken,
    authorize(INTERVIEW_ASSESSMENTS, action),
    validate({ query: emptyQuerySchema, body: emptyBodySchema, ...schemas }),
  ];
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', ...read('VIEW', { query: listQuerySchema }), controller.list);
  // Read-only: the list totals of many filter sets (dashboard). POST for the body, so CSRF too.
  router.post('/counts', ...write('VIEW', { body: countsBody }), controller.counts);
  router.get('/lookups/payroll-units', ...read('VIEW'), controller.payrollUnits);
  router.get('/lookups/candidate-sources', ...read('VIEW'), controller.candidateSources);
  router.get('/lookups/nationalities', ...read('VIEW'), controller.nationalities);
  router.get('/lookups/requisitions', ...read('VIEW'), controller.requisitions);
  router.get('/lookups/employees', ...read('VIEW'), controller.employees);
  router.post('/', ...write('CREATE', { body: createBodySchema }), controller.create);
  router.get('/:headerId', ...read('VIEW', { params: headerIdParams }), controller.get);
  router.put(
    '/:headerId',
    ...write('UPDATE', { params: headerIdParams, body: updateBodySchema }),
    controller.update,
  );
  // Workflow Manager V2: submit (or resubmit after rejection) for approval.
  router.post(
    '/:headerId/submit',
    ...write('UPDATE', { params: headerIdParams }),
    controller.submit,
  );
  router.delete('/:headerId', ...write('DELETE', { params: headerIdParams }), controller.remove);

  return router;
}
