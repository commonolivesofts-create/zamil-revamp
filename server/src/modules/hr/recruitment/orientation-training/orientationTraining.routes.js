import { Router } from 'express';
import { createRequireCsrfToken } from '../../../../middleware/csrf.js';
import { validate } from '../../../../middleware/validate.js';
import { createOrientationTrainingController } from './orientationTraining.controller.js';
import {
  activitiesQuerySchema,
  activityDelegateBody,
  activityOutcomeBody,
  activityRescheduleBody,
  createBodySchema,
  emptyBodySchema,
  emptyQuerySchema,
  employeesQuerySchema,
  employeeDetailsQuerySchema,
  flagQuerySchema,
  headerIdParams,
  lineIdParams,
  listQuerySchema,
  countsBody,
  recordQuerySchema,
  skillsQuerySchema,
  updateBodySchema,
} from './orientationTraining.validation.js';

const ORIENTATION_TRAININGS = 'HR.ORIENTATION_TRAININGS';
const ORIENTATION_ACTIVITIES = 'HR.ORIENTATION_ACTIVITIES';

export function createOrientationTrainingRouter({
  orientationTrainingService,
  authorize,
  authenticate,
  auditService,
}) {
  const controller = createOrientationTrainingController({ orientationTrainingService });
  const requireCsrfToken = createRequireCsrfToken({ auditService });
  const read = (schemas = {}) => [
    authenticate,
    authorize(ORIENTATION_TRAININGS, 'VIEW'),
    validate({ query: emptyQuerySchema, ...schemas }),
  ];
  const write = (action, schemas = {}) => [
    authenticate,
    requireCsrfToken,
    authorize(ORIENTATION_TRAININGS, action),
    validate({ query: emptyQuerySchema, body: emptyBodySchema, ...schemas }),
  ];
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', ...read({ query: listQuerySchema }), controller.list);
  // Read-only: the list totals of many filter sets (dashboard). POST for the body, so CSRF too.
  router.post('/counts', ...write('VIEW', { body: countsBody }), controller.counts);
  router.get('/lookups/flag', ...read({ query: flagQuerySchema }), controller.flag);
  router.get('/lookups/employees', ...read({ query: employeesQuerySchema }), controller.employees);
  router.get('/lookups/managers', ...read(), controller.managers);
  router.get(
    '/lookups/employee-details',
    ...read({ query: employeeDetailsQuerySchema }),
    controller.employeeDetails,
  );
  router.get('/lookups/skills', ...read({ query: skillsQuerySchema }), controller.skills);
  // Orientation activities are guarded by Security Administration permissions (HR.ORIENTATION_ACTIVITIES)
  // in addition to the per-activity assignment / HR check inside the service.
  router.get(
    '/activities/mine',
    authenticate,
    authorize(ORIENTATION_ACTIVITIES, 'VIEW'),
    validate({ query: activitiesQuerySchema }),
    controller.myActivities,
  );
  router.get(
    '/activities/trainers',
    authenticate,
    authorize(ORIENTATION_ACTIVITIES, 'ASSIGN'),
    validate({ query: emptyQuerySchema }),
    controller.activityTrainers,
  );
  router.put(
    '/:headerId/lines/:lineId/outcome',
    authenticate,
    requireCsrfToken,
    authorize(ORIENTATION_ACTIVITIES, 'COMPLETE'),
    validate({ params: lineIdParams, query: emptyQuerySchema, body: activityOutcomeBody }),
    controller.recordActivityOutcome,
  );
  router.put(
    '/:headerId/lines/:lineId/reschedule',
    authenticate,
    requireCsrfToken,
    authorize(ORIENTATION_ACTIVITIES, 'SCHEDULE'),
    validate({ params: lineIdParams, query: emptyQuerySchema, body: activityRescheduleBody }),
    controller.rescheduleActivity,
  );
  router.put(
    '/:headerId/lines/:lineId/delegate',
    authenticate,
    requireCsrfToken,
    authorize(ORIENTATION_ACTIVITIES, 'ASSIGN'),
    validate({ params: lineIdParams, query: emptyQuerySchema, body: activityDelegateBody }),
    controller.delegateActivity,
  );
  router.post('/', ...write('CREATE', { body: createBodySchema }), controller.create);
  router.delete(
    '/:headerId/lines/:lineId',
    ...write('MANAGE_LINES', { params: lineIdParams, query: recordQuerySchema }),
    controller.removeLine,
  );
  router.get(
    '/:headerId',
    ...read({ params: headerIdParams, query: recordQuerySchema }),
    controller.get,
  );
  router.post(
    '/:headerId/submit',
    ...write('UPDATE', { params: headerIdParams, query: recordQuerySchema, body: emptyBodySchema }),
    controller.submit,
  );
  router.put(
    '/:headerId',
    ...write('UPDATE', {
      params: headerIdParams,
      query: recordQuerySchema,
      body: updateBodySchema,
    }),
    controller.update,
  );
  router.delete(
    '/:headerId',
    ...write('DELETE', { params: headerIdParams, query: recordQuerySchema }),
    controller.remove,
  );

  return router;
}
