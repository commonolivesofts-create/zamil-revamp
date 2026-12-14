import { Router } from 'express';
import multer from 'multer';
import { createRequireCsrfToken } from '../../../../middleware/csrf.js';
import { validate } from '../../../../middleware/validate.js';
import { AppError } from '../../../../shared/errors/AppError.js';
import {
  incomingDiskStorage,
  removeLeftoverUploads,
} from '../../../../shared/storage/stagedUploads.js';
import { createRequisitionController } from './requisition.controller.js';
import {
  attachmentParams,
  budgetQuerySchema,
  countsBody,
  createBodySchema,
  duplicateCheckQuerySchema,
  emptyBodySchema,
  emptyQuerySchema,
  listQuerySchema,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_FILES,
  requisitionIdParams,
  recruitmentActionSchema,
  replacementForQuerySchema,
  sectionsQuerySchema,
  mappedJobsQuerySchema,
  updateBodySchema,
} from './requisition.validation.js';

// Key mirrors the owner-registered Oracle permission catalogue: module HR, resource REQUISITIONS.
// Supported actions: VIEW, CREATE, UPDATE, DELETE, MANAGE_ATTACHMENTS.
const REQUISITIONS = 'HR.REQUISITIONS';

const UPLOAD_ERRORS = {
  LIMIT_FILE_SIZE: 'File exceeds the allowed size',
  LIMIT_FILE_COUNT: 'Too many files',
  LIMIT_PART_COUNT: 'Too many parts',
  LIMIT_UNEXPECTED_FILE: 'Unexpected file field',
};

/**
 * Personal Requisition Form CRUD, mounted at /api/v1/hr/requisitions. Every route requires an
 * authenticated session and the HR.REQUISITIONS action (re-evaluated in Oracle per request);
 * changes also require the session-bound CSRF token. Validation runs after authorization.
 * `POST /` and `PUT /:requisitionId` accept either JSON (header fields only) or multipart
 * (the same fields as form parts plus `files`); the attachment upload is multipart only.
 * Lookups are declared before /:requisitionId.
 */
export function createRequisitionRouter({
  requisitionService,
  authorize,
  authenticate,
  auditService,
}) {
  const controller = createRequisitionController({ requisitionService });
  const requireCsrfToken = createRequireCsrfToken({ auditService });
  // Uploads stream to temporary files (not process memory: up to 10 x 10 MB per request);
  // the service stages and finalises them around its transaction.
  const upload = multer({
    storage: incomingDiskStorage(),
    limits: { fileSize: MAX_ATTACHMENT_BYTES, files: MAX_ATTACHMENT_FILES },
  });
  // Parses multipart uploads after authorization (bounded by multer's limits); JSON requests
  // pass through untouched. Multer's own errors surface as 400, never as 500.
  const files = (req, res, next) => {
    // Temporary upload files nobody took over are deleted once the response is done.
    removeLeftoverUploads(req, res, () => {});
    upload.array('files', MAX_ATTACHMENT_FILES)(req, res, (error) => {
      if (!error) return next();
      if (error.name === 'MulterError') {
        return next(
          new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
            { field: 'files', message: UPLOAD_ERRORS[error.code] ?? 'File upload failed' },
          ]),
        );
      }
      next(error);
    });
  };
  const normalizeEmptyPlanningNumbers = (req, _res, next) => {
    if (req.is('multipart/form-data')) {
      for (const field of ['headcount', 'salaryMin', 'salaryMax']) {
        if (req.body?.[field] === '') req.body[field] = null;
      }
    }
    next();
  };

  const read = (action, schemas = {}) => [
    authenticate,
    authorize(REQUISITIONS, action),
    validate({ query: emptyQuerySchema, ...schemas }),
  ];
  const guard = (action) => [authenticate, requireCsrfToken, authorize(REQUISITIONS, action)];
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', ...read('VIEW', { query: listQuerySchema }), controller.list);
  // Read-only: the list totals of many filter sets (dashboard). POST for the body, so CSRF too.
  router.post(
    '/counts',
    ...guard('VIEW'),
    validate({ query: emptyQuerySchema, body: countsBody }),
    controller.counts,
  );
  router.get(
    '/lookups/job-titles',
    ...read('VIEW', { query: mappedJobsQuerySchema }),
    controller.jobTitles,
  );
  router.get('/lookups/requestor', ...read('VIEW'), controller.requestor);
  router.get('/lookups/capabilities', ...read('VIEW'), controller.capabilities);
  router.get('/lookups/departments', ...read('VIEW'), controller.departments);
  router.get(
    '/lookups/sections',
    ...read('VIEW', { query: sectionsQuerySchema }),
    controller.sections,
  );
  router.get(
    '/lookups/replacement-for',
    ...read('VIEW', { query: replacementForQuerySchema }),
    controller.replacementFor,
  );
  router.get('/lookups/budget', ...read('VIEW', { query: budgetQuerySchema }), controller.budget);
  router.get('/lookups/filter-options', ...read('VIEW'), controller.filterOptions);
  router.get(
    '/lookups/duplicate-check',
    ...read('VIEW', { query: duplicateCheckQuerySchema }),
    controller.duplicates,
  );

  router.post(
    '/',
    ...guard('CREATE'),
    files,
    normalizeEmptyPlanningNumbers,
    validate({ query: emptyQuerySchema, body: createBodySchema }),
    controller.create,
  );
  router.get('/:requisitionId', ...read('VIEW', { params: requisitionIdParams }), controller.get);
  router.post(
    '/:requisitionId/recruitment-status',
    ...guard('UPDATE'),
    validate({
      params: requisitionIdParams,
      query: emptyQuerySchema,
      body: recruitmentActionSchema,
    }),
    controller.changeRecruitmentStatus,
  );
  // Workflow Manager V2: submit (or resubmit after rejection) and the approval history.
  router.post(
    '/:requisitionId/submit',
    ...guard('UPDATE'),
    validate({ params: requisitionIdParams, query: emptyQuerySchema, body: emptyBodySchema }),
    controller.submit,
  );
  router.get(
    '/:requisitionId/approval',
    ...read('VIEW', { params: requisitionIdParams }),
    controller.approval,
  );
  router.put(
    '/:requisitionId',
    ...guard('UPDATE'),
    files,
    normalizeEmptyPlanningNumbers,
    validate({ params: requisitionIdParams, query: emptyQuerySchema, body: updateBodySchema }),
    controller.update,
  );
  router.delete(
    '/:requisitionId',
    ...guard('DELETE'),
    validate({ params: requisitionIdParams, query: emptyQuerySchema, body: emptyBodySchema }),
    controller.remove,
  );
  router.post(
    '/:requisitionId/attachments',
    ...guard('MANAGE_ATTACHMENTS'),
    files,
    validate({ params: requisitionIdParams, query: emptyQuerySchema, body: emptyBodySchema }),
    controller.uploadAttachments,
  );
  router.get(
    '/:requisitionId/attachments/:attachmentId',
    ...guard('VIEW'),
    validate({ params: attachmentParams, query: emptyQuerySchema, body: emptyBodySchema }),
    controller.downloadAttachment,
  );
  router.delete(
    '/:requisitionId/attachments/:attachmentId',
    ...guard('MANAGE_ATTACHMENTS'),
    validate({ params: attachmentParams, query: emptyQuerySchema, body: emptyBodySchema }),
    controller.removeAttachment,
  );

  return router;
}
