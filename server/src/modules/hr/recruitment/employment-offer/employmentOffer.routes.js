import { Router } from 'express';
import multer from 'multer';
import { AppError } from '../../../../shared/errors/AppError.js';
import { createRequireCsrfToken } from '../../../../middleware/csrf.js';
import { validate } from '../../../../middleware/validate.js';
import { createEmploymentOfferController } from './employmentOffer.controller.js';
import {
  acceptanceBodySchema,
  allowancesQuerySchema,
  candidatesQuerySchema,
  emptyBodySchema,
  emptyQuerySchema,
  headerIdParams,
  hijriDateQuerySchema,
  listQuerySchema,
  countsBody,
  numberToArabicQuerySchema,
  offerVersionParams,
  salaryBandQuerySchema,
  sendOfferBodySchema,
  writeBodySchema,
} from './employmentOffer.validation.js';

// Key mirrors the owner-registered Oracle catalogue: module EMPLOYMENT_OFFERS, resource
// EMPLOYMENT_OFFERS (the UPDATE action exists there; EDIT does not).
const EMPLOYMENT_OFFERS = 'HR.EMPLOYMENT_OFFERS';

/**
 * Employment Offer Form CRUD, mounted at /api/v1/hr/employment-offers. Every route requires an
 * authenticated session and the HR.EMPLOYMENT_OFFERS action (re-evaluated in
 * Oracle per request);
 * changes also require the session-bound CSRF token. Validation runs after authorization. The
 * lookups are declared before /:headerId.
 */
export function createEmploymentOfferRouter({
  employmentOfferService,
  authorize,
  authenticate,
  auditService,
}) {
  const controller = createEmploymentOfferController({ employmentOfferService });
  const requireCsrfToken = createRequireCsrfToken({ auditService });
  const read = (action, schemas = {}) => [
    authenticate,
    authorize(EMPLOYMENT_OFFERS, action),
    validate({ query: emptyQuerySchema, ...schemas }),
  ];
  const write = (action, schemas = {}) => [
    authenticate,
    requireCsrfToken,
    authorize(EMPLOYMENT_OFFERS, action),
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
  router.get(
    '/lookups/candidates',
    ...read('VIEW', { query: candidatesQuerySchema }),
    controller.candidates,
  );
  router.get('/lookups/titles', ...read('VIEW'), controller.titles);
  router.get(
    '/lookups/allowances',
    ...read('VIEW', { query: allowancesQuerySchema }),
    controller.allowances,
  );
  router.get('/lookups/business-units', ...read('VIEW'), controller.businessUnits);
  router.get(
    '/lookups/number-to-arabic',
    ...read('VIEW', { query: numberToArabicQuerySchema }),
    controller.numberToArabic,
  );
  router.get(
    '/lookups/hijri-date',
    ...read('VIEW', { query: hijriDateQuerySchema }),
    controller.hijriDate,
  );
  router.get(
    '/lookups/salary-band',
    ...read('VIEW', { query: salaryBandQuerySchema }),
    controller.compensationSummary,
  );
  router.post('/', ...write('CREATE', { body: writeBodySchema }), controller.create);
  router.get('/:headerId', ...read('VIEW', { params: headerIdParams }), controller.get);
  router.get(
    '/:headerId/onboarding',
    ...read('VIEW', { params: headerIdParams }),
    controller.onboarding,
  );
  // The printed offer letter (PDF, built in HR's browser) arrives as multipart `letterPdf` and
  // is attached to the candidate's e-mail. Parsed after authentication and CSRF, before validation.
  const letterUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 5 },
  }).single('letterPdf');
  const letter = (req, res, next) =>
    letterUpload(req, res, (error) =>
      error ? next(new AppError(400, 'VALIDATION_ERROR', 'Invalid offer letter upload')) : next(),
    );
  const [authn, csrf, authz, check] = write('UPDATE', {
    params: headerIdParams,
    body: sendOfferBodySchema,
  });
  router.post('/:headerId/send', authn, csrf, authz, letter, check, controller.send);
  router.get(
    '/:headerId/versions',
    ...read('VIEW', { params: headerIdParams }),
    controller.versions,
  );
  router.get(
    '/:headerId/versions/:versionNo',
    ...read('VIEW', { params: offerVersionParams }),
    controller.version,
  );
  router.post(
    '/:headerId/accept',
    ...write('UPDATE', { params: headerIdParams, body: acceptanceBodySchema }),
    controller.accept,
  );
  router.put(
    '/:headerId',
    ...write('UPDATE', { params: headerIdParams, body: writeBodySchema }),
    controller.update,
  );
  router.delete('/:headerId', ...write('DELETE', { params: headerIdParams }), controller.remove);

  return router;
}
